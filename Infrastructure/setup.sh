#!/bin/bash

# Interactive setup script for Sample Mass Email System
# Generates a personalized my-deploy.sh with your configuration

set -e

echo ""
echo "=========================================="
echo "  Sample Mass Email System - Setup"
echo "=========================================="
echo ""
echo "This script will walk you through the configuration"
echo "and generate your personal deployment script (my-deploy.sh)."
echo ""

# Check if my-deploy.sh already exists
if [ -f "my-deploy.sh" ]; then
  echo "A my-deploy.sh file already exists."
  read -p "Overwrite it? (yes/no) [no]: " OVERWRITE
  OVERWRITE=${OVERWRITE:-no}
  if [[ ! "$OVERWRITE" =~ ^[Yy] ]]; then
    echo "Setup cancelled. Your existing my-deploy.sh was not changed."
    exit 0
  fi
  echo ""
fi

# --- Required Parameters ---

echo "-- Required Settings --"
echo ""

# Stack Name
while true; do
  read -p "Stack name (12 chars max, no spaces) [email-system]: " STACK_NAME
  STACK_NAME=${STACK_NAME:-email-system}

  if [ ${#STACK_NAME} -gt 12 ]; then
    echo "  Error: Stack name must be 12 characters or less (got ${#STACK_NAME})."
  elif [[ "$STACK_NAME" =~ [[:space:]] ]]; then
    echo "  Error: Stack name cannot contain spaces."
  elif [[ ! "$STACK_NAME" =~ ^[a-zA-Z][a-zA-Z0-9-]*$ ]]; then
    echo "  Error: Stack name must start with a letter and contain only letters, numbers, and hyphens."
  else
    break
  fi
done

# Allowed Email Domain
while true; do
  read -p "Allowed email domain for user signups (* for any domain) [*]: " ALLOWED_EMAIL_DOMAIN
  ALLOWED_EMAIL_DOMAIN=${ALLOWED_EMAIL_DOMAIN:-*}

  if [ "$ALLOWED_EMAIL_DOMAIN" = "*" ]; then
    break
  elif [[ ! "$ALLOWED_EMAIL_DOMAIN" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,}$ ]]; then
    echo "  Error: That doesn't look like a valid domain. Use * to allow any domain."
  else
    break
  fi
done

echo ""
echo "-- Optional Settings (press Enter to accept defaults) --"
echo ""

# Self Registration
read -p "Allow users to self-register? (true/false) [true]: " ALLOW_SELF_REGISTRATION
ALLOW_SELF_REGISTRATION=${ALLOW_SELF_REGISTRATION:-true}
if [[ ! "$ALLOW_SELF_REGISTRATION" =~ ^(true|false)$ ]]; then
  echo "  Invalid value, defaulting to true."
  ALLOW_SELF_REGISTRATION="true"
fi

# Batch Size
read -p "Batch size (recipients per batch) [1000]: " BATCH_SIZE
BATCH_SIZE=${BATCH_SIZE:-1000}
if ! [[ "$BATCH_SIZE" =~ ^[0-9]+$ ]]; then
  echo "  Invalid number, defaulting to 1000."
  BATCH_SIZE=1000
fi

# Email Rate Limit
read -p "Email rate limit (emails/second) [5]: " EMAIL_RATE_LIMIT
EMAIL_RATE_LIMIT=${EMAIL_RATE_LIMIT:-5}
if ! [[ "$EMAIL_RATE_LIMIT" =~ ^[0-9]+$ ]]; then
  echo "  Invalid number, defaulting to 5."
  EMAIL_RATE_LIMIT=5
fi

# API Gateway Stage
read -p "API Gateway stage name [prod]: " API_GATEWAY_STAGE
API_GATEWAY_STAGE=${API_GATEWAY_STAGE:-prod}

# API Gateway Endpoint Type
read -p "API Gateway endpoint type (REGIONAL/PRIVATE) [REGIONAL]: " API_GATEWAY_ENDPOINT_TYPE
API_GATEWAY_ENDPOINT_TYPE=${API_GATEWAY_ENDPOINT_TYPE:-REGIONAL}
if [[ ! "$API_GATEWAY_ENDPOINT_TYPE" =~ ^(REGIONAL|PRIVATE)$ ]]; then
  echo "  Invalid type, defaulting to REGIONAL."
  API_GATEWAY_ENDPOINT_TYPE="REGIONAL"
fi

# Contact List Name
read -p "SES contact list name [email-system-contacts]: " CONTACT_LIST_NAME
CONTACT_LIST_NAME=${CONTACT_LIST_NAME:-email-system-contacts}

# Tracking Data Retention
echo ""
echo "  Each campaign gets its own recipient and batch tracking tables. DynamoDB TTL"
echo "  removes those per-recipient items after the number of days you set here."
echo "  Campaign summaries in the campaign registry are kept indefinitely either way,"
echo "  so Campaign Monitor history survives regardless of this setting."
echo "  Enter 0 or 'never' to keep tracking data forever (TTL is left switched off)."
read -p "Tracking data retention in days (0 or 'never' to keep forever) [400]: " TRACKING_DATA_RETENTION_DAYS
TRACKING_DATA_RETENTION_DAYS=${TRACKING_DATA_RETENTION_DAYS:-400}
case "$(echo "$TRACKING_DATA_RETENTION_DAYS" | tr '[:upper:]' '[:lower:]')" in
  never|none|off|forever)
    TRACKING_DATA_RETENTION_DAYS=0
    ;;
esac
if ! [[ "$TRACKING_DATA_RETENTION_DAYS" =~ ^[0-9]+$ ]] || [ "$TRACKING_DATA_RETENTION_DAYS" -gt 3650 ]; then
  echo "  Invalid value (expected 0-3650 or 'never'), defaulting to 400."
  TRACKING_DATA_RETENTION_DAYS=400
fi

# --- Optional Integrations ---
#
# Everything below is optional and hooks this system up to solutions that are
# deployed separately and are not part of this repository. Press Enter at each
# prompt to skip. Skipping is the normal path: the system deploys and runs fully,
# with the corresponding feature turned off.

echo ""
echo "-- Optional Integrations (press Enter to skip any of these) --"
echo ""
echo "  These connect to solutions you deploy separately. They are not included in"
echo "  this repository and none of them are required. Skip them all and the system"
echo "  still deploys and runs, just without those extra features."
echo ""

# SES Configuration Set (enables open/click/bounce event tracking)
echo "  (Optional) An SES Configuration Set enables open, click, and bounce event"
echo "  tracking, which populates the delivery statistics in Campaign Monitor."
echo "  Enter the name of a configuration set you have already created in SES."
echo "  Leave empty and campaigns still send; only the event metrics are unavailable."
read -p "SES Configuration Set name (leave empty to skip): " SES_CONFIGURATION_SET
SES_CONFIGURATION_SET=${SES_CONFIGURATION_SET:-}

# Token Generator (tokenized Reply-To for an external reply-handling solution)
echo ""
echo "  (Optional) A Token Generator Lambda enables tokenized Reply-To addresses, so"
echo "  recipients can reply and have those replies handled by a separately deployed"
echo "  reply-handling solution. Enter that Lambda's ARN (exported by that solution's"
echo "  stack as TokenGeneratorFunctionArn)."
echo "  Leave empty and emails use the normal sender address as Reply-To."
read -p "Token Generator Lambda ARN (leave empty to skip): " TOKEN_GENERATOR_FN
TOKEN_GENERATOR_FN=${TOKEN_GENERATOR_FN:-}

# Insights Runtime (backs the AI Sending Insights page)
echo ""
echo "  (Optional) An AgentCore Runtime ARN backs the AI Sending Insights page, a chat"
echo "  view for asking natural language questions about your SES sending. It requires a"
echo "  separately deployed SES analytics agent."
echo "  Leave empty and the page is simply hidden from the UI."
read -p "Insights AgentCore Runtime ARN (leave empty to skip): " INSIGHTS_RUNTIME_ARN
INSIGHTS_RUNTIME_ARN=${INSIGHTS_RUNTIME_ARN:-}

# --- Summary & Confirmation ---

echo ""
echo "=========================================="
echo "  Configuration Summary"
echo "=========================================="
echo ""
echo "  Stack Name:            $STACK_NAME"
echo "  Email Domain:          $ALLOWED_EMAIL_DOMAIN"
echo "  Self-Registration:     $ALLOW_SELF_REGISTRATION"
echo "  Batch Size:            $BATCH_SIZE"
echo "  Email Rate Limit:      $EMAIL_RATE_LIMIT/sec"
echo "  API Gateway Stage:     $API_GATEWAY_STAGE"
echo "  API Gateway Endpoint:  $API_GATEWAY_ENDPOINT_TYPE"
echo "  SES Contact List:      $CONTACT_LIST_NAME"
if [ "$TRACKING_DATA_RETENTION_DAYS" -eq 0 ]; then
echo "  Tracking Retention:    never expires (TTL disabled)"
else
echo "  Tracking Retention:    $TRACKING_DATA_RETENTION_DAYS day(s)"
fi
if [ -n "$SES_CONFIGURATION_SET" ] || [ -n "$TOKEN_GENERATOR_FN" ] || [ -n "$INSIGHTS_RUNTIME_ARN" ]; then
echo ""
echo "  Optional integrations:"
[ -n "$SES_CONFIGURATION_SET" ] && echo "    SES Config Set:      $SES_CONFIGURATION_SET"
[ -n "$TOKEN_GENERATOR_FN" ]    && echo "    Token Generator:     $TOKEN_GENERATOR_FN"
[ -n "$INSIGHTS_RUNTIME_ARN" ]  && echo "    Insights Runtime:    $INSIGHTS_RUNTIME_ARN"
else
echo ""
echo "  Optional integrations: none (all skipped)"
fi
echo ""

read -p "Generate my-deploy.sh with these settings? (yes/no) [yes]: " CONFIRM
CONFIRM=${CONFIRM:-yes}

if [[ ! "$CONFIRM" =~ ^[Yy] ]]; then
  echo "Setup cancelled. No files were created."
  exit 0
fi

# --- Generate my-deploy.sh ---

cat > my-deploy.sh << EOF
#!/bin/bash

# Deployment script for Sample Mass Email System
# Generated by setup.sh on $(date -u +"%Y-%m-%d %H:%M:%S UTC")

# Required parameters
STACK_NAME="$STACK_NAME"
ALLOWED_EMAIL_DOMAIN="$ALLOWED_EMAIL_DOMAIN"

# Optional parameters
BATCH_SIZE=$BATCH_SIZE
EMAIL_RATE_LIMIT=$EMAIL_RATE_LIMIT
API_GATEWAY_STAGE="$API_GATEWAY_STAGE"
API_GATEWAY_ENDPOINT_TYPE="$API_GATEWAY_ENDPOINT_TYPE"
CONTACT_LIST_NAME="$CONTACT_LIST_NAME"
ALLOW_SELF_REGISTRATION="$ALLOW_SELF_REGISTRATION"

# Days before per-campaign recipient/batch tracking items expire via DynamoDB TTL.
# 0 keeps them forever (TTL stays disabled). Campaign registry summaries are always kept.
TRACKING_DATA_RETENTION_DAYS=$TRACKING_DATA_RETENTION_DAYS

# Optional integrations with separately deployed solutions. Empty means the feature
# is off; the system deploys and runs normally either way.
SES_CONFIGURATION_SET="$SES_CONFIGURATION_SET"
TOKEN_GENERATOR_FN="$TOKEN_GENERATOR_FN"
INSIGHTS_RUNTIME_ARN="$INSIGHTS_RUNTIME_ARN"

echo "Deploying Sample Mass Email System with the following configuration:"
echo "  Stack Name: \$STACK_NAME"
echo "  Allowed Email Domain: \$ALLOWED_EMAIL_DOMAIN"
echo "  Allow Self-Registration: \$ALLOW_SELF_REGISTRATION"
echo "  Batch Size: \$BATCH_SIZE"
echo "  Email Rate Limit: \$EMAIL_RATE_LIMIT"
echo "  API Gateway Stage Name: \$API_GATEWAY_STAGE"
echo "  API Gateway Endpoint Type: \$API_GATEWAY_ENDPOINT_TYPE"
echo "  SES Contact List Name: \$CONTACT_LIST_NAME"
if [ "\$TRACKING_DATA_RETENTION_DAYS" -eq 0 ]; then
echo "  Tracking Retention:    never expires (TTL disabled)"
else
echo "  Tracking Retention:    \$TRACKING_DATA_RETENTION_DAYS day(s)"
fi
if [ -n "\$SES_CONFIGURATION_SET" ]; then
echo "  SES Configuration Set: \$SES_CONFIGURATION_SET"
fi
if [ -n "\$TOKEN_GENERATOR_FN" ]; then
echo "  Token Generator ARN:   \$TOKEN_GENERATOR_FN"
fi
if [ -n "\$INSIGHTS_RUNTIME_ARN" ]; then
echo "  Insights Runtime ARN:  \$INSIGHTS_RUNTIME_ARN"
fi
echo ""

# Run the deployment
./deploy-email-system.sh \\
  --stack-name "\$STACK_NAME" \\
  --allowed-email-domain "\$ALLOWED_EMAIL_DOMAIN" \\
  --allow-self-registration "\$ALLOW_SELF_REGISTRATION" \\
  --batch-size "\$BATCH_SIZE" \\
  --email-rate-limit "\$EMAIL_RATE_LIMIT" \\
  --api-gateway-stage "\$API_GATEWAY_STAGE" \\
  --api-gateway-endpoint-type "\$API_GATEWAY_ENDPOINT_TYPE" \\
  --contact-list-name "\$CONTACT_LIST_NAME" \\
  --tracking-retention-days "\$TRACKING_DATA_RETENTION_DAYS" \\
  --ses-configuration-set "\$SES_CONFIGURATION_SET" \\
  --token-generator-fn "\$TOKEN_GENERATOR_FN" \\
  --insights-runtime-arn "\$INSIGHTS_RUNTIME_ARN"
EOF

chmod +x my-deploy.sh

echo ""
echo "Created my-deploy.sh (this file is gitignored and won't be committed)."
echo ""
echo "To deploy, run:"
echo "  ./my-deploy.sh"
echo ""
