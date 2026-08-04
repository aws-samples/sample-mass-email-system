import { useState, useEffect, useContext, useMemo, useCallback, useRef } from 'react';
import { CredentialsContext } from './SessionContext';
import { API_BASE_URL } from './aws-config';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import {
  Container,
  SpaceBetween,
  Header,
  Table,
  Box,
  Spinner,
  Badge,
  ProgressBar,
  Button,
  ColumnLayout,
  KeyValuePairs,
  Tabs,
  StatusIndicator,
  Alert,
  Link,
  TextFilter,
  Pagination,
  Input,
} from '@cloudscape-design/components';
import { validateCampaignName } from './utils/validation';

const PAGE_SIZE = 25;

function CampaignMonitor() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [campaignDetail, setCampaignDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState(null);
  const credentials = useContext(CredentialsContext);

  useEffect(() => {
    loadCampaigns();

    let intervalId;
    if (autoRefresh) {
      intervalId = setInterval(loadCampaigns, 30000);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [credentials, autoRefresh]);

  const loadCampaigns = async () => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/campaigns`);
      const data = await response.json();
      setCampaigns(data.campaigns || []);
      setError(null);
    } catch (err) {
      console.error('Error loading campaigns:', err);
      setError('Failed to load campaigns. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const loadCampaignDetail = async (campaignId) => {
    setDetailLoading(true);
    try {
      const response = await makeAuthenticatedRequest(
        `${API_BASE_URL}/campaigns/${encodeURIComponent(campaignId)}`
      );
      const data = await response.json();
      setCampaignDetail(data);
      setError(null);
    } catch (err) {
      console.error('Error loading campaign detail:', err);
      setError('Failed to load campaign details.');
    } finally {
      setDetailLoading(false);
    }
  };

  // Save the campaign's optional name. Only that one attribute changes; the campaign ID
  // and all of its tracking data are untouched, so this is safe to do at any time,
  // including while the campaign is still sending.
  //
  // Local state is updated from the response rather than by refetching, so the new name
  // shows immediately instead of waiting for the next auto-refresh.
  const saveCampaignName = async (campaignId, displayName) => {
    const response = await makeAuthenticatedRequest(
      `${API_BASE_URL}/campaigns/${encodeURIComponent(campaignId)}`,
      { method: 'PUT', body: { displayName } }
    );

    let data = {};
    try {
      data = await response.json();
    } catch {
      // Fall through to the status check below; an unparseable body is still a failure.
    }

    if (!response.ok) {
      throw new Error(data.error || 'Could not save the campaign name.');
    }

    const savedName = data.displayName ?? displayName;

    setCampaigns((previous) =>
      previous.map((c) => (c.campaignId === campaignId ? { ...c, displayName: savedName } : c))
    );
    setSelectedCampaign((previous) =>
      previous && previous.campaignId === campaignId
        ? { ...previous, displayName: savedName }
        : previous
    );
    setCampaignDetail((previous) =>
      previous && previous.campaignId === campaignId
        ? { ...previous, displayName: savedName }
        : previous
    );

    return savedName;
  };

  const handleCampaignClick = (campaign) => {
    setSelectedCampaign(campaign);
    loadCampaignDetail(campaign.campaignId);
  };

  const handleBack = () => {
    setSelectedCampaign(null);
    setCampaignDetail(null);
  };

  const getStatusBadge = (status) => {
    const statusMap = {
      RUNNING: { color: 'blue', label: 'Running' },
      SUCCEEDED: { color: 'green', label: 'Completed' },
      FAILED: { color: 'red', label: 'Failed' },
      TIMED_OUT: { color: 'red', label: 'Timed Out' },
      ABORTED: { color: 'grey', label: 'Aborted' },
      // Recovered from tracking tables; execution history is no longer available
      ARCHIVED: { color: 'grey', label: 'Archived' },
    };
    const config = statusMap[status] || { color: 'grey', label: status };
    return <Badge color={config.color}>{config.label}</Badge>;
  };

  const getRecipientStatusIndicator = (status) => {
    const upper = (status || '').toUpperCase();
    if (upper === 'DELIVERED') return <StatusIndicator type="success">Delivered</StatusIndicator>;
    if (upper === 'SENT') return <StatusIndicator type="info">Sent</StatusIndicator>;
    if (upper === 'BOUNCED' || upper === 'BOUNCE') return <StatusIndicator type="error">Bounced</StatusIndicator>;
    if (upper === 'COMPLAINT') return <StatusIndicator type="warning">Complaint</StatusIndicator>;
    if (upper === 'REJECTED') return <StatusIndicator type="error">Rejected</StatusIndicator>;
    if (upper === 'FAILED' || upper === 'ERROR') return <StatusIndicator type="error">Failed</StatusIndicator>;
    return <StatusIndicator type="pending">{status || 'Pending'}</StatusIndicator>;
  };

  if (selectedCampaign) {
    return (
      <CampaignDetail
        campaign={selectedCampaign}
        detail={campaignDetail}
        loading={detailLoading}
        error={error}
        onBack={handleBack}
        onRefresh={() => loadCampaignDetail(selectedCampaign.campaignId)}
        onSaveName={saveCampaignName}
        getStatusBadge={getStatusBadge}
        getRecipientStatusIndicator={getRecipientStatusIndicator}
      />
    );
  }

  return (
    <SpaceBetween size="l">
      <Header
        variant="h1"
        description="Monitor the status of your email campaigns"
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button
              iconName={autoRefresh ? 'status-positive' : 'status-stopped'}
              onClick={() => setAutoRefresh(!autoRefresh)}
            >
              {autoRefresh ? 'Auto-refresh On' : 'Auto-refresh Off'}
            </Button>
            <Button iconName="refresh" onClick={loadCampaigns} loading={loading}>
              Refresh
            </Button>
          </SpaceBetween>
        }
      >
        Campaign Monitor
      </Header>

      {error && (
        <Alert type="error" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading && campaigns.length === 0 ? (
        <Box textAlign="center" padding="xxl">
          <Spinner size="large" />
        </Box>
      ) : (
        <Table
          columnDefinitions={[
            {
              id: 'name',
              header: 'Campaign Name',
              // Falls back to the ID so every row stays clickable, including campaigns
              // that were sent before names existed or were sent without one.
              cell: (item) => (
                <Link onFollow={() => handleCampaignClick(item)}>
                  {item.displayName || item.campaignId}
                </Link>
              ),
              sortingField: 'displayName',
            },
            {
              id: 'status',
              header: 'Status',
              cell: (item) => getStatusBadge(item.status),
              sortingField: 'status',
            },
            {
              id: 'recipients',
              header: 'Recipients',
              cell: (item) => item.totalRecipients || '-',
              sortingField: 'totalRecipients',
            },
            {
              id: 'startTime',
              header: 'Start Date',
              cell: (item) =>
                item.startTime ? parseUtcDate(item.startTime)?.toLocaleString() || "N/A" : 'N/A',
              sortingField: 'startTime',
            },
            {
              id: 'endTime',
              header: 'End Date',
              cell: (item) =>
                item.endTime ? parseUtcDate(item.endTime)?.toLocaleString() || "-" : '-',
              sortingField: 'endTime',
            },
          ]}
          items={campaigns}
          sortingDisabled={false}
          empty={
            <Box textAlign="center" color="inherit">
              <b>No campaigns</b>
              <Box padding={{ bottom: 's' }} variant="p" color="inherit">
                No campaigns to display. Start a mass email campaign to see it here.
              </Box>
            </Box>
          }
          header={
            <Header counter={`(${campaigns.length})`}>Campaigns</Header>
          }
        />
      )}
    </SpaceBetween>
  );
}

// ============================================================================
// Parse a timestamp string as UTC if it has no timezone info
// ============================================================================
function parseUtcDate(dateStr) {
  if (!dateStr) return null;
  // If the string already has timezone info (+00:00, Z, etc.), parse as-is
  if (/[Zz]$/.test(dateStr) || /[+-]\d{2}:\d{2}$/.test(dateStr)) {
    return new Date(dateStr);
  }
  // Otherwise treat as UTC by appending Z
  return new Date(dateStr + 'Z');
}

// ============================================================================
// Sorting comparator for the recipients table
// ============================================================================
function recipientComparator(sortingField, sortingDescending, a, b) {
  let valA, valB;

  switch (sortingField) {
    case 'email':
      valA = (a.email || '').toLowerCase();
      valB = (b.email || '').toLowerCase();
      break;
    case 'status':
      valA = (a.status || '').toLowerCase();
      valB = (b.status || '').toLowerCase();
      break;
    case 'sentAt':
      valA = a.sentAt ? parseUtcDate(a.sentAt)?.getTime() || 0 : 0;
      valB = b.sentAt ? parseUtcDate(b.sentAt)?.getTime() || 0 : 0;
      break;
    case 'attempts':
      valA = a.attempts || 0;
      valB = b.attempts || 0;
      break;
    case 'opened':
      valA = a.opened ? 1 : 0;
      valB = b.opened ? 1 : 0;
      break;
    case 'clicked':
      valA = a.clicked ? 1 : 0;
      valB = b.clicked ? 1 : 0;
      break;
    default:
      return 0;
  }

  let result = 0;
  if (valA < valB) result = -1;
  else if (valA > valB) result = 1;

  return sortingDescending ? -result : result;
}

// ============================================================================
// Campaign Detail view with paginated, searchable, sortable recipients table
// ============================================================================
function CampaignDetail({
  campaign,
  detail,
  loading,
  error,
  onBack,
  onRefresh,
  onSaveName,
  getStatusBadge,
  getRecipientStatusIndicator,
}) {
  const stats = detail?.deliveryStats || {};
  const batches = detail?.batches || [];

  // True total = sum of batch recipientCounts (accurate even while campaign is running)
  const batchTotal = batches.reduce((sum, b) => sum + (parseInt(b.recipientCount, 10) || 0), 0);
  const totalRecipients = batchTotal || detail?.totalRecipients || campaign.totalRecipients || 0;

  // "Processed" = rows in the tracking table that have a non-pending status
  const processedCount = (stats.sent || 0) + (stats.delivered || 0) + (stats.bounced || 0) + (stats.complaint || 0) + (stats.failed || 0);
  // Pending = total recipients minus everything processed
  const pendingCount = Math.max(0, totalRecipients - processedCount);

  // Auto-refresh for campaign detail
  const [autoRefreshDetail, setAutoRefreshDetail] = useState(true);

  // Campaign name editing. The draft is held locally and only seeded when editing starts,
  // so an auto-refresh landing mid-edit cannot overwrite what is being typed. The refresh
  // is paused anyway, to keep the rest of the panel stable while the name is being changed.
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState(null);

  // Prefer the detail response, but fall back to the list row so the name is still shown
  // during the initial load of the detail view.
  const currentName = detail?.displayName || campaign.displayName || '';

  useEffect(() => {
    if (!autoRefreshDetail || editingName) return;
    const intervalId = setInterval(() => {
      onRefresh();
    }, 15000);
    return () => clearInterval(intervalId);
  }, [autoRefreshDetail, editingName, onRefresh]);

  const startEditingName = () => {
    setNameDraft(currentName);
    setNameError(null);
    setEditingName(true);
  };

  const cancelEditingName = () => {
    setEditingName(false);
    setNameError(null);
  };

  const submitName = async () => {
    const trimmed = nameDraft.trim();
    const validationError = validateCampaignName(trimmed);
    if (validationError) {
      setNameError(validationError);
      return;
    }

    setSavingName(true);
    try {
      await onSaveName(campaign.campaignId, trimmed);
      setEditingName(false);
      setNameError(null);
    } catch (err) {
      console.error('Error saving campaign name:', err);
      setNameError(err.message || 'Could not save the campaign name.');
    } finally {
      setSavingName(false);
    }
  };

  const campaignNameValue = editingName ? (
    <SpaceBetween size="xs">
      <Input
        value={nameDraft}
        onChange={({ detail: d }) => setNameDraft(d.value)}
        onKeyDown={({ detail: d }) => {
          if (d.key === 'Enter') submitName();
          if (d.key === 'Escape') cancelEditingName();
        }}
        placeholder="e.g. October product newsletter"
        ariaLabel="Campaign name"
        disabled={savingName}
        invalid={!!nameError}
        autoFocus
      />
      {nameError && (
        <Box color="text-status-error" fontSize="body-s">
          {nameError}
        </Box>
      )}
      <SpaceBetween direction="horizontal" size="xs">
        <Button variant="primary" onClick={submitName} loading={savingName}>
          Save
        </Button>
        <Button variant="link" onClick={cancelEditingName} disabled={savingName}>
          Cancel
        </Button>
      </SpaceBetween>
    </SpaceBetween>
  ) : (
    <SpaceBetween direction="horizontal" size="xs" alignItems="center">
      {currentName ? (
        <span>{currentName}</span>
      ) : (
        <Box color="text-status-inactive" display="inline">
          Not set
        </Box>
      )}
      <Button
        variant="inline-icon"
        iconName="edit"
        ariaLabel={currentName ? `Edit campaign name ${currentName}` : 'Add a campaign name'}
        onClick={startEditingName}
      />
    </SpaceBetween>
  );

  // Recipients table state
  const [filterText, setFilterText] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortingColumn, setSortingColumn] = useState({ sortingField: 'email' });
  const [sortingDescending, setSortingDescending] = useState(false);
  const debounceTimer = useRef(null);

  // Server-side search with debounce
  const doSearch = useCallback(async (query) => {
    if (!query.trim()) {
      setSearchResults(null);
      return;
    }
    setSearchLoading(true);
    try {
      const url = `${API_BASE_URL}/campaigns/${encodeURIComponent(campaign.campaignId)}?search=${encodeURIComponent(query.trim())}`;
      const response = await makeAuthenticatedRequest(url);
      const data = await response.json();
      setSearchResults(data.recipients || []);
    } catch (err) {
      console.error('Error searching recipients:', err);
      setSearchResults(null);
    } finally {
      setSearchLoading(false);
    }
  }, [campaign.campaignId]);

  const handleFilterChange = (text) => {
    setFilterText(text);
    setCurrentPage(1);

    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    if (!text.trim()) {
      setSearchResults(null);
      return;
    }

    debounceTimer.current = setTimeout(() => {
      doSearch(text);
    }, 400);
  };

  // Clean up debounce timer
  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  // Use search results when available, otherwise fall back to detail.recipients
  const displayRecipients = searchResults !== null ? searchResults : (detail?.recipients || []);

  // Sort
  const sortedRecipients = useMemo(() => {
    if (!sortingColumn?.sortingField) return displayRecipients;
    return [...displayRecipients].sort((a, b) =>
      recipientComparator(sortingColumn.sortingField, sortingDescending, a, b)
    );
  }, [displayRecipients, sortingColumn, sortingDescending]);

  // Paginate
  const pageCount = Math.max(1, Math.ceil(sortedRecipients.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, pageCount);
  const pagedRecipients = sortedRecipients.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  // Reset to page 1 when sort changes
  useEffect(() => {
    setCurrentPage(1);
  }, [sortingColumn, sortingDescending]);

  const handleSortingChange = ({ detail: d }) => {
    setSortingColumn(d.sortingColumn);
    setSortingDescending(d.isDescending);
  };

  const isSearchActive = searchResults !== null;
  const recipientCountLabel = isSearchActive
    ? `${displayRecipients.length} result${displayRecipients.length !== 1 ? 's' : ''}`
    : `${displayRecipients.length}${totalRecipients > displayRecipients.length ? ' of ' + totalRecipients : ''}`;

  return (
    <SpaceBetween size="l">
      <Header
        variant="h1"
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button onClick={onBack}>← Back to Campaigns</Button>
            <Button
              iconName={autoRefreshDetail ? 'status-positive' : 'status-stopped'}
              onClick={() => setAutoRefreshDetail(!autoRefreshDetail)}
            >
              {autoRefreshDetail ? 'Auto-refresh On' : 'Auto-refresh Off'}
            </Button>
            <Button iconName="refresh" onClick={onRefresh} loading={loading}>
              Refresh
            </Button>
          </SpaceBetween>
        }
      >
        {currentName || campaign.campaignId}
      </Header>

      {error && <Alert type="error">{error}</Alert>}

      {loading && !detail ? (
        <Box textAlign="center" padding="xxl">
          <Spinner size="large" />
        </Box>
      ) : detail ? (
        <SpaceBetween size="l">
          {/* Campaign Overview */}
          <Container header={<Header variant="h2">Campaign Overview</Header>}>
            <ColumnLayout columns={3} variant="text-grid">
              <KeyValuePairs
                items={[
                  { label: 'Campaign Name', value: campaignNameValue },
                  { label: 'Campaign ID', value: <Box variant="samp">{detail.campaignId}</Box> },
                  { label: 'Status', value: getStatusBadge(detail.status) },
                  { label: 'Template', value: detail.templateName || 'N/A' },
                ]}
              />
              <KeyValuePairs
                items={[
                  { label: 'Sender', value: detail.senderName ? `${detail.senderName} <${detail.senderEmail}>` : detail.senderEmail || 'N/A' },
                  { label: 'Started', value: parseUtcDate(detail.startTime)?.toLocaleString() || 'N/A' },
                  { label: 'Completed', value: parseUtcDate(detail.endTime)?.toLocaleString() || '-' },
                ]}
              />
              <KeyValuePairs
                items={[
                  { label: 'Total Recipients', value: totalRecipients },
                  { label: 'Recipient List', value: detail.recipientListFile || 'N/A' },
                  { label: 'Attachments', value: detail.attachmentCount || 0 },
                ]}
              />
            </ColumnLayout>
          </Container>

          {/* Delivery Stats */}
          <Container header={<Header variant="h2">Delivery Statistics</Header>}>
            <ColumnLayout columns={4} variant="text-grid">
              <div>
                <Box variant="awsui-key-label">Sent</Box>
                <Box variant="awsui-value-large" color="text-status-info">
                  {processedCount}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Delivered</Box>
                <Box variant="awsui-value-large" color="text-status-success">
                  {stats.delivered || 0}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Bounced</Box>
                <Box variant="awsui-value-large" color="text-status-error">
                  {stats.bounced || 0}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Complaints</Box>
                <Box variant="awsui-value-large" color="text-status-warning">
                  {stats.complaint || 0}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Failed</Box>
                <Box variant="awsui-value-large" color="text-status-error">
                  {stats.failed || 0}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Pending</Box>
                <Box variant="awsui-value-large" color="text-status-inactive">
                  {pendingCount}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Opened</Box>
                <Box variant="awsui-value-large" color="text-status-success">
                  {stats.opened || 0}
                </Box>
              </div>
              <div>
                <Box variant="awsui-key-label">Clicked</Box>
                <Box variant="awsui-value-large" color="text-status-success">
                  {stats.clicked || 0}
                </Box>
              </div>
            </ColumnLayout>
            {totalRecipients > 0 && (
              <Box margin={{ top: 'l' }}>
                <ProgressBar
                  value={totalRecipients > 0 ? Math.round((processedCount / totalRecipients) * 100) : 0}
                  label="Overall Progress"
                  description={`${processedCount} of ${totalRecipients} emails sent`}
                />
              </Box>
            )}
          </Container>

          {/* Tabs for Batches and Recipients */}
          <Tabs
            tabs={[
              {
                label: `Batches (${(detail.batches || []).length})`,
                id: 'batches',
                content: (
                  <Table
                    columnDefinitions={[
                      {
                        id: 'batchId',
                        header: 'Batch ID',
                        cell: (item) => item.batchId,
                        sortingField: 'batchId',
                      },
                      {
                        id: 'status',
                        header: 'Status',
                        cell: (item) => getStatusBadge(
                          item.status === 'COMPLETED' ? 'SUCCEEDED' :
                          item.status === 'COMPLETED_WITH_ERRORS' ? 'FAILED' :
                          item.status === 'QUEUED_FOR_SENDING' ? 'RUNNING' :
                          item.status
                        ),
                        sortingField: 'status',
                      },
                      {
                        id: 'recipientCount',
                        header: 'Recipients',
                        cell: (item) => item.recipientCount || 0,
                        sortingField: 'recipientCount',
                      },
                      {
                        id: 'queuedCount',
                        header: 'Queued',
                        cell: (item) => item.queuedCount || 0,
                        sortingField: 'queuedCount',
                      },
                    ]}
                    items={detail.batches || []}
                    sortingDisabled={false}
                    empty={
                      <Box textAlign="center" color="inherit">
                        No batch data available.
                      </Box>
                    }
                  />
                ),
              },
              {
                label: `Recipients (${recipientCountLabel})`,
                id: 'recipients',
                content: (
                  <Table
                    columnDefinitions={[
                      {
                        id: 'email',
                        header: 'Email',
                        cell: (item) => item.email,
                        sortingField: 'email',
                      },
                      {
                        id: 'status',
                        header: 'Status',
                        cell: (item) => getRecipientStatusIndicator(item.status),
                        sortingField: 'status',
                      },
                      {
                        id: 'sentAt',
                        header: 'Sent At',
                        cell: (item) => {
                          const d = parseUtcDate(item.sentAt);
                          return d ? d.toLocaleString() : '-';
                        },
                        sortingField: 'sentAt',
                      },
                      {
                        id: 'attempts',
                        header: 'Attempts',
                        cell: (item) => item.attempts || 0,
                        sortingField: 'attempts',
                      },
                      {
                        id: 'opened',
                        header: 'Opened',
                        cell: (item) => item.opened
                          ? <StatusIndicator type="success">Yes</StatusIndicator>
                          : <StatusIndicator type="stopped">No</StatusIndicator>,
                        sortingField: 'opened',
                      },
                      {
                        id: 'clicked',
                        header: 'Clicked',
                        cell: (item) => item.clicked
                          ? <StatusIndicator type="success">Yes</StatusIndicator>
                          : <StatusIndicator type="stopped">No</StatusIndicator>,
                        sortingField: 'clicked',
                      },
                    ]}
                    items={pagedRecipients}
                    loading={searchLoading}
                    loadingText="Searching recipients..."
                    sortingColumn={sortingColumn}
                    sortingDescending={sortingDescending}
                    onSortingChange={handleSortingChange}
                    filter={
                      <TextFilter
                        filteringText={filterText}
                        filteringPlaceholder="Search by email address (searches all recipients)"
                        filteringAriaLabel="Filter recipients"
                        onChange={({ detail: d }) => handleFilterChange(d.filteringText)}
                      />
                    }
                    pagination={
                      <Pagination
                        currentPageIndex={safePage}
                        pagesCount={pageCount}
                        onChange={({ detail: d }) => setCurrentPage(d.currentPageIndex)}
                        ariaLabels={{
                          nextPageLabel: 'Next page',
                          previousPageLabel: 'Previous page',
                          pageLabel: (pageNumber) => `Page ${pageNumber}`,
                        }}
                      />
                    }
                    header={
                      <Header counter={`(${recipientCountLabel})`}>
                        Recipients
                      </Header>
                    }
                    empty={
                      <Box textAlign="center" color="inherit">
                        {filterText
                          ? `No recipients matching "${filterText}"`
                          : 'No recipient data available.'}
                      </Box>
                    }
                  />
                ),
              },
            ]}
          />
        </SpaceBetween>
      ) : null}
    </SpaceBetween>
  );
}

export default CampaignMonitor;
