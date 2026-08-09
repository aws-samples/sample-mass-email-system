#!/bin/bash

set -e

# Disable AWS CLI pager to prevent interactive prompts
export AWS_PAGER=""

REGION=$(aws ec2 describe-availability-zones --output text --query 'AvailabilityZones[0].[RegionName]')

if [ -z "$REGION" ]; then
    echo "Error: Unable to determine AWS region. Please configure your AWS CLI or set the AWS_REGION environment variable."
    exit 1
fi

# Parse command line arguments
ROLLBACK=false
while [[ $# -gt 0 ]]; do
  key="$1"
  case $key in
    --stack-name)
    STACK_NAME="$2"
    shift
    shift
    ;;
    --allowed-email-domain)
    ALLOWED_EMAIL_DOMAIN="$2"
    shift
    shift
    ;;
    --batch-size)
    BATCH_SIZE="$2"
    shift
    shift
    ;;
    --email-rate-limit)
    EMAIL_RATE_LIMIT="$2"
    shift
    shift
    ;;
    --api-gateway-stage)
    API_GATEWAY_STAGE="$2"
    shift
    shift
    ;;
    --api-gateway-endpoint-type)
    API_GATEWAY_ENDPOINT_TYPE="$2"
    shift
    shift
    ;;
    --contact-list-name)
    CONTACT_LIST_NAME="$2"
    shift
    shift
    ;;
    --ses-configuration-set)
    SES_CONFIGURATION_SET="$2"
    shift
    shift
    ;;
    --token-generator-fn)
    TOKEN_GENERATOR_FN="$2"
    shift
    shift
    ;;
    --allow-self-registration)
    ALLOW_SELF_REGISTRATION="$2"
    shift
    shift
    ;;
    --insights-runtime-arn)
    INSIGHTS_RUNTIME_ARN="$2"
    shift
    shift
    ;;
    --log-level)
    LOG_LEVEL="$2"
    shift
    shift
    ;;
    --tracking-retention-days)
    TRACKING_DATA_RETENTION_DAYS="$2"
    shift
    shift
    ;;
    --rollback)
    ROLLBACK=true
    shift
    ;;
    *)
    shift
    ;;
  esac
done


# ============================================================================
# Helper Functions
# ============================================================================

get_stack_output() {
  local stack_name=$1
  local output_key=$2
  local output_value
  output_value=$(aws cloudformation describe-stacks \
    --stack-name "$stack_name" \
    --query "Stacks[0].Outputs[?OutputKey==\`${output_key}\`].OutputValue" \
    --output text 2>/dev/null)

  if [ $? -ne 0 ] || [ -z "$output_value" ] || [ "$output_value" = "None" ]; then
    echo "Warning: Output '$output_key' not found in stack '$stack_name'" >&2
    echo ""
    return 1
  fi

  echo "$output_value"
  return 0
}

deploy_stack() {
  local stack_name=$1
  local template_file=$2
  shift 2
  local params=("$@")

  echo "=========================================="
  echo "Deploying stack: $stack_name"
  echo "Template: $template_file"
  echo "=========================================="

  local s3_bucket_arg=()
  if [ -n "$S3_DEPLOY_BUCKET" ]; then
    s3_bucket_arg=(--s3-bucket "$S3_DEPLOY_BUCKET" --s3-prefix "cfn-templates")
  fi

  if [ ${#params[@]} -gt 0 ]; then
    aws cloudformation deploy \
      --template-file "$template_file" \
      --stack-name "$stack_name" \
      --capabilities CAPABILITY_IAM CAPABILITY_NAMED_IAM \
      --no-fail-on-empty-changeset \
      "${s3_bucket_arg[@]}" \
      --parameter-overrides "${params[@]}"
  else
    aws cloudformation deploy \
      --template-file "$template_file" \
      --stack-name "$stack_name" \
      --capabilities CAPABILITY_IAM CAPABILITY_NAMED_IAM \
      --no-fail-on-empty-changeset \
      "${s3_bucket_arg[@]}"
  fi

  if [ $? -ne 0 ]; then
    echo "Error: Stack deployment failed for $stack_name"
    aws cloudformation describe-stack-events \
      --stack-name "$stack_name" \
      --max-items 10 \
      --query 'StackEvents[?ResourceStatus==`CREATE_FAILED` || ResourceStatus==`UPDATE_FAILED`].[LogicalResourceId,ResourceStatusReason]' \
      --output table 2>/dev/null || echo "Could not retrieve stack events"
    exit 1
  fi

  echo "Stack deployed successfully: $stack_name"
  echo ""
}

rollback_deployment() {
  local base_name=$1

  echo "=========================================="
  echo "Rolling back deployment..."
  echo "=========================================="

  # Delete stacks in reverse dependency order
  local stacks=(
    "$base_name-cors"
    "$base_name-cloudfront"
    "$base_name-apigateway"
    "$base_name-cicd"
    "$base_name-email"
    "$base_name-cognito"
    "$base_name-foundation"
  )

  for stack in "${stacks[@]}"; do
    if aws cloudformation describe-stacks --stack-name "$stack" &>/dev/null; then
      STACK_STATUS=$(aws cloudformation describe-stacks --stack-name "$stack" --query 'Stacks[0].StackStatus' --output text 2>/dev/null)

      if [ "$STACK_STATUS" = "REVIEW_IN_PROGRESS" ]; then
        CHANGE_SET=$(aws cloudformation list-change-sets --stack-name "$stack" --query 'Summaries[0].ChangeSetName' --output text 2>/dev/null)
        if [ -n "$CHANGE_SET" ] && [ "$CHANGE_SET" != "None" ]; then
          aws cloudformation delete-change-set --stack-name "$stack" --change-set-name "$CHANGE_SET" 2>/dev/null || true
        fi
      fi

      echo "Deleting stack: $stack"
      aws cloudformation delete-stack --stack-name "$stack"
      echo "Waiting for stack deletion: $stack"
      aws cloudformation wait stack-delete-complete --stack-name "$stack"

      if [ $? -eq 0 ]; then
        echo "Successfully deleted stack: $stack"
      else
        echo "Warning: Stack deletion may have failed or timed out: $stack"
      fi
    else
      echo "Stack does not exist (skipping): $stack"
    fi
  done

  echo "Rollback completed"
  return 0
}


# ============================================================================
# Handle rollback
# ============================================================================

if [ "$ROLLBACK" = true ]; then
  if [ -z "$STACK_NAME" ]; then
    echo "Error: --stack-name is required for rollback"
    exit 1
  fi
  rollback_deployment "$STACK_NAME"
  exit 0
fi

# ============================================================================
# Validate inputs
# ============================================================================

if [ -z "$STACK_NAME" ]; then
  echo "Error: --stack-name is required"
  echo "Usage: $0 --stack-name <name> --allowed-email-domain <domain> [options]"
  echo ""
  echo "Required:"
  echo "  --stack-name <name>                   Base name for all stacks (max 12 characters)"
  echo "  --allowed-email-domain <domain>       Email domain for user registration"
  echo ""
  echo "Optional:"
  echo "  --batch-size <number>                 Emails per batch (default: 1000)"
  echo "  --email-rate-limit <number>           Max emails per second (default: 50)"
  echo "  --api-gateway-stage <name>            API Gateway stage name (default: prod)"
  echo "  --api-gateway-endpoint-type <type>    REGIONAL or PRIVATE (default: REGIONAL)"
  echo "  --contact-list-name <name>            SES Contact List name (default: email-system-contacts)"
  echo "  --allow-self-registration <bool>      Allow user self-registration (default: true)"
  echo "  --log-level <level>                   Lambda log level: DEBUG, INFO, WARN, ERROR (default: WARN)"
  echo "  --rollback                            Delete all stacks (cleanup)"
  echo ""
  echo "Optional integrations with separately deployed solutions. These are not part of"
  echo "this repository and are not required - omit them and the system deploys and runs"
  echo "with the corresponding feature simply turned off:"
  echo "  --ses-configuration-set <name>        SES Configuration Set for open/click/bounce"
  echo "                                        event tracking. Requires a configuration set"
  echo "                                        you have already created in SES."
  echo "  --token-generator-fn <arn>            Token Generator Lambda ARN for tokenized"
  echo "                                        Reply-To addresses. Requires a separately"
  echo "                                        deployed reply-handling solution."
  echo "  --insights-runtime-arn <arn>          AgentCore Runtime ARN backing the AI Sending"
  echo "                                        Insights page. Requires a separately deployed"
  echo "                                        SES analytics agent. Without it the page is"
  echo "                                        hidden from the UI."
  exit 1
fi

if [ -z "$ALLOWED_EMAIL_DOMAIN" ]; then
  echo "Error: --allowed-email-domain is required"
  exit 1
fi

if [ ${#STACK_NAME} -gt 12 ]; then
  echo "Error: Stack name is too long (${#STACK_NAME} characters). Must be 12 characters or less."
  exit 1
fi

# Set defaults
BATCH_SIZE=${BATCH_SIZE:-1000}
EMAIL_RATE_LIMIT=${EMAIL_RATE_LIMIT:-50}
API_GATEWAY_STAGE=${API_GATEWAY_STAGE:-prod}
API_GATEWAY_ENDPOINT_TYPE=${API_GATEWAY_ENDPOINT_TYPE:-REGIONAL}
CONTACT_LIST_NAME=${CONTACT_LIST_NAME:-email-system-contacts}
ALLOW_SELF_REGISTRATION=${ALLOW_SELF_REGISTRATION:-true}
SES_CONFIGURATION_SET=${SES_CONFIGURATION_SET:-}
TOKEN_GENERATOR_FN=${TOKEN_GENERATOR_FN:-}
INSIGHTS_RUNTIME_ARN=${INSIGHTS_RUNTIME_ARN:-}
LOG_LEVEL=${LOG_LEVEL:-WARN}
# Days to keep per-campaign recipient/batch tracking items. Campaign summaries in the
# campaign registry are kept indefinitely regardless. Set to 0 to never expire tracking data.
TRACKING_DATA_RETENTION_DAYS=${TRACKING_DATA_RETENTION_DAYS:-400}

# Accept never/none/off/forever as friendlier spellings of 0. "0 days" reads like
# "delete immediately" when it actually means the opposite: DynamoDB TTL is left
# switched off and tracking items are kept forever.
case "$(echo "$TRACKING_DATA_RETENTION_DAYS" | tr '[:upper:]' '[:lower:]')" in
  never|none|off|forever)
    TRACKING_DATA_RETENTION_DAYS=0
    ;;
esac

# Validate here rather than letting CloudFormation reject it several stacks in.
# Bounds match the TrackingDataRetentionDays parameter in email-stack.yaml.
if ! [[ "$TRACKING_DATA_RETENTION_DAYS" =~ ^[0-9]+$ ]] || [ "$TRACKING_DATA_RETENTION_DAYS" -gt 3650 ]; then
  echo "Error: --tracking-retention-days must be a whole number from 0 to 3650,"
  echo "       or one of: never, none, off, forever (all meaning 'do not expire')."
  echo "       Got: '$TRACKING_DATA_RETENTION_DAYS'"
  exit 1
fi

# Determine environment
IS_GOVCLOUD=false
if [[ "$REGION" == *"us-gov"* ]]; then
  IS_GOVCLOUD=true
fi

# Generate deterministic unique suffix from account ID
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
if command -v shasum &>/dev/null; then
  UNIQUE_SUFFIX=$(echo -n "${ACCOUNT_ID}" | shasum -a 256 | cut -c1-8)
elif command -v sha256sum &>/dev/null; then
  UNIQUE_SUFFIX=$(echo -n "${ACCOUNT_ID}" | sha256sum | cut -c1-8)
else
  echo "ERROR: Neither shasum nor sha256sum found. Install coreutils."
  exit 1
fi

# Derived stack names
FOUNDATION_STACK="${STACK_NAME}-foundation"
COGNITO_STACK="${STACK_NAME}-cognito"
EMAIL_STACK="${STACK_NAME}-email"
CICD_STACK="${STACK_NAME}-cicd"
CORS_STACK="${STACK_NAME}-cors"

if [ "$IS_GOVCLOUD" = true ]; then
  FRONTEND_STACK="${STACK_NAME}-apigateway"
else
  FRONTEND_STACK="${STACK_NAME}-cloudfront"
fi

echo ""
echo "=========================================="
echo "Mass Email System Deployment"
echo "=========================================="
echo "Region: $REGION"
echo "GovCloud: $IS_GOVCLOUD"
echo "Stack Name Prefix: $STACK_NAME"
echo "Allowed Email Domain: $ALLOWED_EMAIL_DOMAIN"
echo "Allow Self-Registration: $ALLOW_SELF_REGISTRATION"
echo "Batch Size: $BATCH_SIZE"
echo "Email Rate Limit: $EMAIL_RATE_LIMIT"
echo "API Gateway Stage: $API_GATEWAY_STAGE"
echo "API Gateway Endpoint Type: $API_GATEWAY_ENDPOINT_TYPE"
echo "SES Contact List Name: $CONTACT_LIST_NAME"
echo "SES Configuration Set: ${SES_CONFIGURATION_SET:-<not set>}"
echo "Token Generator ARN: ${TOKEN_GENERATOR_FN:-<not set>}"
echo "Insights Runtime ARN: ${INSIGHTS_RUNTIME_ARN:-<not set>}"
echo "Lambda Log Level: $LOG_LEVEL"
if [ "$TRACKING_DATA_RETENTION_DAYS" -eq 0 ]; then
  echo "Tracking Data Retention: never expires (DynamoDB TTL left disabled)"
else
  echo "Tracking Data Retention: ${TRACKING_DATA_RETENTION_DAYS} day(s)"
fi
echo ""
echo "Stacks to deploy:"
echo "  1. $FOUNDATION_STACK (KMS keys, logging bucket, code bucket)"
echo "  2. $COGNITO_STACK (Cognito User Pool)"
echo "  3. $EMAIL_STACK (Lambda, SQS, SES, API Gateway, Step Functions)"
echo "  4. $CICD_STACK (CI/CD pipeline)"
echo "  5. $FRONTEND_STACK (API Gateway or CloudFront)"
echo "  6. $CORS_STACK (S3 CORS update)"
echo "=========================================="
echo ""

while true; do
  read -p "Do you want to proceed with the deployment? (yes/no): " yn
  case $yn in
    [Yy]* ) break ;;
    [Nn]* ) echo "Deployment cancelled."; exit 1 ;;
    * ) echo "Please answer yes or no." ;;
  esac
done

echo ""

# ============================================================================
# Step 1: Deploy Foundation stack
# ============================================================================
echo "Step 1/6: Deploying Foundation stack..."

deploy_stack "$FOUNDATION_STACK" "CloudFormation/foundation.yaml" \
  "UniqueSuffix=$UNIQUE_SUFFIX"

LAMBDA_KMS_KEY_ARN=$(get_stack_output "$FOUNDATION_STACK" "LambdaKMSKeyArn")
CW_LOGS_KMS_KEY_ARN=$(get_stack_output "$FOUNDATION_STACK" "CloudWatchLogsKMSKeyArn")
CODE_BUCKET=$(get_stack_output "$FOUNDATION_STACK" "ReactCodeBucket")

echo "Foundation outputs:"
echo "  LambdaKMSKeyArn: $LAMBDA_KMS_KEY_ARN"
echo "  CloudWatchLogsKMSKeyArn: $CW_LOGS_KMS_KEY_ARN"
echo "  ReactCodeBucket: $CODE_BUCKET"
echo ""

# Use the foundation code bucket for uploading large CloudFormation templates
S3_DEPLOY_BUCKET="$CODE_BUCKET"

# ============================================================================
# Step 2: Deploy Cognito stack
# ============================================================================
echo "Step 2/6: Deploying Cognito stack..."

deploy_stack "$COGNITO_STACK" "CloudFormation/cognito.yaml" \
  "AllowedEmailDomain=$ALLOWED_EMAIL_DOMAIN" \
  "AllowSelfRegistration=$ALLOW_SELF_REGISTRATION" \
  "LambdaKMSKeyArn=$LAMBDA_KMS_KEY_ARN" \
  "CloudWatchLogsKMSKeyArn=$CW_LOGS_KMS_KEY_ARN"

COGNITO_USER_POOL_ID=$(get_stack_output "$COGNITO_STACK" "CognitoUserPoolId")
COGNITO_USER_POOL_CLIENT_ID=$(get_stack_output "$COGNITO_STACK" "CognitoUserPoolClientId")

echo "Cognito outputs:"
echo "  CognitoUserPoolId: $COGNITO_USER_POOL_ID"
echo "  CognitoUserPoolClientId: $COGNITO_USER_POOL_CLIENT_ID"
echo ""

# ============================================================================
# Step 3: Deploy Email stack
# ============================================================================
echo "Step 3/6: Deploying Email stack..."

EMAIL_STACK_PARAMS=(
  "BatchSize=$BATCH_SIZE"
  "EmailRateLimit=$EMAIL_RATE_LIMIT"
  "CognitoUserPoolId=$COGNITO_USER_POOL_ID"
  "ApiGatewayStageName=$API_GATEWAY_STAGE"
  "ApiGatewayEndpointType=$API_GATEWAY_ENDPOINT_TYPE"
  "ContactListName=$CONTACT_LIST_NAME"
  "LambdaKMSKeyArn=$LAMBDA_KMS_KEY_ARN"
  "CloudWatchLogsKMSKeyArn=$CW_LOGS_KMS_KEY_ARN"
  "SESConfigurationSetName=$SES_CONFIGURATION_SET"
  "TokenGeneratorFunctionArn=$TOKEN_GENERATOR_FN"
  "InsightsRuntimeArn=$INSIGHTS_RUNTIME_ARN"
  "LogLevel=$LOG_LEVEL"
  "TrackingDataRetentionDays=$TRACKING_DATA_RETENTION_DAYS"
)

deploy_stack "$EMAIL_STACK" "CloudFormation/email-stack.yaml" "${EMAIL_STACK_PARAMS[@]}"

ACCESS_LOGS_BUCKET=$(get_stack_output "$EMAIL_STACK" "AccessLogsBucket")
EMAIL_API_URL=$(get_stack_output "$EMAIL_STACK" "EmailDistributionApiGatewayUrl")
RECIPIENTS_BUCKET=$(get_stack_output "$EMAIL_STACK" "RecipientsBucketName")

echo "Email stack outputs:"
echo "  AccessLogsBucket: $ACCESS_LOGS_BUCKET"
echo "  EmailDistributionApiGatewayUrl: $EMAIL_API_URL"
echo "  RecipientsBucketName: $RECIPIENTS_BUCKET"
echo ""

# ============================================================================
# Step 4: Deploy CICD stack
# ============================================================================
echo "Step 4/6: Deploying CICD stack..."

# Package and upload React application to the foundation-managed code bucket
echo "Packaging React application..."
cd ../WebApp
# zip ADDS to an existing archive rather than replacing it, so a stale artifact
# from an interrupted run would silently ship alongside the current sources.
rm -f ../reactapplication.zip
# .git is deliberately excluded from the artifact (below), so CodeBuild cannot
# derive the commit itself. Bake the build metadata in here instead - vite.config.js
# picks these up via loadEnv() and injects them into the UI footer.
GIT_COMMIT=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)
if [ "$GIT_COMMIT" != "unknown" ] && ! git diff --quiet HEAD 2>/dev/null; then
  GIT_COMMIT="${GIT_COMMIT}-dirty"
fi
cat > .env.production <<EOF
VITE_APP_VERSION=$(node -p "require('./package.json').version")
VITE_BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)
VITE_GIT_COMMIT=$GIT_COMMIT
EOF
echo "  Build metadata: commit=$GIT_COMMIT"
# The -x guards are defense in depth: node_modules and .git must never reach the
# build, and package-lock.json is deliberately excluded so CodeBuild resolves
# dependencies fresh instead of honouring a stale local pin.
zip -r ../reactapplication.zip public src package.json index.html vite.config.js .env.production \
  -x '*/node_modules/*' '*/.git/*' '*.zip' 'package-lock.json'
rm -f .env.production
# Refuse to upload an artifact that picked up anything it shouldn't have.
if unzip -Z1 ../reactapplication.zip | grep -qE '(^|/)(node_modules|\.git)/'; then
  echo "Error: reactapplication.zip contains node_modules or .git - refusing to upload." >&2
  exit 1
fi
cd ../Infrastructure

echo "Uploading React application to s3://$CODE_BUCKET/..."
aws s3 cp ../reactapplication.zip "s3://$CODE_BUCKET/"
rm -f ../reactapplication.zip

deploy_stack "$CICD_STACK" "CloudFormation/cicd.yaml" \
  "AccessLogsBucket=$ACCESS_LOGS_BUCKET" \
  "EmailDistributionApiGatewayUrl=$EMAIL_API_URL" \
  "CodeS3BucketName=$CODE_BUCKET" \
  "CognitoUserPoolId=$COGNITO_USER_POOL_ID" \
  "CognitoUserPoolClientId=$COGNITO_USER_POOL_CLIENT_ID" \
  "InsightsRuntimeArn=$INSIGHTS_RUNTIME_ARN" \
  "UniqueSuffix=$UNIQUE_SUFFIX"

UI_CODE_BUCKET=$(get_stack_output "$CICD_STACK" "UICodeS3Bucket")

echo "CICD outputs:"
echo "  UICodeS3Bucket: $UI_CODE_BUCKET"
echo ""

# ============================================================================
# Step 5: Deploy Frontend stack (API Gateway or CloudFront)
# ============================================================================
echo "Step 5/6: Deploying Frontend stack..."

if [ "$IS_GOVCLOUD" = true ]; then
  deploy_stack "$FRONTEND_STACK" "CloudFormation/apigateway.yaml" \
    "APIGatewayName=${STACK_NAME}-APIGateway" \
    "UICodeS3Bucket=$UI_CODE_BUCKET"

  FRONTEND_ENDPOINT=$(get_stack_output "$FRONTEND_STACK" "ApiEndpoint")
  ALLOWED_ORIGIN=$(echo "$FRONTEND_ENDPOINT" | sed 's|/v1/.*||')
  FRONTEND_URL=$(get_stack_output "$FRONTEND_STACK" "UserURL")
else
  UI_CODE_BUCKET_DOMAIN=$(get_stack_output "$CICD_STACK" "UICodeS3BucketDomainName")
  UI_CODE_BUCKET_ARN=$(get_stack_output "$CICD_STACK" "UICodeS3BucketArn")

  deploy_stack "$FRONTEND_STACK" "CloudFormation/cloudfront.yaml" \
    "UICodeS3Bucket=$UI_CODE_BUCKET" \
    "UICodeS3BucketDomainName=$UI_CODE_BUCKET_DOMAIN" \
    "UICodeS3BucketArn=$UI_CODE_BUCKET_ARN" \
    "UniqueSuffix=$UNIQUE_SUFFIX"

  CF_DOMAIN=$(get_stack_output "$FRONTEND_STACK" "CloudFrontDomainName")
  ALLOWED_ORIGIN="https://${CF_DOMAIN}"
  FRONTEND_URL="https://${CF_DOMAIN}"
fi

echo "Frontend outputs:"
echo "  Frontend URL: $FRONTEND_URL"
echo "  CORS AllowedOrigin: $ALLOWED_ORIGIN"
echo ""

# ============================================================================
# Step 5b: Update Email stack with CORS origin
# ============================================================================
echo "Step 5b: Updating Email stack with CORS origin..."

if [ -z "$ALLOWED_ORIGIN" ]; then
  echo "Error: ALLOWED_ORIGIN is empty. Cannot update email stack CORS."
  echo "Check that the frontend stack deployed correctly and has an ApiEndpoint output."
  exit 1
fi

echo "  Setting AllowedOrigin=$ALLOWED_ORIGIN"

deploy_stack "$EMAIL_STACK" "CloudFormation/email-stack.yaml" \
  "${EMAIL_STACK_PARAMS[@]}" \
  "AllowedOrigin=$ALLOWED_ORIGIN"

echo ""

# ============================================================================
# Step 6: Deploy CORS update stack
# ============================================================================
echo "Step 6/6: Deploying CORS update stack..."

EMAIL_API_REST_API_ID=$(get_stack_output "$EMAIL_STACK" "EmailApiRestApiId")
EMAIL_API_STAGE_NAME=$(get_stack_output "$EMAIL_STACK" "EmailApiStageName")

deploy_stack "$CORS_STACK" "CloudFormation/cors-update.yaml" \
  "RecipientsBucketName=$RECIPIENTS_BUCKET" \
  "AllowedOrigin=$ALLOWED_ORIGIN" \
  "LambdaKMSKeyArn=$LAMBDA_KMS_KEY_ARN" \
  "CloudWatchLogsKMSKeyArn=$CW_LOGS_KMS_KEY_ARN" \
  "EmailApiRestApiId=$EMAIL_API_REST_API_ID" \
  "EmailApiStageName=$EMAIL_API_STAGE_NAME"

# ============================================================================
# Done
# ============================================================================
echo ""
echo "=========================================="
echo "Deployment completed successfully!"
echo "=========================================="
echo ""
echo "Stack Name Prefix: $STACK_NAME"
echo "Region: $REGION"
echo ""
echo "Stacks deployed:"
echo "  $FOUNDATION_STACK"
echo "  $COGNITO_STACK"
echo "  $EMAIL_STACK"
echo "  $CICD_STACK"
echo "  $FRONTEND_STACK"
echo "  $CORS_STACK"
echo ""
echo "Email Distribution API: $EMAIL_API_URL"
echo "Frontend URL: $FRONTEND_URL"
echo "UI S3 Bucket: $UI_CODE_BUCKET"
echo "Code S3 Bucket: $CODE_BUCKET"
echo ""
echo "To tear down all stacks: $0 --stack-name $STACK_NAME --rollback"
echo ""
echo "Next Steps:"
echo "1. Verify your sender email addresses in SES"
echo "2. Create email templates in SES"
echo "3. Access the web application at: $FRONTEND_URL"
echo ""
echo "The CI/CD pipeline will automatically deploy the React application"
echo "when you upload new versions of reactapplication.zip to s3://$CODE_BUCKET/"
