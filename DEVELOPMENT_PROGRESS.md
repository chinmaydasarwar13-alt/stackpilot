# CloudLab — Development Progress

Last updated: 2026-12-29

## Status Legend
- `[x]` Implemented & verified
- `[ ]` Planned / not yet built

## Completed Phases

### Phase 1 — Core Platform
- [x] Zero-friction landing page showing all 54 AWS service entries across 9 categories (Compute, Storage, Networking, Databases, Security, Monitoring, Integration, DevOps, Analytics)
- [x] Honest implementation badges (`Interactive` vs `Overview`) — unimplemented services link to dedicated overview pages stating limitations clearly
- [x] Global search, category filters, difficulty filter, status filter, recently practised & popular services
- [x] AWS-inspired dark navy Console Shell with region selector, IAM principal switcher, persistent CloudShell drawer, and toast notifications
- [x] Shared Zustand simulation engine with `localStorage` persistence, ARNs, IDs, dependency validation, CloudWatch log emissions, and CloudTrail audit trail

### Phase 2 — Core AWS Service Simulators
- [x] **EC2 & EBS**: Launch wizard, AMIs, instance types, VPC/subnet/SG/keypair/IAM role binding, start/stop/reboot/terminate, EBS volumes (AZ-checked attach/detach), snapshots, custom AMIs, key pairs, system logs, simulated SSH Instance Connect terminal
- [x] **S3**: Create/delete buckets, upload objects, folders, versioning, encryption, static website hosting, Block Public Access, JSON bucket policy editor, lifecycle rules, live `GetObject` IAM/public access tester
- [x] **IAM**: Users, groups, roles, custom JSON policies, policy attach/detach, overprivileged detection, live Policy Simulator with trace (Explicit Deny > Allow > Implicit Deny), active principal / AssumeRole switching
- [x] **VPC & Networking**: VPCs, subnets, route tables, IGW attach/detach, NAT Gateways (public-subnet validated), Security Groups, stateless NACLs, multi-layer Reachability Analyzer
- [x] **Lambda**: Create/delete functions, Node.js live sandboxed execution + Python simulated preview, env vars, memory/timeout, triggers, test events, CloudWatch invocation logs
- [x] **RDS / Aurora**: Provision PostgreSQL/MySQL/MariaDB/Aurora, encryption, Multi-AZ, public access toggle, stop/start/delete, VPC+SG connectivity test
- [x] **SQS & SNS**: Standard/FIFO queues, send/poll/ack messages, epoch visibility timeout, DLQ redrive, SNS topics, subscriptions, live fan-out to SQS & Lambda
- [x] **CloudWatch & CloudTrail**: Live engine logs, metric alarms with SNS target, state toggling, searchable CloudTrail API audit table
- [x] **Secrets Manager**: Store/reveal/delete encrypted secrets with rotation flag

### Phase 3 — Interactive AWS CLI
- [x] Shell-like quote-aware tokenizer & modular command registry (`src/engine/cli/`)
- [x] Live execution against shared state for STS, EC2, VPC, S3, IAM, Lambda, RDS, SQS, SNS, Secrets Manager, CloudWatch
- [x] Real `AccessDenied`, `InvalidInstanceID.NotFound`, `IncorrectInstanceState`, `BucketNotEmpty`, and `NoSuchBucket` errors
- [x] Command history (`↑`/`↓`), `Tab` autocomplete, syntax-highlighted JSON output, copy button, quick-run pills, persistent bottom CloudShell drawer

### Phase 4 — Visual Cloud Architecture Builder
- [x] Interactive `@xyflow/react` canvas with 18 AWS node types, drag/connect/configure, minimap, controls
- [x] Starter 3-Tier Web Architecture template + Save/Reopen diagrams persisted in store
- [x] Intelligent architecture validation engine cross-referencing live engine state (public S3 warnings, open 0.0.0.0/0 SGs, direct Internet→RDS errors, private subnet NAT checks)
- [x] PNG and SVG export via `html-to-image`

### Phase 5 — DevOps Practice Labs
- [x] 9 hands-on labs across Beginner, Intermediate & Advanced
- [x] Real validation engine inspecting live simulated cloud resources
- [x] Hints, step-by-step instructions, solution explanations, completion tracking

### Phase 6 — DevSecOps Challenge Mode
- [x] All 8 security challenges (Exposed S3, Overprivileged IAM, Insecure SG, Exposed Credentials, Vulnerable Container Image / Trivy, Insecure Terraform / Checkov, Missing CloudWatch Monitoring / Falco, Broken CI/CD Pipeline / GitHub Actions + SonarQube + Trivy)
- [x] Interactive vulnerability seeding, inline remediation editors (Dockerfile/Terraform/GitHub Actions), live scanner findings, security scoring

### Phase 7 — Progressive Accounts & Dashboard
- [x] Anonymous practice by default with browser persistence
- [x] Subtle progressive signup/login modal (Email + simulated Google OAuth) migrating local progress & resources
- [x] User Progress Dashboard with KPIs, achievements, saved environment snapshots (save/restore/delete), saved diagrams, recent activity

## Verification Results (2026-12-29)
- **StackPilot AWS-Style Cloud Console Redesign**: Rebranded to **StackPilot**, rebuilt with authentic AWS Cloudscape light workspace (`#f2f3f3` canvas, `#ffffff` rectangular 2px tiles/tables, `#d5dbdb` hairline borders, `#0972d3` link blue, `#ec7211` restrained orange CTA) paired with a dark charcoal (`#232f3e`) 2-level global navigation bar, contextual category bar, favourites/bookmarks, sorting, live notifications dropdown, optional dark mode toggle, grouped AWS-style `ConsoleLayout` left sidebar + Info help panel, and upgraded EC2 Console with Dashboard, Instance Types, Security Groups, and Elastic IPs.
- `npm run typecheck` (`tsc --noEmit`): **PASS (0 errors)**
- `npm run test:run` (`vitest run`): **PASS — 4/4 test files, 21/21 tests passed** (includes favourite bookmarking, Grid/List toggle, and Command Palette)
- `npm run build` (`vite build`): **PASS — `dist/` built cleanly** (862.83 kB JS / 248.63 kB gzip)

## Known Limitations
- All simulations run locally in the browser (`localStorage`). Zero real AWS resources or billing occur.
- No remote PostgreSQL/Express/OAuth backend server is connected yet; auth is simulated locally for zero-config instant practice.
- Overview-only services (e.g., EKS, ECS, DynamoDB, Route 53, CloudFront, WAF, Athena, SageMaker) explicitly display an "Overview Only" banner rather than fake consoles.
- Python Lambda handlers produce simulated JSON previews rather than executing CPython in-browser.

## Next Development Priorities
- Optional Express + PostgreSQL + Prisma backend API for multi-device account sync & real OAuth
- Interactive Route 53, DynamoDB, and CloudFront simulators
- Playwright E2E test suite
