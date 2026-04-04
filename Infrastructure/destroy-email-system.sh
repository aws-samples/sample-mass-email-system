#!/bin/bash

set -e

# Disable AWS CLI pager to prevent interactive prompts
export AWS_PAGER=""

# ==========================================================================
# destroy-email-system.sh - Tears down all resources created by deploy-email-system.sh
# Discovers all CloudFormation stacks starting with the given prefix,
# empties their S3 buckets (including versioned objects), and deletes them.
# ==========================================================================

# Function: detect_region
detect_region() {
    echo "Detecting AWS region..."
    REGION=$(aws ec2 describe-availability-zones --output text --query 'AvailabilityZones[0].[RegionName]' 2>&1)

    if [ $? -ne 0 ] || [ -z "$REGION" ]; then
        echo "Error: Failed to detect AWS region."
        exit 1
    fi

    if [[ "$REGION" == us-gov-* ]]; then
        IS_GOVCLOUD=true
        echo "Detected GovCloud region: $REGION"
    else
        IS_GOVCLOUD=false
        echo "Detected commercial AWS region: $REGION"
    fi
}

# Function: empty_s3_bucket
empty_s3_bucket() {
    local bucket_name=$1

    if [ -z "$bucket_name" ] || [ "$bucket_name" = "None" ]; then
        return 0
    fi

    if ! aws s3api head-bucket --bucket "$bucket_name" 2>/dev/null; then
        echo "  Bucket does not exist (skipping): $bucket_name"
        return 0
    fi

    echo "  Emptying bucket: $bucket_name"

    # Delete all object versions
    local versions
    versions=$(aws s3api list-object-versions \
        --bucket "$bucket_name" \
        --query '{Objects: Versions[].{Key:Key,VersionId:VersionId}}' \
        --output json 2>/dev/null)

    if [ -n "$versions" ] && [ "$versions" != '{"Objects": null}' ] && [ "$versions" != "null" ]; then
        echo "$versions" | python3 -c "
import sys, json
data = json.load(sys.stdin)
objects = data.get('Objects') or []
batch_size = 1000
for i in range(0, len(objects), batch_size):
    batch = objects[i:i+batch_size]
    print(json.dumps({'Objects': batch, 'Quiet': True}))
" | while read -r batch; do
            aws s3api delete-objects --bucket "$bucket_name" --delete "$batch" > /dev/null 2>&1 || true
        done
        echo "    Object versions deleted"
    else
        echo "    No object versions found"
    fi

    # Delete all delete markers
    local markers
    markers=$(aws s3api list-object-versions \
        --bucket "$bucket_name" \
        --query '{Objects: DeleteMarkers[].{Key:Key,VersionId:VersionId}}' \
        --output json 2>/dev/null)

    if [ -n "$markers" ] && [ "$markers" != '{"Objects": null}' ] && [ "$markers" != "null" ]; then
        echo "$markers" | python3 -c "
import sys, json
data = json.load(sys.stdin)
objects = data.get('Objects') or []
batch_size = 1000
for i in range(0, len(objects), batch_size):
    batch = objects[i:i+batch_size]
    print(json.dumps({'Objects': batch, 'Quiet': True}))
" | while read -r batch; do
            aws s3api delete-objects --bucket "$bucket_name" --delete "$batch" > /dev/null 2>&1 || true
        done
        echo "    Delete markers removed"
    else
        echo "    No delete markers found"
    fi

    echo "  Bucket emptied: $bucket_name"
}

# Function: find_stack_buckets - find all S3 buckets owned by a CloudFormation stack
find_stack_buckets() {
    local stack_name=$1
    aws cloudformation list-stack-resources \
        --stack-name "$stack_name" \
        --query "StackResourceSummaries[?ResourceType=='AWS::S3::Bucket'].PhysicalResourceId" \
        --output text 2>/dev/null || echo ""
}

# Function: delete_stack
delete_stack() {
    local stack_name=$1

    if ! aws cloudformation describe-stacks --stack-name "$stack_name" &>/dev/null; then
        echo "Stack does not exist (skipping): $stack_name"
        return 0
    fi

    local stack_status
    stack_status=$(aws cloudformation describe-stacks --stack-name "$stack_name" \
        --query 'Stacks[0].StackStatus' --output text 2>/dev/null)

    if [ "$stack_status" = "REVIEW_IN_PROGRESS" ]; then
        echo "Stack $stack_name is in REVIEW_IN_PROGRESS state, deleting change set first..."
        local change_set
        change_set=$(aws cloudformation list-change-sets --stack-name "$stack_name" \
            --query 'Summaries[0].ChangeSetName' --output text 2>/dev/null)
        if [ -n "$change_set" ] && [ "$change_set" != "None" ]; then
            aws cloudformation delete-change-set --stack-name "$stack_name" \
                --change-set-name "$change_set" 2>/dev/null || true
        fi
    fi

    echo "Deleting stack: $stack_name"
    aws cloudformation delete-stack --stack-name "$stack_name"

    echo "Waiting for stack deletion: $stack_name"
    if aws cloudformation wait stack-delete-complete --stack-name "$stack_name"; then
        echo "Successfully deleted stack: $stack_name"
    else
        echo "Warning: Stack deletion may have failed or timed out: $stack_name"
        echo "Check the CloudFormation console for details."
        return 1
    fi
}

# ==========================================
# Main script
# ==========================================

detect_region

# Parse command line arguments
STACK_NAME=""
SKIP_CONFIRM=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        --stack-name)
            STACK_NAME="$2"
            shift 2
            ;;
        --yes|-y)
            SKIP_CONFIRM=true
            shift
            ;;
        --help|-h)
            echo "Usage: ./destroy-email-system.sh --stack-name <name> [options]"
            echo ""
            echo "Required:"
            echo "  --stack-name <name>    Base name prefix — all stacks starting with this name will be destroyed"
            echo ""
            echo "Options:"
            echo "  --yes, -y              Skip confirmation prompt"
            echo "  --help, -h             Show this help message"
            exit 0
            ;;
        *)
            shift
            ;;
    esac
done

if [ -z "$STACK_NAME" ]; then
    echo "Error: --stack-name is required"
    echo "Usage: ./destroy-email-system.sh --stack-name <name> [--yes]"
    exit 1
fi

# ==========================================
# Discover all stacks starting with the prefix
# ==========================================
echo ""
echo "Discovering stacks starting with: $STACK_NAME"

# List all stacks (excluding DELETE_COMPLETE) that start with the prefix
ALL_STACKS=()
while IFS= read -r line; do
    [ -n "$line" ] && ALL_STACKS+=("$line")
done < <(aws cloudformation list-stacks \
    --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE ROLLBACK_COMPLETE UPDATE_ROLLBACK_COMPLETE CREATE_FAILED DELETE_FAILED IMPORT_COMPLETE IMPORT_ROLLBACK_COMPLETE REVIEW_IN_PROGRESS \
    --query "StackSummaries[?starts_with(StackName, '${STACK_NAME}')].StackName" \
    --output text 2>/dev/null | tr '\t' '\n' | sort)

if [ ${#ALL_STACKS[@]} -eq 0 ]; then
    echo "No stacks found starting with '$STACK_NAME'."
    exit 0
fi

echo ""
echo "=========================================="
echo "SES Email Blast System - DESTROY"
echo "=========================================="
echo "Region:       $REGION"
echo "Stack Prefix: $STACK_NAME"
echo "GovCloud:     $IS_GOVCLOUD"
echo "=========================================="
echo ""
echo "Found ${#ALL_STACKS[@]} stack(s) to delete:"
for s in "${ALL_STACKS[@]}"; do
    echo "  - $s"
done
echo ""
echo "This will PERMANENTLY DELETE all resources in these stacks."
echo ""

if [ "$SKIP_CONFIRM" != true ]; then
    while true; do
        read -p "Are you sure you want to destroy all resources? (yes/no): " yn
        case $yn in
            [Yy]es ) break ;;
            [Nn]o )
                echo "Destroy cancelled."
                exit 0
                ;;
            * ) echo "Please type 'yes' or 'no'." ;;
        esac
    done
    echo ""
fi

# ==========================================
# Define deletion order by suffix priority
# Stacks with higher-priority suffixes get deleted first.
# Unknown suffixes go in the middle.
# Foundation goes last since other stacks depend on it.
# ==========================================

# Priority: lower number = deleted first
suffix_priority() {
    local stack=$1
    case "$stack" in
        *-cors)         echo 10 ;;
        *-cloudfront)   echo 20 ;;
        *-apigateway)   echo 20 ;;
        *-cicd)         echo 30 ;;
        *-email)        echo 40 ;;
        *-cognito)      echo 50 ;;
        *-foundation)   echo 60 ;;
        *)              echo 45 ;;
    esac
}

# Sort stacks by deletion priority
SORTED_STACKS=()
while IFS= read -r line; do
    [ -n "$line" ] && SORTED_STACKS+=("$line")
done < <(
    for s in "${ALL_STACKS[@]}"; do
        echo "$(suffix_priority "$s") $s"
    done | sort -n | awk '{print $2}'
)

# ==========================================
# Empty S3 buckets and delete stacks
# ==========================================

STEP=0
TOTAL=${#SORTED_STACKS[@]}

for stack in "${SORTED_STACKS[@]}"; do
    STEP=$((STEP + 1))
    echo "=========================================="
    echo "Step $STEP/$TOTAL: $stack"
    echo "=========================================="

    # Find and empty all S3 buckets in this stack
    BUCKETS=$(find_stack_buckets "$stack")
    if [ -n "$BUCKETS" ]; then
        for bucket in $BUCKETS; do
            empty_s3_bucket "$bucket"
        done
    fi

    # Retry loop: if deletion fails (e.g. bucket refilled between empty and delete),
    # re-empty and retry up to 3 times
    MAX_RETRIES=3
    RETRY_COUNT=0
    while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
        if [ $RETRY_COUNT -gt 0 ]; then
            echo "Retry $RETRY_COUNT: Re-emptying buckets before retrying..."
            BUCKETS=$(find_stack_buckets "$stack")
            if [ -n "$BUCKETS" ]; then
                for bucket in $BUCKETS; do
                    empty_s3_bucket "$bucket"
                done
            fi
        fi
        if delete_stack "$stack"; then
            break
        fi
        RETRY_COUNT=$((RETRY_COUNT + 1))
        if [ $RETRY_COUNT -lt $MAX_RETRIES ]; then
            echo "Stack deletion failed (likely a bucket was not empty). Retrying..."
            sleep 5
        else
            echo "Error: Stack $stack deletion failed after $MAX_RETRIES attempts."
        fi
    done
    echo ""
done

# ==========================================
# Clean up auto-created CloudWatch log groups
# ==========================================
echo "=========================================="
echo "Cleaning up CloudWatch log groups"
echo "=========================================="

echo "Searching for log groups matching: ${STACK_NAME}*"
AUTO_LOG_GROUPS=$(aws logs describe-log-groups \
    --log-group-name-prefix "/aws/" \
    --query "logGroups[?contains(logGroupName, '${STACK_NAME}')].logGroupName" \
    --output text 2>/dev/null || echo "")

if [ -n "$AUTO_LOG_GROUPS" ]; then
    for lg in $AUTO_LOG_GROUPS; do
        echo "  Deleting log group: $lg"
        aws logs delete-log-group --log-group-name "$lg" 2>/dev/null || \
            echo "  Warning: Could not delete log group: $lg"
    done
    echo "Log groups cleanup complete"
else
    echo "No log groups found"
fi
echo ""

# ==========================================
# Cleanup local artifacts
# ==========================================
if [ -f "../reactapplication.zip" ]; then
    echo "Removing local reactapplication.zip"
    rm -f ../reactapplication.zip
fi

# ==========================================
# Summary
# ==========================================
echo "=========================================="
echo "Destroy Completed"
echo "=========================================="
echo ""
echo "Deleted ${TOTAL} stack(s) matching prefix '$STACK_NAME':"
for s in "${SORTED_STACKS[@]}"; do
    echo "  - $s"
done
echo ""
echo "=========================================="
