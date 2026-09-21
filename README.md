# 📧 Serverless Mass Email System

A sample serverless mass email solution built on AWS. Upload a CSV of recipients, pick an SES template, and launch a campaign that delivers to potentially millions of email inboxes using Step Functions to orchestrate batched sending through SQS and SES. Includes a React web UI for managing templates, recipient lists, and campaigns — with Cognito auth, file attachments, embedded image support, and a campaign monitor that tracks delivery per recipient via DynamoDB. Deploys as 6 independent CloudFormation stacks with full KMS encryption, WAF protection, and least privileged IAM policies and roles. Works in both commercial AWS and GovCloud regions.

**Note: This is a sample solution and is not intended for production deployment.**

## 📑 Table of Contents

- [✨ Features](#-features)
- [📂 Project Structure](#-project-structure)
- [🏗️ Architecture](#️-architecture)
- [📋 Prerequisites](#-prerequisites)
- [🚀 Deploy](#-deploy)
- [🔌 Optional Integrations](#-optional-integrations)
- [🔄 Updating the Web UI](#-updating-the-web-ui)
- [🖥️ Accessing the App](#️-accessing-the-app)
- [📊 Campaign Monitoring](#-campaign-monitoring)
- [📡 API Endpoints](#-api-endpoints)
- [⚡ Scaling](#-scaling)
- [🔒 Security](#-security)
- [🧹 Tear Down](#-tear-down)
- [🐛 Troubleshooting](#-troubleshooting)
- [🤝 Contributing](#-contributing)
- [📄 License](#-license)

## ✨ Features

- Mass email campaigns to millions of recipients via batched SQS/SES sending
- Step Functions orchestration with configurable batch sizes and rate limits
- Rich HTML email template editor with embedded image support
- File attachments (up to 10MB per file, 25MB total per email)
- CSV recipient list upload with presigned S3 URLs
- SES contact list and topic-based subscription management
- Individual (ad hoc) email sending with template support
- Campaign monitor with auto-refresh, per-batch progress, and per-recipient delivery status
- Editable campaign names, applied at any time including mid-send
- Server-side recipient search across an entire campaign, with sortable paginated results
- Campaign registry so completed campaigns stay listed after Step Functions history expires
- Configurable DynamoDB TTL on per-campaign tracking data; campaign summaries kept indefinitely
- React web UI with Cloudscape Design System, light and dark mode
- Cognito authentication with domain-restricted sign-up and background session refresh
- Client-side HTML sanitization (DOMPurify) for template preview
- Error boundaries, retry with exponential backoff, and build version metadata in the UI
- CI/CD pipeline (CodePipeline + CodeBuild) triggered by S3 upload
- Full KMS encryption at rest, TLS in transit
- WAF protection with rate limiting on API Gateway
- Least-privilege IAM policies across all resources
- Configurable Lambda log level, defaulting to WARN to limit log volume
- Commercial AWS and GovCloud region support
- 6 independent CloudFormation stacks for modular deployment
- Optional integrations for SES event tracking, tokenized replies, and AI sending insights

## 📂 Project Structure

```
├── Infrastructure/
│   ├── CloudFormation/
│   │   ├── apigateway.yaml      # API Gateway frontend hosting (GovCloud)
│   │   ├── cicd.yaml            # CodePipeline + CodeBuild
│   │   ├── cloudfront.yaml      # CloudFront distribution (commercial)
│   │   ├── cognito.yaml         # Cognito user pool
│   │   ├── cors-update.yaml     # S3 CORS configuration
│   │   ├── email-stack.yaml     # Lambda, SQS, SES, Step Functions, DynamoDB
│   │   └── foundation.yaml      # KMS keys, S3 buckets
│   ├── setup.sh                 # Interactive setup, generates my-deploy.sh
│   ├── deploy-email-system.sh   # Deployment script
│   ├── destroy-email-system.sh  # Teardown script
│   ├── example-deploy.sh        # Example deployment configuration
│   └── backfill-campaign-registry.py  # Optional: recover pre-registry campaigns
├── WebApp/
│   ├── src/
│   │   ├── App.jsx              # Main app with Cognito auth
│   │   ├── AppLayout.jsx        # Cloudscape layout and navigation
│   │   ├── EmailContent.jsx     # Ad hoc email composer
│   │   ├── MassEmail.jsx        # Campaign launcher
│   │   ├── CampaignMonitor.jsx  # Campaign list, detail, and recipient search
│   │   ├── ManageTemplates.jsx  # Template CRUD
│   │   ├── ManageRecipients.jsx # Recipient list management
│   │   ├── SendingInsights.jsx  # AI sending insights chat (optional integration)
│   │   ├── QuillEditor.jsx      # Rich text editor
│   │   ├── SafeHtml.jsx         # Sanitized HTML renderer
│   │   ├── sanitize.js          # Shared DOMPurify configuration
│   │   ├── ErrorBoundary.jsx    # Top-level React error boundary
│   │   ├── SessionContext.js    # Credentials context
│   │   ├── useSessionRefresh.js # Background Cognito session refresh
│   │   ├── cognitoApiUtils.js   # Authenticated fetch helper
│   │   ├── aws-config.js        # Amplify config and feature flags
│   │   ├── version.js           # Build metadata injected by Vite
│   │   ├── components/
│   │   │   ├── EmptyState.jsx   # Shared empty-state placeholder
│   │   │   └── LoadingSpinner.jsx
│   │   └── utils/
│   │       ├── apiRetry.js      # Retry with exponential backoff
│   │       └── validation.js    # Email, template, and campaign name validation
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── sample-templates/            # Example HTML/text templates and recipient CSVs
└── README.md
```

The lockfile is not committed. CodeBuild installs with `npm install`, and the deploy script excludes `package-lock.json` from the build artifact so dependencies resolve fresh rather than from a stale local pin.

## 🏗️ Architecture

### Frontend
![Frontend Architecture](frontend_arch.png)

### Backend
![Backend Architecture](backend_arch.png)

### Campaign Workflow
```mermaid
flowchart LR
    A[React UI] -->|POST /campaigns| B[API Gateway]
    B --> C[Campaign Initiator Lambda]
    C -->|Start Execution| D[Step Functions]

    subgraph Step Functions
        D --> E[Setup Campaign Resources]
        E --> F[Extract Data & Create Batches]
        F --> G[Process Batches - Map State]
        G -->|Per Batch| H[Batch Processor Lambda]
        H -->|Send Messages| I[SQS Queue]
        G --> J[Wait 60s]
        J --> K{All Batches Complete?}
        K -->|No| J
        K -->|Yes| L[Campaign Complete]
    end

    I -->|Trigger| M[Email Sender Lambda]
    M --> N[Amazon SES]
    N -->|Deliver| O[📬 Recipients]

    H -->|Start Monitor| P[Batch Monitor State Machine]
    P -->|Check Status| Q[DynamoDB Tracking]
```

| Component | Services |
|-----------|----------|
| Frontend | React + Vite, hosted via S3 + API Gateway (GovCloud) or CloudFront |
| Auth | Amazon Cognito |
| API | API Gateway + Lambda |
| Orchestration | Step Functions + SQS |
| Email | Amazon SES |
| Storage | S3 (batches, recipients, attachments), DynamoDB (tracking) |
| Security | KMS encryption, WAF, least privileged IAM |

## 📋 Prerequisites

- **AWS Account** with appropriate permissions (CloudFormation, S3, Lambda, etc.)
- **Bash shell with AWS CLI** installed and configured with credentials (AWS CloudShell recommended)
- **SES** configured with verified sender email addresses and contact list created
- **SES** production access (for sending to large numbers of recipients)
- **Node.js 22+** and npm

### SES Setup

```bash
# Create contact list
aws sesv2 create-contact-list --contact-list-name email-system-contacts

# Add a topic (optional)
aws sesv2 update-contact-list \
  --contact-list-name "email-system-contacts" \
  --topics '[{"TopicName":"Newsletter","DisplayName":"Newsletter","Description":"Monthly newsletter","DefaultSubscriptionStatus":"OPT_IN"}]'

# Verify sender email
aws ses verify-email-identity --email-address sender@yourdomain.com
```

## 🚀 Deploy

```bash
git clone https://github.com/aws-samples/sample-mass-email-system.git
cd sample-mass-email-system
```

The system deploys 6 independent CloudFormation stacks in order:

1. **foundation** — KMS keys, S3 access logs bucket, React code bucket
2. **cognito** — User pool + app client
3. **email** — Lambda, SQS, SES, API Gateway, Step Functions, DynamoDB
4. **cicd** — CodePipeline + CodeBuild (builds and deploys React app)
5. **apigateway** (GovCloud) or **cloudfront** (commercial) — Frontend hosting
6. **cors** — Custom resource to set S3 CORS with the frontend origin

### Quick Start (interactive)

`setup.sh` walks through every setting, validates each answer, and writes a `my-deploy.sh` with your configuration. Press Enter to accept defaults and to skip all optional integrations.

```bash
cd Infrastructure
./setup.sh
./my-deploy.sh
```

### Quick Start (edit a template)

```bash
# Copy and edit the example script
cp Infrastructure/example-deploy.sh Infrastructure/my-deploy.sh
vim Infrastructure/my-deploy.sh

# Run it
cd Infrastructure
./my-deploy.sh
```

### Direct Deploy

```bash
cd Infrastructure
./deploy-email-system.sh \
  --stack-name email-system \
  --allowed-email-domain yourdomain.com
```

### Parameters

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `--stack-name` | ✅ | — | Base name for all stacks (≤12 chars) |
| `--allowed-email-domain` | ✅ | — | Email domain for Cognito sign-up |
| `--batch-size` | | `1000` | Recipients per batch file |
| `--email-rate-limit` | | `50` | Max emails per second |
| `--api-gateway-stage` | | `prod` | API Gateway stage name |
| `--api-gateway-endpoint-type` | | `REGIONAL` | `REGIONAL` or `PRIVATE` |
| `--contact-list-name` | | `email-system-contacts` | SES contact list name |
| `--allow-self-registration` | | `true` | Let users sign themselves up, or require an admin to create them |
| `--log-level` | | `WARN` | Lambda log level: `DEBUG`, `INFO`, `WARN`, `ERROR`, `CRITICAL` |
| `--tracking-retention-days` | | `400` | Days before per-campaign tracking items expire. `0` or `never` keeps them forever |
| `--rollback` | | — | Delete all stacks instead of deploying |

Three further parameters connect to [optional integrations](#-optional-integrations) and can be omitted.

The script auto-detects GovCloud regions and adjusts accordingly.

### Tracking Data Retention

Every campaign creates its own pair of DynamoDB tracking tables, one keyed by recipient and one by batch. Those per-recipient items carry an `ExpirationTime` attribute and the tables have [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TimeToLive.html) enabled against it, so the items are removed automatically once they age out. **The default is 400 days.**

Campaign summaries in the campaign registry are kept indefinitely and are never affected by this setting, so your Campaign Monitor history survives regardless. Retention applies only to the granular per-recipient and per-batch rows.

Set it at deploy time:

```bash
# Keep tracking data for 90 days instead of 400
./deploy-email-system.sh --stack-name email-system \
  --allowed-email-domain yourdomain.com \
  --tracking-retention-days 90
```

**To disable expiry entirely, pass `0` or `never`:**

```bash
./deploy-email-system.sh --stack-name email-system \
  --allowed-email-domain yourdomain.com \
  --tracking-retention-days never
```

With retention disabled, the deployment skips enabling TTL on the tracking tables and writes items without an `ExpirationTime` attribute, so nothing expires and the data is kept forever. `never`, `none`, `off`, and `forever` are all accepted as aliases for `0`, since "0 days" can otherwise read like "delete immediately."

Accepted values are `0` through `3650` (10 years). The flag maps to the email stack's `TrackingDataRetentionDays` parameter, which you can also set directly on that stack, and `setup.sh` prompts for it when generating `my-deploy.sh`.

Retention is applied at campaign creation, so changing it affects campaigns created afterwards. Tables that already exist keep the TTL setting and expiry timestamps they were created with. Note also that DynamoDB TTL deletion is best-effort background work, typically within a few days of the timestamp passing, so expired items can briefly remain visible to reads.

## 🔌 Optional Integrations

These three parameters wire the system up to solutions you deploy separately. **None of them are part of this repository and none are required.** Omit them, or press Enter past them in `setup.sh`, and the system deploys and runs normally with the corresponding feature switched off.

| Parameter | Enables | Without it |
|-----------|---------|------------|
| `--ses-configuration-set <name>` | Open, click, bounce, and complaint event tracking, which populates the delivery statistics in Campaign Monitor. Requires an [SES configuration set](https://docs.aws.amazon.com/ses/latest/dg/using-configuration-sets.html) you have already created. | Campaigns send normally. Send and failure counts still come from the tracking tables; open, click, and bounce metrics stay at zero. |
| `--token-generator-fn <arn>` | Tokenized `Reply-To` addresses, so recipient replies can be handled by a separately deployed reply-handling solution. Expects that solution's Token Generator Lambda ARN. | Emails use the sender address as `Reply-To`. |
| `--insights-runtime-arn <arn>` | The **AI Sending Insights** page, a chat view for asking natural language questions about your SES sending. Requires a separately deployed SES analytics agent exposing an AgentCore Runtime. | The page and its nav entry are hidden from the UI, and the `/insights` endpoint is not created. |

Each is independent, so you can enable any one without the others.

## 🔄 Updating the Web UI

The CI/CD pipeline triggers automatically when a new `reactapplication.zip` is uploaded to the code bucket. After making changes to the `WebApp/` source:

```bash
# Package the app. package-lock.json is deliberately left out so CodeBuild
# resolves dependencies fresh rather than from a stale local pin.
cd WebApp
zip -r ../reactapplication.zip public src package.json index.html vite.config.js
cd ..

# Get the code bucket name (replace with your stack name)
CODE_BUCKET=$(aws cloudformation describe-stacks \
  --stack-name <stack-name>-foundation \
  --query "Stacks[0].Outputs[?OutputKey=='ReactCodeBucket'].OutputValue" \
  --output text)

# Upload to trigger the pipeline
aws s3 cp reactapplication.zip "s3://$CODE_BUCKET/"
```

EventBridge detects the S3 upload and kicks off CodePipeline → CodeBuild automatically. CodeBuild installs dependencies, runs `vite build`, and syncs the output to the UI hosting bucket. You can monitor progress in the CodePipeline console.

## 🖥️ Accessing the App

After deployment, the script prints the frontend URL.

- **GovCloud**: `https://<api-id>.execute-api.<region>.amazonaws.com/v1/email/index.html`
- **Commercial**: `https://<cloudfront-domain>/`

Sign up with an email matching your `--allowed-email-domain`, verify via the Cognito email code, and you're in.

The UI has these pages:

| Page | Purpose |
|------|---------|
| Ad Hoc Email | Compose and send a single email, optionally from a template |
| Mass Email | Launch a campaign against a recipient list |
| Campaign Monitor | Track campaigns, batches, and per-recipient delivery status |
| Manage Templates | Create, edit, and delete SES templates |
| Manage Recipients | Upload and manage recipient lists |
| AI Sending Insights | Only present when the [insights integration](#-optional-integrations) is configured |

Light and dark mode are toggled from the top navigation. The footer shows the app version, build time, and commit of the deployed build.

### Template Creation
![Template Creation](template_creation.png)

### Email Campaign
![Email Campaign](campaign.png)

### Campaign Monitor
![Campaign Monitor](monitor.png)

## 📊 Campaign Monitoring

**Campaign Monitor** lists every campaign with its status, recipient count, and start and end times, refreshing every 30 seconds while open. Selecting a campaign opens a detail view that refreshes every 15 seconds and shows:

- **Overview** — campaign name, ID, status, template, sender, timings, recipient list, attachment count
- **Delivery statistics** — sent, delivered, bounced, complaints, failed, pending, opened, clicked, with an overall progress bar
- **Batches** — per-batch status and recipient/queued counts
- **Recipients** — per-recipient status, send time, attempt count, and open/click flags, sortable and paginated

Open, click, bounce, and complaint figures depend on the optional [SES configuration set integration](#-optional-integrations). Without it, campaigns still send and the send, failure, and pending counts still populate.

**Campaign names** are optional and editable at any time, including while a campaign is still sending. Only that one attribute changes, so tracking data is untouched. Campaigns without a name fall back to their ID.

**Recipient search** runs server-side across every recipient in the campaign, not just the page on screen, so it still finds an address in a campaign of millions.

**Campaign registry.** Step Functions execution history expires after 90 days. A DynamoDB registry table records each campaign as it runs so it stays listed indefinitely, which also means the monitor does not have to scan every tracking table on each refresh. Campaigns that ran before the registry existed show as `ARCHIVED`. `Infrastructure/backfill-campaign-registry.py` can reconstruct registry rows for those from their surviving tracking tables. It reports by default and only writes with `--apply`, never overwriting a row recorded live:

```bash
cd Infrastructure
./backfill-campaign-registry.py --region <region>          # dry run
./backfill-campaign-registry.py --region <region> --apply  # write
```

## 📡 API Endpoints

All endpoints require a Cognito JWT token via `Authorization: Bearer <token>`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/templates` | List email templates |
| POST | `/templates` | Create template |
| GET | `/templates/{templateName}` | Get template |
| PUT | `/templates/{templateName}` | Update template |
| DELETE | `/templates/{templateName}` | Delete template |
| POST | `/send-email` | Send individual email |
| GET | `/campaigns` | List campaigns |
| POST | `/campaigns` | Launch email campaign |
| GET | `/campaigns/{campaignId}` | Campaign detail, batches, and recipients. `?search=` filters recipients server-side |
| PUT | `/campaigns/{campaignId}` | Set the campaign display name |
| GET | `/recipients-lists` | List uploaded recipient lists |
| POST | `/create-recipients-table` | Create the tracking table for a recipient list |
| DELETE | `/delete-recipients-table` | Delete a recipient tracking table |
| DELETE | `/delete-recipient-file` | Delete an uploaded recipient file |
| GET | `/generate-upload-url` | Presigned S3 URL for recipient list upload |
| GET | `/topics` | List SES contact list topics |
| GET | `/verified-emails` | List verified sender emails |
| POST | `/insights` | AI sending insights query. Only created when the [insights integration](#-optional-integrations) is configured |

## ⚡ Scaling

| Setting | Default | Notes |
|---------|---------|-------|
| Batch size | 1,000 | Increase to 10,000-100,000 for large campaigns |
| Email rate | 50/sec | Match to your SES sending quota |
| Lambda concurrency | 50 | Adjust per function as needed |
| Attachment limit | 10MB per file, 25MB total | SES limit |

Check your SES quota:
```bash
aws sesv2 get-account
```

## 🔒 Security

- All data encrypted at rest (KMS) and in transit (TLS)
- S3 buckets: versioning, public access blocked, access logging, SSL-only policies
- API Gateway: Cognito authorizer, WAF with rate limiting
- Lambda: least-privilege IAM, reserved concurrency, dead letter queues
- DynamoDB: KMS encryption, TTL for automatic cleanup
- Deterministic bucket naming (hashed account ID) prevents orphaned resources
- Template HTML is sanitized with DOMPurify before preview
- Lambda log level defaults to `WARN` to keep sensitive values out of logs; raise it only for troubleshooting

Two settings decide who can reach a deployment, and the defaults are permissive because this is a sample. Review both before deploying anywhere reachable:

- `--allowed-email-domain` restricts which email domains may register. `setup.sh` offers `*` (any domain) as its default.
- `--allow-self-registration` defaults to `true`, letting users create their own accounts. Set it to `false` to require an administrator to create every user.

Left at their most permissive, anyone who reaches the app URL and holds any email address can self-register and send mass email from your verified SES identity.

## 🧹 Tear Down

Use the [`destroy-email-system.sh`](Infrastructure/destroy-email-system.sh) script to cleanly remove all resources. It automatically empties all S3 buckets (including versioned objects and delete markers), deletes stacks in the correct dependency order, retries failed deletions up to 3 times, and cleans up orphaned CloudWatch log groups.

```bash
# Interactive (prompts for confirmation)
cd Infrastructure
./destroy-email-system.sh --stack-name <your-stack-name>

# Non-interactive
./destroy-email-system.sh --stack-name <your-stack-name> --yes
```

Do not delete stacks manually in the CloudFormation console — S3 buckets with versioning enabled will cause stack deletion to fail.

## 🐛 Troubleshooting

**Deploy fails on email-stack (template too large)**: The deploy script automatically uploads large templates to S3. Make sure the foundation stack deployed successfully first.

**CodeBuild fails with Node.js version error**: The buildspec uses Node 22. Ensure `cicd.yaml` has `runtime-versions: nodejs: 22` in the install phase.

**KMS AccessDeniedException in Lambda**: Check that the Lambda execution role has `kms:Decrypt` on both the Lambda KMS key and the DynamoDB KMS key.

**S3 CORS errors in browser**: The CORS stack (step 6) sets the allowed origin automatically. If you redeployed the frontend stack, redeploy the CORS stack too.

**Sticky template loading**: Clear browser cache. API Gateway caching has been removed from the templates.

**AI Sending Insights page is missing**: It only appears when `--insights-runtime-arn` was supplied at deploy time. See [Optional Integrations](#-optional-integrations).

**Open and click counts stay at zero**: These come from SES event tracking, which needs `--ses-configuration-set`. Send, failure, and pending counts do not depend on it.

**A campaign reports failures citing "variables this system cannot populate"**: The sender validates each SES template before sending. For a templated send it can only populate `{{firstName}}`, `{{lastName}}`, `{{emailId}}`, and `{{amazonSESUnsubscribeUrl}}`. If a template references any other placeholder (for example snake_case `{{first_name}}` or fields like `{{plan}}`), Amazon SES would fail to render it — so the sender fails those recipients up front with a clear reason instead of issuing sends that silently never arrive. This usually means the template was authored for a different system; recreate it using only the supported variables.

**Campaigns show as ARCHIVED with no recipient count**: They ran before the campaign registry existed, or their Step Functions history has expired. See [Campaign Monitoring](#-campaign-monitoring) for the backfill script.

**Lambda logs are nearly empty**: Log level defaults to `WARN`. Redeploy with `--log-level INFO` or `DEBUG` while troubleshooting.

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## 📄 License
This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.