# CloudLab — AWS Cloud Simulation & DevOps Practice Platform

A zero-friction, browser-based AWS cloud simulator for practising AWS services, AWS CLI, cloud architecture design, DevOps labs, and DevSecOps troubleshooting — with **no AWS account, no backend setup, and zero cost**.

> **Simulated Environment:** CloudLab runs entirely in your browser using `localStorage` persistence. It never creates real AWS resources or incurs charges.

## Quick Start

```bash
npm install
npm run dev
```

Run checks and tests:

```bash
npm run typecheck
npm run test:run
npm run build
```

## Key Features
- **Zero-Friction Service Catalog**: All 9 AWS categories immediately accessible on load with honest `Interactive` vs `Overview` badges.
- **Shared Cloud Simulation Engine**: Central Zustand store with ARNs, IDs, IAM policy evaluator (`Explicit Deny > Allow > Implicit Deny`), VPC network reachability engine (`IGW`, `NAT`, `Route Tables`, `NACL`, `SG`), dependency checks, CloudWatch logs, and CloudTrail audit log.
- **Interactive AWS Consoles**: EC2/EBS, S3, IAM, VPC, Lambda (live sandboxed JS execution), RDS/Aurora, SQS/SNS (live fan-out), CloudWatch/CloudTrail, and Secrets Manager.
- **Interactive AWS CLI**: Live command parser, history, tab autocomplete, JSON highlighting, and error responses against real simulated state.
- **Visual Architecture Builder**: React Flow drag/connect canvas with live security validation and PNG/SVG export.
- **DevOps Labs & DevSecOps Mode**: 9 hands-on labs + 8 DevSecOps vulnerability remediation challenges (Trivy, Checkov, SonarQube, OWASP ZAP, Falco, GitHub Actions simulations).
- **Progressive Accounts & Snapshots**: Anonymous progress saved locally, optional signup migration, environment snapshot save/restore, and progress dashboard.

See [DEVELOPMENT_PROGRESS.md](./DEVELOPMENT_PROGRESS.md) for detailed implementation status and limitations.
