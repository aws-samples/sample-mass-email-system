#!/usr/bin/env python3
"""Reconstruct campaign registry rows for campaigns that ran before the registry existed.

Why this is needed
------------------
The campaign monitor builds its list from the campaign registry plus the current Step
Functions execution history. Campaigns that ran under an earlier deployment, or more than
90 days ago, exist only as their per-campaign DynamoDB tracking tables. The monitor can
still list those from the table names, but it deliberately does not scan every tracking
table on each refresh - with many campaigns that would add a DynamoDB scan per campaign
every 30 seconds. So they show with no recipient count.

Running this once writes what can be recovered into the registry, after which the monitor
reads it for free on every refresh.

Only campaigns missing from the registry are written, so this is safe to re-run and will
never overwrite a row recorded live by the running system.

Usage
-----
    # Show what would be written, without writing anything (default)
    ./backfill-campaign-registry.py --region us-east-1

    # Actually write the rows
    ./backfill-campaign-registry.py --region us-east-1 --apply

    # A non-default credentials profile, and GovCloud regions, both work
    ./backfill-campaign-registry.py --profile my-profile --region us-gov-west-1 --apply

Credentials need to be able to decrypt the CMKs of the earlier deployments that created
the tracking tables. An administrator role normally can; the campaign list Lambda role
gets this through a kms:ViaService grant.
"""
import argparse
import sys
from datetime import datetime, timezone

import boto3

BATCH_TABLE_PREFIX = 'email-batch-tracking-'
RECIPIENT_TABLE_PREFIX = 'email-recipient-tracking-'
REGISTRY_TABLE_PREFIX = 'email-campaign-registry-'

# Batch statuses that indicate the batch finished its work.
BATCH_DONE = {'COMPLETED', 'COMPLETE', 'SUCCEEDED', 'SENT'}
BATCH_BAD = {'FAILED', 'ERROR'}


def start_time_from_campaign_id(campaign_id):
    """Recover an ISO 8601 UTC start time from a campaign id.

    Mirrors the campaign list Lambda: ids look like
    'campaign-<epoch_ms>-<YYYYMMDDHHMMSS>'. The epoch component is preferred because it is
    unambiguously UTC.
    """
    parts = campaign_id.split('-')
    for part in parts:
        if part.isdigit() and len(part) == 13:
            try:
                return datetime.fromtimestamp(int(part) / 1000, tz=timezone.utc).isoformat()
            except (ValueError, OSError, OverflowError):
                pass
    for part in parts:
        if part.isdigit() and len(part) == 14:
            try:
                return datetime.strptime(part, '%Y%m%d%H%M%S').replace(tzinfo=timezone.utc).isoformat()
            except ValueError:
                pass
    return ''


def as_utc_iso(value):
    """Label a tracking timestamp as UTC.

    The batch processor writes ProcessingEndTime with a naive datetime.now(). Lambda runs in
    UTC so the instant is correct, but the offset is missing. The rest of the system stores
    offset-aware UTC strings, and the browser would otherwise render a naive value shifted by
    the viewer's local offset.
    """
    text = str(value).strip()
    if not text:
        return ''
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return text
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat()


def scan_all(table, **kwargs):
    """Every item in a table, following pagination."""
    items = []
    while True:
        resp = table.scan(**kwargs)
        items.extend(resp.get('Items', []))
        if 'LastEvaluatedKey' not in resp:
            break
        kwargs['ExclusiveStartKey'] = resp['LastEvaluatedKey']
    return items


def discover(dynamodb_client):
    """Campaign ids with a surviving batch tracking table, and the registry table names."""
    campaign_ids = []
    registries = []
    start_table = None
    while True:
        kwargs = {'Limit': 100}
        if start_table:
            kwargs['ExclusiveStartTableName'] = start_table
        resp = dynamodb_client.list_tables(**kwargs)
        for name in resp.get('TableNames', []):
            if name.startswith(REGISTRY_TABLE_PREFIX):
                registries.append(name)
            elif name.startswith(BATCH_TABLE_PREFIX):
                cid = name[len(BATCH_TABLE_PREFIX):]
                if cid:
                    campaign_ids.append(cid)
        start_table = resp.get('LastEvaluatedTableName')
        if not start_table:
            break
    return campaign_ids, registries


def reconstruct(resource, campaign_id):
    """Build a registry row for one campaign from its tracking tables.

    Returns (row, note). Status is only asserted when the tracking data supports it;
    otherwise it stays ARCHIVED rather than inventing an outcome.
    """
    row = {
        'CampaignId': campaign_id,
        'CampaignName': campaign_id,
        'TemplateName': '',
        'SenderEmail': '',
        'SenderName': '',
        'RecipientListFile': '',
        'TopicName': '',
        'AttachmentCount': 0,
        'Status': 'ARCHIVED',
        'StartTime': start_time_from_campaign_id(campaign_id),
        'EndTime': '',
        'TotalRecipients': 0,
        'Reconstructed': True,
        'ReconstructedAt': datetime.now(timezone.utc).isoformat(),
    }

    batches = []
    try:
        batches = scan_all(resource.Table(f'{BATCH_TABLE_PREFIX}{campaign_id}'))
    except Exception as e:
        return row, f'batch table unreadable ({type(e).__name__})'

    recipients_total = 0
    try:
        recipients = scan_all(
            resource.Table(f'{RECIPIENT_TABLE_PREFIX}{campaign_id}'),
            ProjectionExpression='EmailAddress',
        )
        recipients_total = len(recipients)
    except Exception:
        recipients_total = 0

    # Prefer the real recipient rows; fall back to what the batches claimed.
    batch_total = sum(int(b.get('RecipientCount', 0) or 0) for b in batches)
    row['TotalRecipients'] = recipients_total or batch_total

    if batches:
        statuses = {str(b.get('Status', '')).upper() for b in batches}
        if statuses & BATCH_BAD:
            row['Status'] = 'FAILED'
        elif statuses and statuses <= BATCH_DONE:
            row['Status'] = 'SUCCEEDED'

        ends = [str(b.get('ProcessingEndTime', '')) for b in batches if b.get('ProcessingEndTime')]
        if ends:
            row['EndTime'] = as_utc_iso(max(ends))

    if not batches and not recipients_total:
        return row, 'tracking data expired; only id and start time recoverable'
    return row, f'{len(batches)} batch(es), {row["TotalRecipients"]} recipient(s)'


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--profile', help='AWS profile name')
    ap.add_argument('--region', required=True, help='AWS region, e.g. us-east-1')
    ap.add_argument('--registry-table',
                    help='Registry table to write. Defaults to the only discovered one.')
    ap.add_argument('--apply', action='store_true',
                    help='Write the rows. Without this the script only reports.')
    args = ap.parse_args()

    session = boto3.Session(profile_name=args.profile, region_name=args.region)
    client = session.client('dynamodb')
    resource = session.resource('dynamodb')

    campaign_ids, registries = discover(client)
    print(f'Found {len(campaign_ids)} campaign(s) with tracking tables')
    print(f'Found {len(registries)} registry table(s): {registries}')

    target = args.registry_table
    if not target:
        if len(registries) != 1:
            sys.exit('Specify --registry-table: expected exactly one registry, '
                     f'found {len(registries)}')
        target = registries[0]
    print(f'Target registry: {target}')

    registry = resource.Table(target)
    existing = {i['CampaignId'] for i in scan_all(registry, ProjectionExpression='CampaignId')}
    print(f'Registry already holds {len(existing)} campaign(s)\n')

    todo = [c for c in campaign_ids if c not in existing]
    if not todo:
        print('Nothing to backfill: every campaign is already registered.')
        return

    print(f'{"WRITING" if args.apply else "DRY RUN - would write"} {len(todo)} row(s):\n')
    written = 0
    with_data = 0
    for campaign_id in sorted(todo, key=start_time_from_campaign_id, reverse=True):
        row, note = reconstruct(resource, campaign_id)
        if row['TotalRecipients']:
            with_data += 1
        print(f'  {row["StartTime"][:19] or "unknown-start":19}  {row["Status"]:9} '
              f'{row["TotalRecipients"]:>7} recip  {campaign_id}')
        print(f'    {note}')
        if args.apply:
            # Only create rows that are still absent, so a row written live by the running
            # system in the meantime is never clobbered.
            try:
                registry.put_item(
                    Item=row,
                    ConditionExpression='attribute_not_exists(CampaignId)',
                )
                written += 1
            except client.exceptions.ConditionalCheckFailedException:
                print('    skipped: registered by the system in the meantime')
            except Exception as e:
                print(f'    FAILED: {e}')

    print(f'\n{len(todo)} candidate(s), {with_data} with recoverable delivery data')
    if args.apply:
        print(f'{written} row(s) written to {target}')
    else:
        print('No changes made. Re-run with --apply to write.')


if __name__ == '__main__':
    main()
