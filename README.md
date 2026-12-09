# Serverless GraphQL on AWS with CI/CD

A serverless GraphQL backend on AWS (Lambda + private RDS PostgreSQL), a React frontend, and two GitHub Actions pipelines that build and deploy them automatically.

Built as part of a DevOps assessment. See [Project status](#project-status) for what is complete.

## Architecture

```mermaid
flowchart LR
    Dev[Developer] -->|git push to main| GH[GitHub Actions]

    subgraph CI/CD
        GH -->|frontend.yml: lint, build, sync| S3[(S3 bucket)]
        GH -->|backend.yml: OIDC login, sam build, sam deploy| CFN[CloudFormation stack]
    end

    User[User browser] --> S3
    User -->|GraphQL over HTTPS| LF[Lambda Function URL]

    subgraph VPC["VPC - private subnets, no NAT"]
        LF --> L[GraphQL Lambda - TypeScript]
        L -->|port 5432| RDS[(RDS PostgreSQL)]
        L -->|VPC endpoint| SM[Secrets Manager]
    end

    L -.logs and metrics.-> CW[CloudWatch]
    RDS -.metrics.-> CW
    CW -->|alarms| SNS[SNS email alerts]
```

## What is built

| Area | Details |
|---|---|
| Backend | TypeScript GraphQL API on AWS Lambda (Node.js 22). Query `hello`, query `users`, mutation `createUser`. |
| Database | RDS PostgreSQL 17 (`db.t4g.micro`) in private subnets, encrypted at rest, not publicly accessible. |
| Secrets | Database password is generated and managed by AWS Secrets Manager. Lambda can read only that one secret. |
| Networking | Dedicated VPC, two private subnets, no NAT gateway. A Secrets Manager VPC endpoint lets Lambda read secrets privately. |
| Security groups | RDS accepts traffic on port 5432 only from the Lambda security group. |
| Infrastructure as code | AWS SAM / CloudFormation (`infra/template.yaml`). |
| Monitoring | 7 CloudWatch alarms with SNS email alerts: Lambda errors, duration, throttles, invocations; RDS CPU, connections, free storage. |
| Frontend | React + Vite app, built and uploaded to S3 by a pipeline. |

## CI/CD pipelines

### Backend: `.github/workflows/backend.yml`

Triggers on a push to `main` that changes `lambda/**` or `infra/**`, or manually.

1. Check out the code and set up Node.js 22
2. `npm ci` to install dependencies
3. `tsc --noEmit` to type-check, so TypeScript errors stop the pipeline
4. Log in to AWS using **GitHub OIDC** and an IAM role (no long-lived AWS keys stored)
5. Verify the identity with `aws sts get-caller-identity`
6. `sam build` (esbuild bundles the TypeScript)
7. `sam deploy` to create or update the CloudFormation stack

CloudFormation rolls back automatically if a deployment fails (`disable_rollback = false`).

### Frontend: `.github/workflows/frontend.yml`

Triggers on a push to `main` that changes `frontend/**`, or manually.

1. Check out the code, set up Node.js, `npm ci`
2. Lint with `oxlint`
3. `npm run build` (Vite), with the API URL passed in as `VITE_API_URL`
4. Upload `dist/` to S3 with `aws s3 sync`

## Repository layout

```
.github/workflows/   CI/CD pipelines (backend.yml, frontend.yml)
infra/               SAM template and deploy config
lambda/graphql-function/   TypeScript GraphQL Lambda
frontend/            React + Vite app
```

## Configuration

The pipelines read these GitHub settings (Settings > Secrets and variables > Actions):

| Name | Type | Used by | Purpose |
|---|---|---|---|
| `AWS_ROLE_ARN` | Variable | Backend | IAM role GitHub assumes through OIDC |
| `AWS_REGION` | Variable | Backend | AWS region (`ap-south-1`) |
| `VITE_API_URL` | Variable | Frontend | GraphQL endpoint URL baked into the build |
| `S3_BUCKET` | Secret | Frontend | Target bucket for the site |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` | Secrets | Frontend | AWS login for the frontend pipeline |

## Deploy and test

1. Create an IAM OIDC provider for `token.actions.githubusercontent.com` and an IAM role trusted by this repository. Set `AWS_ROLE_ARN` and `AWS_REGION` in GitHub.
2. Run the **GraphQL Backend CI/CD** workflow (Actions tab > Run workflow), or push a change under `lambda/` or `infra/`.
3. Read the `GraphqlUrl` output from the `graphql-backend-dev` CloudFormation stack.
4. Test the API:

```bash
curl -X POST "<GraphqlUrl>" \
  -H "Content-Type: application/json" \
  -d '{"query":"{ hello }"}'

curl -X POST "<GraphqlUrl>" \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation { createUser(name:\"Asha\", email:\"asha@example.com\") { id name email } }"}'
```

5. Set `VITE_API_URL` to the same URL and run **Deploy Frontend**.

To remove everything and stop charges:

```bash
sam delete --stack-name graphql-backend-dev --region ap-south-1
```

## Project status

**Complete**
- Backend and frontend CI/CD with GitHub Actions
- Keyless AWS authentication (OIDC) for the backend pipeline
- Lambda GraphQL API connected to private RDS PostgreSQL
- Secrets Manager for database credentials
- VPC, private subnets and least-privilege security groups
- CloudWatch alarms with email alerts for Lambda and RDS

