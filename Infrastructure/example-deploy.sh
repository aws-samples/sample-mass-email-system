#!/bin/bash

# Example deployment script for Mass Email System
# Update the values below with your actual AWS resources

# Required parameters - UPDATE THESE VALUES
STACK_NAME="email-system"
ALLOWED_EMAIL_DOMAIN="example.com"

# Optional parameters - customize as needed
BATCH_SIZE=1000
EMAIL_RATE_LIMIT=5
API_GATEWAY_STAGE="prod"
API_GATEWAY_ENDPOINT_TYPE="REGIONAL"  # Options: REGIONAL, PRIVATE
CONTACT_LIST_NAME="email-system-contacts"  # SES Contact List for subscription management
ALLOW_SELF_REGISTRATION="true"  # Allow users to self-register (true) or require admin to create users (false)

# Days before per-campaign recipient/batch tracking items expire via DynamoDB TTL.
# Use 0 or "never" to keep them forever, which leaves TTL switched off on those tables.
# Campaign summaries in the campaign registry are kept indefinitely either way.
TRACKING_DATA_RETENTION_DAYS=400

echo "Deploying Mass Email System with the following configuration:"
echo "  Stack Name Prefix: $STACK_NAME"
echo "  Allowed Email Domain: $ALLOWED_EMAIL_DOMAIN"
echo "  Allow Self-Registration: $ALLOW_SELF_REGISTRATION"
echo "  Batch Size: $BATCH_SIZE"
echo "  Email Rate Limit: $EMAIL_RATE_LIMIT"
echo "  API Gateway Stage Name: $API_GATEWAY_STAGE"
echo "  API Gateway Endpoint Type: $API_GATEWAY_ENDPOINT_TYPE"
echo "  SES Contact List Name: $CONTACT_LIST_NAME"
echo "  Tracking Data Retention: $TRACKING_DATA_RETENTION_DAYS day(s) (0 = never expires)"
echo ""
echo "This will deploy the following independent stacks:"
echo "  1. ${STACK_NAME}-foundation (KMS keys, logging bucket, code bucket)"
echo "  2. ${STACK_NAME}-cognito"
echo "  3. ${STACK_NAME}-email"
echo "  4. ${STACK_NAME}-cicd"
echo "  5. ${STACK_NAME}-apigateway (GovCloud) or ${STACK_NAME}-cloudfront (commercial)"
echo "  6. ${STACK_NAME}-cors"
echo ""

# Deploy
./deploy-email-system.sh \
  --stack-name "$STACK_NAME" \
  --allowed-email-domain "$ALLOWED_EMAIL_DOMAIN" \
  --allow-self-registration "$ALLOW_SELF_REGISTRATION" \
  --batch-size "$BATCH_SIZE" \
  --email-rate-limit "$EMAIL_RATE_LIMIT" \
  --api-gateway-stage "$API_GATEWAY_STAGE" \
  --api-gateway-endpoint-type "$API_GATEWAY_ENDPOINT_TYPE" \
  --contact-list-name "$CONTACT_LIST_NAME" \
  --tracking-retention-days "$TRACKING_DATA_RETENTION_DAYS"

# To tear down: ./deploy-email-system.sh --stack-name "$STACK_NAME" --rollback
