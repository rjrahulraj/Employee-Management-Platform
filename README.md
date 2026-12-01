# Enterprise Employee Management Platform

A production-oriented, three-tier Employee Management Platform built
with **React.js**, **Node.js/Express**, and **PostgreSQL**, deployed on
**AWS ECS Fargate** and managed through **Terraform** and **Jenkins
CI/CD**.

The project demonstrates an end-to-end DevOps workflow: application
development, containerization, multi-account AWS infrastructure,
automated infrastructure provisioning, secure application delivery,
monitoring, and operational recovery.

> **Project status:** Architecture and implementation plan defined.
> Update this README as components are implemented and verified.

------------------------------------------------------------------------

## Table of Contents

-   [Project Overview](#project-overview)
-   [Objectives](#objectives)
-   [Core Features](#core-features)
-   [Technology Stack](#technology-stack)
-   [System Architecture](#system-architecture)
-   [AWS Architecture](#aws-architecture)
-   [Environments and AWS Accounts](#environments-and-aws-accounts)
-   [Repository Structure](#repository-structure)
-   [Application Architecture](#application-architecture)
-   [Database Design](#database-design)
-   [Infrastructure as Code](#infrastructure-as-code)
-   [CI/CD Architecture](#cicd-architecture)
-   [Security](#security)
-   [Monitoring and Logging](#monitoring-and-logging)
-   [Local Development](#local-development)
-   [Deployment Overview](#deployment-overview)
-   [Cost Management](#cost-management)
-   [Team Workflow](#team-workflow)
-   [Implementation Roadmap](#implementation-roadmap)
-   [Documentation](#documentation)
-   [Contribution Guidelines](#contribution-guidelines)

------------------------------------------------------------------------

## Project Overview

The Enterprise Employee Management Platform is a web application for
managing employee and department information. It uses a three-tier
architecture:

1.  **Presentation layer:** React frontend.
2.  **Application layer:** Node.js and Express REST API.
3.  **Data layer:** PostgreSQL database hosted on Amazon RDS.

The frontend and backend are packaged as Docker images and deployed as
independent Amazon ECS services using AWS Fargate. An Application Load
Balancer (ALB) provides the application entry point and routes requests
to the appropriate service.

Terraform provisions and manages AWS infrastructure. Jenkins automates
infrastructure workflows and application CI/CD. DEV, STAGE, and PROD are
isolated using separate AWS accounts and VPCs.

## Objectives

-   Build a functional employee and department management application.
-   Apply a maintainable three-tier application architecture.
-   Containerize the frontend and backend with Docker.
-   Deploy containers to Amazon ECS on AWS Fargate.
-   Use Amazon RDS for PostgreSQL persistence.
-   Provision infrastructure through reusable Terraform modules.
-   Maintain separate DEV, STAGE, and PROD AWS accounts and VPCs.
-   Automate infrastructure and application delivery with Jenkins.
-   Integrate code quality, dependency, infrastructure, and image
    security checks.
-   Use least-privilege IAM, temporary cross-account access, and managed
    secrets.
-   Implement monitoring, alerting, rollback, backup, and recovery
    practices.
-   Keep non-production infrastructure cost-conscious.

## Core Features

### Application features

-   User login and logout.
-   Role-based access control.
-   Initial roles: `ADMIN` and `HR`.
-   Employee creation, viewing, updating, and deletion.
-   Employee directory with search, filtering, and pagination.
-   Department management.
-   Dashboard summaries, including employee and department counts.
-   Audit records for important operations.

### Platform and DevOps features

-   Docker-based local development.
-   Separate frontend and backend container images.
-   Amazon ECR image repositories.
-   ECS Fargate services behind an ALB.
-   Terraform modules and remote state in Amazon S3.
-   Jenkins infrastructure and application pipelines.
-   Image and infrastructure security scanning.
-   Environment promotion using the same immutable image digest.
-   CloudWatch logs, metrics, alarms, and SNS notifications.
-   Production deployment approval and rollback controls.

------------------------------------------------------------------------

## Technology Stack

  Area                            Technology
  ------------------------------- ---------------------------
  Frontend                        React.js
  Backend                         Node.js, Express.js
  API style                       REST
  Database                        PostgreSQL
  ORM and migrations              Prisma
  Containerization                Docker, Docker Compose
  Container registry              Amazon ECR
  Container platform              Amazon ECS
  Compute                         AWS Fargate
  Load balancing                  Application Load Balancer
  Database hosting                Amazon RDS for PostgreSQL
  Infrastructure as Code          Terraform
  CI/CD                           Jenkins
  Cloud platform                  AWS
  Identity and access             AWS IAM, AWS STS
  Secrets                         AWS Secrets Manager
  Encryption                      AWS KMS
  Monitoring and logs             Amazon CloudWatch
  Notifications                   Amazon SNS
  Audit                           AWS CloudTrail
  Code quality                    SonarQube
  Container/dependency scanning   Trivy
  Terraform security scanning     Checkov
  Terraform linting               TFLint
  Source control                  Git

------------------------------------------------------------------------

## System Architecture

``` mermaid
flowchart TB
    USERS[End Users] --> ALB[Application Load Balancer]

    subgraph AWS[AWS Environment]
        ALB -->|/| FE[React Frontend - ECS Fargate]
        ALB -->|/api/*| BE[Node.js API - ECS Fargate]
        FE --> BE
        BE --> DB[(Amazon RDS PostgreSQL)]

        ECR[Amazon ECR] --> FE
        ECR --> BE
        SM[AWS Secrets Manager] --> BE

        CW[Amazon CloudWatch] -. Logs and metrics .-> FE
        CW -. Logs and metrics .-> BE
        CW -. Database metrics .-> DB
    end
```

### Request flow

1.  A user accesses the application through the ALB endpoint.
2.  The ALB terminates HTTPS when TLS is configured and applies
    path-based routing.
3.  Requests for `/` are forwarded to the frontend target group.
4.  Requests for `/api/*` are forwarded to the backend target group.
5.  The backend authenticates and authorizes the request.
6.  The backend accesses PostgreSQL through private network
    connectivity.
7.  Application and infrastructure telemetry is sent to CloudWatch.

### Routing

  Request path              Destination
  ------------------------- ----------------------
  `/` and frontend routes   Frontend ECS service
  `/api/*`                  Backend ECS service

The exact listener, target-group, health-check, and container-port
configuration will be documented in the deployment design.

------------------------------------------------------------------------

## AWS Architecture

Each environment has its own AWS account and VPC.

### Network layout

Each VPC is designed with three subnet tiers across two Availability
Zones:

-   **Public subnets:** Application Load Balancer.
-   **Private application subnets:** Frontend and backend ECS tasks.
-   **Private database subnets:** RDS PostgreSQL DB subnet group.

Illustrative DEV network:

  Subnet     CIDR              Purpose
  ---------- ----------------- -----------
  Public-A   `10.10.1.0/24`    ALB
  Public-B   `10.10.2.0/24`    ALB
  App-A      `10.10.11.0/24`   ECS tasks
  App-B      `10.10.12.0/24`   ECS tasks
  DB-A       `10.10.21.0/24`   RDS
  DB-B       `10.10.22.0/24`   RDS

The DEV VPC CIDR is `10.10.0.0/16`. STAGE and PROD must use separate,
non-overlapping CIDR ranges. These are example values and should be
confirmed before deployment.

### Main AWS services

  -----------------------------------------------------------------------
  Service                             Responsibility
  ----------------------------------- -----------------------------------
  Amazon VPC                          Network isolation

  Application Load Balancer           HTTP/HTTPS entry point and routing

  Amazon ECS                          Container orchestration

  AWS Fargate                         Managed container compute

  Amazon ECR                          Container image storage

  Amazon RDS PostgreSQL               Relational database

  AWS IAM and STS                     Access control and role assumption

  AWS Secrets Manager                 Application secrets

  AWS KMS                             Encryption keys

  Amazon S3                           Terraform remote state and
                                      supporting artifacts

  Amazon CloudWatch                   Logs, metrics, dashboards, alarms

  Amazon SNS                          Notifications

  AWS CloudTrail                      AWS API audit trail

  Internet Gateway                    Internet connectivity for public
                                      subnets

  NAT Gateway / VPC endpoints         Controlled outbound access, as
                                      required
  -----------------------------------------------------------------------

### Network security boundaries

-   ALB accepts application traffic from approved client sources.
-   Frontend and backend tasks run in private application subnets.
-   ECS task security groups accept traffic only from authorized
    sources, such as the ALB security group.
-   RDS accepts PostgreSQL traffic on TCP `5432` only from the backend
    ECS security group.
-   RDS is not publicly accessible.
-   Administrative access is restricted and must use approved secure
    access paths.

NAT Gateway and VPC endpoint choices must balance availability,
functionality, and cost. A single NAT Gateway can create an Availability
Zone dependency; per-AZ NAT improves resilience but costs more.

------------------------------------------------------------------------

## Environments and AWS Accounts

  -----------------------------------------------------------------------
  Environment       Account           Purpose           Deployment policy
  ----------------- ----------------- ----------------- -----------------
  DEV               Dedicated DEV     Development and   Automated
                    account           integration       deployment
                                      testing           

  STAGE             Dedicated STAGE   Pre-production    Controlled
                    account           validation        promotion

  PROD              Dedicated PROD    Live workload     Authorized manual
                    account                             approval
  -----------------------------------------------------------------------

Each environment has an independent VPC and environment-specific
resources, configuration, secrets, and Terraform state.

### Cross-account access

Jenkins accesses target accounts using AWS STS `AssumeRole` and
environment-specific IAM roles. Long-lived personal AWS credentials must
not be embedded in Jenkinsfiles or source code.

Example role names:

-   `DevTerraformRole`
-   `StageTerraformRole`
-   `ProdTerraformRole`
-   `DevDeployRole`
-   `StageDeployRole`
-   `ProdDeployRole`

Before infrastructure changes or deployments, pipelines must verify the
active AWS identity and expected account:

``` bash
aws sts get-caller-identity
```

AWS account IDs, role ARNs, and regions are supplied through controlled
environment configuration. They must not be hardcoded into reusable
Terraform modules.

> Changing an account ID does not migrate infrastructure or Terraform
> state. Account replacement requires an explicit migration plan, IAM
> trust setup, state handling, resource migration or recreation,
> validation, and approval.

------------------------------------------------------------------------

## Repository Structure

The intended monorepo structure is:

``` text
employee-management-platform/
│
├── application/
│   ├── frontend/
│   │   ├── src/
│   │   ├── public/
│   │   ├── Dockerfile
│   │   └── package.json
│   │
│   ├── backend/
│   │   ├── src/
│   │   ├── prisma/
│   │   ├── tests/
│   │   ├── Dockerfile
│   │   └── package.json
│   │
│   └── docker-compose.yml
│
├── database/
│   ├── migrations/
│   └── seed/
│
├── terraform/
│   ├── bootstrap/
│   │   ├── state/
│   │   └── iam/
│   ├── modules/
│   │   ├── networking/
│   │   ├── security/
│   │   ├── iam/
│   │   ├── alb/
│   │   ├── ecr/
│   │   ├── ecs/
│   │   ├── rds-postgresql/
│   │   ├── secrets-manager/
│   │   └── monitoring/
│   └── environments/
│       ├── dev/
│       ├── stage/
│       └── prod/
│
├── jenkins/
│   ├── Jenkinsfile.infrastructure
│   ├── Jenkinsfile.application
│   └── scripts/
│
├── security/
│   ├── trivy/
│   ├── checkov/
│   └── sonarqube/
│
├── monitoring/
│   ├── cloudwatch/
│   └── dashboards/
│
├── docs/
│   ├── architecture/
│   ├── requirements/
│   ├── deployment/
│   ├── security/
│   ├── troubleshooting/
│   └── disaster-recovery/
│
├── .gitignore
└── README.md
```

The structure may evolve as implementation decisions are finalized. Keep
environment-specific values out of reusable modules.

------------------------------------------------------------------------

## Application Architecture

### Frontend

The React frontend provides the employee management user interface. It
calls backend REST APIs and displays data returned by the backend.

### Backend

The Node.js/Express backend contains API routes, authentication and
authorization middleware, validation, business services, and database
access.

A suggested backend organization:

``` text
src/
├── config/
├── controllers/
├── middleware/
├── routes/
├── services/
├── repositories/
├── validators/
├── utils/
└── app.js
```

### API design

Initial API groups:

  API group        Example operations
  ---------------- ----------------------------------------
  Authentication   Login, logout, current user
  Employees        Create, list, retrieve, update, delete
  Departments      Create, list, retrieve, update, delete
  Dashboard        Employee and department summaries

The detailed endpoint paths, request/response schemas, validation rules,
and error contract will be maintained in the API/LLD documentation.

------------------------------------------------------------------------

## Database Design

The initial PostgreSQL schema contains the following entities:

  Table           Purpose
  --------------- -----------------------------------------------
  `users`         Application users, password hashes, and roles
  `employees`     Employee profile and employment information
  `departments`   Department details
  `audit_logs`    Important user and system actions

Key relationships:

-   A department can contain multiple employees.
-   A user can create multiple audit log records.
-   Employee department references use a foreign key.
-   Unique constraints protect employee codes and relevant email fields.

Prisma manages schema definitions and database migrations.

Production migrations must be reviewed and designed to minimize
downtime. Avoid destructive schema changes that break currently running
application versions.

Do not use real employee data in local development or non-production
environments. Use synthetic or appropriately sanitized data.

------------------------------------------------------------------------

## Infrastructure as Code

Terraform manages AWS infrastructure using reusable modules.

### Terraform modules

  Module              Responsibility
  ------------------- -----------------------------------------
  `networking`        VPC, subnets, route tables, gateways
  `security`          Security groups and network controls
  `iam`               Roles and policies
  `alb`               Load balancer, listeners, target groups
  `ecr`               Container repositories
  `ecs`               Cluster, task definitions, services
  `rds-postgresql`    PostgreSQL database resources
  `secrets-manager`   Secret resources and access policies
  `monitoring`        CloudWatch log groups and alarms

### Remote state

Terraform state is stored in an encrypted, versioned, access-restricted
S3 bucket. State locking uses S3 native lockfiles.

Example backend configuration:

``` hcl
terraform {
  backend "s3" {
    bucket       = "REPLACE_WITH_STATE_BUCKET"
    key          = "dev/terraform.tfstate"
    region       = "REPLACE_WITH_AWS_REGION"
    encrypt      = true
    use_lockfile = true
  }
}
```

Use separate state keys for DEV, STAGE, and PROD. Bootstrap the backend
before using it. Restrict state access because state can contain
sensitive values.

### Terraform quality controls

Run the following checks as part of the infrastructure workflow:

``` bash
terraform fmt -check -recursive
terraform init
terraform validate
tflint
checkov -d .
terraform plan
```

The pipeline must review and apply the exact saved plan. Never commit
state files, plan files containing sensitive information, or
credentials.

------------------------------------------------------------------------

## CI/CD Architecture

Two independent Jenkins pipelines are maintained.

### 1. Infrastructure pipeline

Typical stages:

1.  Checkout.
2.  Terraform formatting.
3.  Terraform initialization.
4.  Terraform validation.
5.  TFLint.
6.  Checkov.
7.  AWS identity and account verification.
8.  Terraform plan.
9.  Plan review.
10. Approval when required.
11. Terraform apply.
12. Infrastructure verification.
13. Notifications.

Production infrastructure changes require authorized approval.

### 2. Application pipeline

Typical stages:

1.  Checkout.
2.  Install dependencies.
3.  Unit tests.
4.  Integration tests.
5.  SonarQube analysis.
6.  Dependency vulnerability scanning.
7.  Docker image build.
8.  Trivy image scan.
9.  Push images to ECR.
10. Deploy to DEV.
11. DEV integration tests.
12. Promote to STAGE.
13. STAGE acceptance tests.
14. Production approval.
15. Deploy to PROD.
16. Health verification and rollback if required.
17. Notifications.

### Immutable image promotion

Build each application image once. Tag it with the source commit SHA for
traceability and deploy it using its immutable digest.

Promote the same digest through DEV, STAGE, and PROD rather than
rebuilding a different image for each environment.

### Deployment strategy

The initial deployment strategy is ECS rolling deployment with
deployment circuit breaker and rollback controls. ECS blue/green
deployment using AWS CodeDeploy is a planned enhancement.

------------------------------------------------------------------------

## Security

Security is applied across source code, CI/CD, AWS infrastructure,
containers, and application runtime.

### Identity and access

-   Apply least-privilege IAM policies.
-   Use STS temporary credentials for cross-account access.
-   Separate infrastructure, deployment, task execution, and application
    task roles.
-   Restrict production access and approvals.
-   Require MFA for human administrative access.
-   Do not use root access keys for routine operations.

### Secrets

Use AWS Secrets Manager for database credentials, JWT signing secrets,
and other sensitive configuration.

Never:

-   Commit secrets to Git.
-   Put credentials in Docker images.
-   Hardcode AWS access keys in Jenkinsfiles.
-   Print secrets in pipeline logs.
-   Store plaintext production credentials in Terraform variables or
    state.

### Encryption

-   Use HTTPS/TLS for application traffic.
-   Encrypt RDS storage using KMS.
-   Enable S3 server-side encryption for Terraform state.
-   Use encryption at rest for ECR and appropriate log storage.
-   Restrict access to encryption keys and secrets.

### Security tooling

  Tool        Purpose
  ----------- ---------------------------------------------
  SonarQube   Code quality and static analysis
  Trivy       Image and dependency vulnerability scanning
  Checkov     Terraform/IaC security scanning
  TFLint      Terraform linting

Configure release gates so critical findings block delivery according to
the agreed security policy.

------------------------------------------------------------------------

## Monitoring and Logging

Amazon CloudWatch provides centralized monitoring for AWS resources and
application workloads.

### Log groups

Example naming:

``` text
/employee-platform/dev/frontend
/employee-platform/dev/backend
/employee-platform/stage/frontend
/employee-platform/stage/backend
/employee-platform/prod/frontend
/employee-platform/prod/backend
```

### Important metrics

  Component     Metrics
  ------------- -----------------------------------------------------
  ECS           CPU, memory, running task count, deployment status
  ALB           Request count, target health, HTTP 4xx/5xx, latency
  RDS           CPU, free storage, database connections
  Application   API errors, request latency, health endpoint
  Jenkins       Build status, duration, pipeline failures

CloudWatch alarms can publish notifications through SNS. CloudTrail
records AWS API activity for auditing.

Set environment-specific log retention and ensure application logs do
not contain passwords, tokens, secrets, or unnecessary employee personal
information.

------------------------------------------------------------------------

## Local Development

### Prerequisites

Install the following tools:

-   Git
-   Node.js (use the version specified by the application)
-   npm
-   Docker Engine or Docker Desktop
-   Docker Compose
-   PostgreSQL client (optional)
-   Terraform (for infrastructure work)
-   AWS CLI (for AWS deployment work)

### Clone the repository

``` bash
git clone <YOUR_GIT_REPOSITORY_URL>
cd employee-management-platform
```

### Configure application environment

Create local environment files from the committed examples:

``` bash
cp application/backend/.env.example application/backend/.env
cp application/frontend/.env.example application/frontend/.env
```

On Windows PowerShell, use `Copy-Item` instead of `cp` if required.

Populate local development values only. Never use production secrets
locally or commit `.env` files.

### Start the application

Once the Docker Compose configuration has been implemented:

``` bash
docker compose -f application/docker-compose.yml up --build
```

To stop local containers:

``` bash
docker compose -f application/docker-compose.yml down
```

To remove local Compose volumes as well (this deletes local database
data):

``` bash
docker compose -f application/docker-compose.yml down -v
```

The exact frontend/backend ports, health endpoints, database
initialization, and migration commands will be documented after the
Compose implementation is finalized.

------------------------------------------------------------------------

## Deployment Overview

The intended high-level deployment sequence is:

1.  Prepare and verify AWS accounts and IAM cross-account roles.
2.  Bootstrap the Terraform remote-state backend.
3.  Provision environment networking and security foundations.
4.  Provision ECR, ALB, ECS, RDS, secrets, and monitoring resources.
5.  Build and test application containers.
6.  Scan and push approved images to ECR.
7.  Deploy the image to DEV and run integration tests.
8.  Promote the same image digest to STAGE and validate.
9.  Obtain production approval.
10. Deploy to PROD and verify service health.
11. Monitor the application and validate rollback procedures.

Do not run production deployment or destructive infrastructure
operations without the required review and approval.

------------------------------------------------------------------------

## Cost Management

The project is designed to minimize unnecessary AWS spend, especially in
DEV and STAGE.

Cost controls include:

-   Use small Fargate task sizes initially and tune from observed usage.
-   Keep non-production desired task counts low.
-   Shut down or destroy temporary environments when no longer needed.
-   Evaluate NAT Gateway charges against VPC endpoint alternatives.
-   Monitor ALB, NAT, RDS, Fargate, public IPv4, and CloudWatch costs.
-   Configure log retention.
-   Set AWS Budgets and billing alerts.
-   Use production availability features where required by the service
    objectives.

RDS stop/start has service-specific limits and does not eliminate every
associated cost. For temporary environments, snapshot-and-recreate or
controlled destruction may be more appropriate. Never delete production
data or persistent resources as part of routine cleanup.

Recommended resource tags:

``` text
Project     = EmployeeManagementPlatform
Environment = dev | stage | prod
ManagedBy   = Terraform
Owner       = TeamName
CostCenter  = DevOpsProject
```

------------------------------------------------------------------------

## Team Workflow

### Branching strategy

-   `main`: stable, reviewed code.
-   `feature/<name>`: feature development.
-   `fix/<name>`: bug fixes.
-   `release/<version>`: release preparation when needed.

### Pull request expectations

-   Keep changes focused.
-   Include a meaningful description and testing evidence.
-   Require review before merging protected branches.
-   Run relevant tests and security checks.
-   Never commit credentials, `.env` files, Terraform state, or
    generated secrets.

### Suggested workstreams

  -----------------------------------------------------------------------
  Workstream                          Responsibility
  ----------------------------------- -----------------------------------
  Frontend                            React UI and frontend tests

  Backend                             REST APIs, authentication, business
                                      logic

  Database                            PostgreSQL schema and Prisma
                                      migrations

  Cloud/IaC                           AWS accounts, networking, Terraform
                                      modules

  CI/CD                               Jenkins pipelines and deployment
                                      automation

  Security/Operations                 Scanning, monitoring,
                                      documentation, recovery tests
  -----------------------------------------------------------------------

Team members may own more than one workstream depending on team size.

------------------------------------------------------------------------

## Implementation Roadmap

  -----------------------------------------------------------------------
  Phase                               Scope
  ----------------------------------- -----------------------------------
  0                                   Requirements, architecture,
                                      repository, AWS account and access
                                      planning

  1                                   React frontend, Node.js backend,
                                      PostgreSQL schema, application
                                      tests

  2                                   Dockerfiles, Docker Compose, image
                                      optimization

  3                                   AWS account setup, VPC, subnets,
                                      routing, IAM, security groups

  4                                   Terraform modules, remote state,
                                      environment configuration

  5                                   ECR, ECS Fargate, ALB, RDS, Secrets
                                      Manager

  6                                   Jenkins Terraform pipeline

  7                                   Application CI/CD pipeline and
                                      environment promotion

  8                                   Monitoring, alerting, security
                                      controls, budgets

  9                                   Autoscaling, blue/green deployment,
                                      recovery testing, optimization
  -----------------------------------------------------------------------

A phase is complete only when its implementation, testing,
documentation, and required review are complete.

------------------------------------------------------------------------

## Documentation

Project design and operational documents are maintained under `docs/`.

  -----------------------------------------------------------------------
  Document                            Description
  ----------------------------------- -----------------------------------
  Product Requirements Document (PRD) Business requirements, scope,
                                      features, and acceptance criteria

  High-Level Design (HLD)             System architecture and major
                                      technical decisions

  Low-Level Design (LLD)              Detailed component, API, Terraform,
                                      and deployment design

  Network Design                      VPCs, subnets, routing, and
                                      security groups

  CI/CD Design                        Jenkins pipelines and promotion
                                      workflow

  Security Design                     IAM, secrets, encryption, and
                                      security controls

  Deployment Guide                    Environment deployment and release
                                      instructions

  Troubleshooting Guide               Common failures and diagnostic
                                      steps

  Disaster Recovery Plan              Backup, restoration, and recovery
                                      procedures
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## Contribution Guidelines

1.  Discuss significant architecture changes before implementation.
2.  Follow the agreed repository and module structure.
3.  Use reusable Terraform modules and environment-specific
    configuration.
4.  Keep secrets and sensitive data out of source control.
5.  Add or update tests for application changes.
6.  Run relevant formatting, validation, and security checks.
7.  Update documentation when behavior or architecture changes.
8.  Use pull requests and review before merging.
9.  Obtain the required approval for production changes.

------------------------------------------------------------------------

## Important Notes

-   This README describes the intended architecture and workflow; it
    does not claim that every component has already been implemented.
-   Replace placeholder repository URLs, account configuration, regions,
    image names, and deployment values with approved project values.
-   Confirm the AWS region, account ownership, domain/TLS requirements,
    cost budget, and production availability objectives before
    provisioning.
-   Never commit AWS credentials, application secrets, Terraform state,
    database dumps containing personal information, or production data.

------------------------------------------------------------------------

## License

Add the project's approved license here before public distribution.
