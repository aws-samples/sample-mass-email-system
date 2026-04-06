# 📧 Serverless Mass Email System

A sample serverless mass email solution built on AWS. Upload a CSV of recipients, pick an SES template, and launch a campaign that delivers to potentially millions of email inboxes using Step Functions to orchestrate batched sending through SQS and SES. Includes a React web UI for managing templates, recipient lists, and campaigns — with Cognito auth, file attachments, embedded image support, and real-time campaign tracking via DynamoDB. Deploys as 6 independent CloudFormation stacks with full KMS encryption, WAF protection, and least privileged IAM policies and roles. Works in both commercial AWS and GovCloud regions.

**Note: This is a sample solution and is not intended for production deployment.**

## 📑 Table of Contents

- [✨ Features](#-features)
- [📂 Project Structure](#-project-structure)
- [🏗️ Architecture](#️-architecture)
- [📋 Prerequisites](#-prerequisites)
- [🚀 Deploy](#-deploy)
- [🔄 Updating the Web UI](#-updating-the-web-ui)
- [🖥️ Accessing the App](#️-accessing-the-app)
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
- Individual email sending with template support
- Real-time campaign tracking via DynamoDB
- React web UI with Cloudscape Design System
- Cognito authentication with domain-restricted sign-up
- CI/CD pipeline (CodePipeline + CodeBuild) triggered by S3 upload
- Full KMS encryption at rest, TLS in transit
- WAF protection with rate limiting on API Gateway
- Least-privilege IAM policies across all resources
- Commercial AWS and GovCloud region support
- 6 independent CloudFormation stacks for modular deployment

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
│   ├── deploy-email-system.sh   # Deployment script
│   ├── destroy-email-system.sh  # Teardown script
│   └── example-deploy.sh        # Example deployment configuration
├── WebApp/
│   ├── src/
│   │   ├── App.jsx              # Main app with Cognito auth
│   │   ├── AppLayout.jsx        # Cloudscape layout and navigation
│   │   ├── EmailContent.jsx     # Individual email composer
│   │   ├── ManageRecipients.jsx # Recipient list management
│   │   ├── ManageTemplates.jsx  # Template CRUD
│   │   ├── MassEmail.jsx        # Campaign launcher
│   │   ├── QuillEditor.jsx      # Rich text editor
│   │   └── SafeHtml.jsx         # Sanitized HTML renderer
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
└── README.md
```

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

### Quick Start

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

The script auto-detects GovCloud regions and adjusts accordingly.

## 🔄 Updating the Web UI

The CI/CD pipeline triggers automatically when a new `reactapplication.zip` is uploaded to the code bucket. After making changes to the `WebApp/` source:

```bash
# Package the app
cd WebApp
zip -r ../reactapplication.zip public src package.json package-lock.json index.html vite.config.js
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

### Template Creation
![Template Creation](template_creation.png)

### Email Campaign
![Email Campaign](campaign.png)

## 📡 API Endpoints

All endpoints require a Cognito JWT token via `Authorization: Bearer <token>`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/templates` | List email templates |
| POST | `/templates` | Create template |
| GET | `/templates/{name}` | Get template |
| DELETE | `/templates/{name}` | Delete template |
| GET | `/groups` | List recipient groups |
| GET | `/verified-emails` | List verified sender emails |
| POST | `/campaigns` | Launch email campaign |
| POST | `/send-email` | Send individual email |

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

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## 📄 License
This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.