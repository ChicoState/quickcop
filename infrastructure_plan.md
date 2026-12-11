# Infrastructure Plan

> **Alert backend decision:** Use the existing NestJS API and worker architecture with Supabase-managed PostgreSQL and authentication, consistent with the foundation branch.

> This is the infrastructure source of truth. The repository now contains initial mobile and API implementation slices in addition to the infrastructure harness; the phase plan below distinguishes existing work from required completion work.

## Current baseline and plan corrections

The repository is no longer infrastructure-only: `apps/mobile` has its own Expo package, lockfile, Jest configuration, and typecheck script; `apps/api` has its own NestJS package, lockfile, account module, Supabase service, JWT guard, migrations, and API tests. The root package remains an infrastructure and shared-quality harness. Root commands do not install, test, or typecheck either application package.

The planned completion sequence is therefore:

### Phase 0: Restore both package environments

1. Verify each package's lockfile independently. The required clean-install and verification scope is:

   ```bash
   npm ci
   npm test -- --runInBand
   npm run typecheck

   cd apps/mobile
   npm ci
   npm test -- --runInBand
   npm run typecheck
   ```

   The acceptance criterion is: **each package's clean `npm ci` succeeds**. Root `npm ci` does not restore mobile or API dependencies.

2. Resolve the local database strategy before relying on smoke checks. The selected strategy is to retain the existing Compose PostgreSQL smoke test for the root infrastructure gate and use the Supabase CLI/local stack for application development, migrations, and Supabase-backed mobile/API flows. Document the boundary explicitly: `npm run test:smoke` proves only Compose PostgreSQL readiness, while Supabase-backed checks must start and validate the local Supabase services. If this choice changes, update this plan and migrate the script and documentation together.

### Phase 1: Establish infrastructure and authentication

3. Establish the NestJS API boundary, Supabase project configuration, JWT validation, server-only credentials, migration workflow, and local test environment. This task includes creating/maintaining `apps/api`, linking local and hosted Supabase environments, loading server credentials only on the API, configuring the mobile API base URL, and documenting local versus hosted behavior. Bootstrap, migration, and request-boundary code must define `try/catch/finally` cleanup/error behavior and tests for failed configuration, failed migrations, and abandoned requests.

4. Add safe mobile configuration. The parser must require a public Supabase URL and publishable/anonymous key, reject missing or blank values with a clear diagnostic, reject known secret variable names, reject service-role keys by inspecting JWT role/claims where applicable, and ensure no server credentials are present in `EXPO_PUBLIC_*` variables or the mobile bundle. Configuration initialization and auth/session consumers must use `try/catch/finally` so rejected setup cannot leave loading or cleanup state unresolved.

5. Replace username lookup and enumeration-prone RPCs. No client-callable RPC may answer username lookup or availability questions. Enforce uniqueness server-side, return generic conflict responses, and handle signup/account creation through the approved API or a carefully designed Supabase flow. Login and signup tests must not reveal whether a username exists.

6. Implement complete protected-route and session handling. Protect `/home`, `/account`, and `/notifications` using route-group or equivalent segment-based logic. Add a route matrix covering unauthenticated and authenticated access to every protected route, authenticated navigation to login/signup, rejected session restoration, and logout while a protected screen is mounted.

### Phase 2: Account contract and persistence

7. Use the current three-endpoint account contract across the API, mobile client, and tests: `GET /account`, `PATCH /account/profile`, and `PATCH /account/notification-preferences`. Profile and notification-preference reads/writes go through NestJS; email updates go directly through Supabase Auth, so profile and email changes are not atomic. The public mobile key must never access private Supabase tables directly. Account load/save implementations must define `try/catch/finally` behavior for success, validation failure, timeout/cancellation, and cleanup, with tests proving no stale loading/submitting state remains.

8. Add Supabase migrations, RLS, validation, and ownership tests. The API may use server credentials, but defense in depth requires per-user RLS policies. Define whether each operation relies on API authorization, RLS, or both; this plan requires both for private account data. Include account deletion/export and pending-email cancellation behavior.

9. Connect the account screen to the typed API contract. Preserve pending-email semantics, validation, generic conflicts, push availability, and safe error states.

### Phase 3: Notifications and logout

10. Replace notification fixtures with bounded server data. Add pagination or another explicit bounded-result requirement before notification history is implemented.

11. Harden request cancellation, logout, and error handling. Login, session restoration, account loading, account save, notifications, and logout require timeout/cancellation tests. Use `try/catch/finally` in the relevant flows and never log Supabase error objects or raw backend errors.

### Phase 4: Verification

12. Add security tests for authentication, ownership, username enumeration, secrets/configuration, RLS, PII handling, generic conflicts, deletion/export, and email-change cancellation.

13. Add a local Supabase-backed Maestro flow. Confirmation must use either the local Supabase mail-testing service or a test-only provider fixture that cannot run in production; tests must prove the same confirmation behavior users receive and may not “simulate confirmation” ambiguously.

14. Run root, mobile, API, audit, smoke, and static-analysis gates. At minimum, run the root and mobile commands in Phase 0, `cd apps/api && npm ci && npm test -- --runInBand && npm run typecheck` for the API package, plus root `npm run verify`, `npm run audit`, and `npm run test:smoke`. The root Compose smoke test and Supabase-local application checks must be reported separately so a passing Compose check cannot be mistaken for validation of the planned Supabase environment.

## 1. Project and User Experience

- **Application:** Android mobile stock-tracking and partner-retailer checkout application.
- **Primary users:** Individual U.S. shoppers.
- **Primary user task:** Track partner-retailer products, receive a prompt restock alert, and complete an approved fast checkout using a device wallet or payment-provider flow.
- **Selected platform:** Android cross-platform mobile app (React Native/Expo); Android Play Store initial release.
- **User-experience rationale:** An installed app supports prompt push notifications while the hosted service monitors stock continuously.
- **Required operating systems, browsers, or devices:** Android devices supported by the selected Expo/React Native and Google Play policies.
- **Offline or native-device requirements:** Network is required for monitoring and checkout; Android push notifications and device authentication are required.

## 2. Connectivity and Application Shape

- **Connectivity model:** Single-user web-enabled.
- **Accounts and authentication:** One shopper account per user; use a managed identity provider with passkeys where supported, short-lived sessions, and MFA-capable recovery.
- **Backend required:** Yes. It runs approved partner stock-monitoring integrations, sends notifications, and enforces authorization.
- **Cross-device persistence:** Hosted, per-account data.
- **Interaction between accounts:** None.
- **Primary application components:** Expo Android client, NestJS API and worker process, Supabase-managed PostgreSQL, Expo Push Service with Firebase Cloud Messaging for Android delivery, payment/wallet integration, and approved partner-retailer APIs.
- **Checkout boundary:** Only participating retailers with approved checkout APIs are supported. The app must never automate arbitrary retailer sites or retain raw payment credentials.

## 3. Selected Technology Stack

| Area                    | Selected technology                                      | Purpose                                            | Version policy                              |
| ----------------------- | -------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------- |
| Primary language        | TypeScript                                               | Shared mobile and server language                  | Supported stable releases                   |
| Mobile framework        | React Native with Expo                                   | Android application and device notifications       | Supported stable Expo SDK                   |
| Runtime or SDK          | Node.js LTS; Android SDK                                 | Server runtime; Android build tooling              | Current supported LTS / Play-compatible SDK |
| Package manager         | npm                                                      | Dependency and lockfile management                 | Bundled with selected Node LTS              |
| Backend framework       | NestJS                                                   | Authenticated API, partner integrations, workers   | Supported stable major                      |
| Build or packaging tool | Expo Application Services (EAS) / Android Gradle tooling | Signed Android release artifacts                   | Supported stable tooling                    |
| API layer               | HTTPS JSON API                                           | Client, partner, and checkout-provider integration | Versioned contract                          |

## 4. Storage and Persistence

- **Storage model:** Hosted relational storage.
- **Primary data store:** Supabase-managed PostgreSQL for accounts, tracked product URLs/identifiers, availability history, notification preferences, and encrypted delivery addresses.
- **User files or object storage:** Not planned initially; do not persist payment or identity-document files.
- **Local-development storage:** Supabase local development stack managed through the Supabase CLI and Docker, with disposable developer data; Testcontainers may still provide isolated PostgreSQL databases for integration tests.
- **Production hosting model:** A dedicated Supabase project provides the application PostgreSQL database, managed backups, connection pooling, and private service credentials. Cloud Run API and worker services connect using least-privilege Supabase database credentials over TLS.
- **Schema and migration approach:** Versioned, reviewed Supabase/PostgreSQL migrations executed once by a controlled release job through the Supabase CLI or migration tooling.
- **Backup, export, or recovery approach:** Supabase backups and project recovery capabilities, supplemented by tested exports/restores, plus per-user account/address export and deletion capability and retention periods approved by counsel.
- **Secrets and connection-string approach:** Store the Supabase project URL, publishable client key, server-only service-role key, and database connection credentials in the platform secret manager/GitHub protected environments; no credentials in source, images, logs, or mobile clients.
- **Payment and address handling:** Do not collect, store, log, or transmit PAN, CVV, or wallet credentials. Use partner-approved Apple Pay/Google Pay, Stripe Link, or equivalent provider flows; retain only provider tokens and minimal transaction references when permitted. Encrypt saved delivery addresses at rest and in transit, authorize per user, audit privileged access, and delete on account deletion.
- **Reason this storage fits the access pattern:** Supabase provides managed PostgreSQL for secure per-account data, transactional alert state, and fast partner checkout preparation without operating a separate managed database.

## 5. Testing Tools

| Test layer       | Tool or library                                                                        | Planned scope                                                                      | Planned execution point                         |
| ---------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| Unit             | Jest and React Native Testing Library                                                  | Mobile UI, validation, notification presentation                                   | Local and pull requests                         |
| Integration      | Jest/NestJS test utilities, Testcontainers PostgreSQL, and Supabase test configuration | Auth, authorization, encrypted address access, partner adapters, stock transitions | Local and pull requests                         |
| End-to-end or UI | Maestro                                                                                | Android onboarding, alert receipt, and approved checkout handoff                   | Pull requests when practical; release candidate |

## 6. Test Analysis

| Capability                            | Tool                                      | Planned policy                                                                                                |
| ------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Coverage                              | Jest V8/Istanbul coverage                 | Collect client and server reports on pull requests                                                            |
| Coverage threshold or regression rule | Repository-defined modest threshold       | Block reductions below the approved baseline; ratchet upward deliberately                                     |
| Mutation testing                      | StrykerJS                                 | Scheduled, critical server modules only: stock state, authorization, address protection, checkout preparation |
| Flaky-test or duration analysis       | CI timing and retry reporting             | Investigate repeated failures; do not hide them with unlimited retries                                        |
| Reporting                             | GitHub Actions artifacts and PR summaries | Retain coverage and failed mobile-test artifacts                                                              |

## 7. Static Analysis and Security

| Check                                    | Tool                                              | Planned enforcement                                                                    |
| ---------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Formatting                               | Prettier                                          | Verify on pull requests                                                                |
| Linting                                  | ESLint                                            | Block pull requests                                                                    |
| Type checking or compiler warnings       | TypeScript compiler                               | Block pull requests with strict settings                                               |
| Anti-pattern or maintainability analysis | ESLint rules and Semgrep                          | Block high-confidence findings; tune reviewed false positives                          |
| Dependency vulnerability scanning        | Dependabot and npm audit/compatible advisory scan | Dependabot updates; block actionable high/critical findings                            |
| Secret scanning                          | GitHub secret scanning and Gitleaks               | Block detected secrets; rotate exposed credentials immediately                         |
| Static security analysis                 | CodeQL and Semgrep                                | CodeQL scheduled and on relevant PRs; Semgrep on PRs                                   |
| Container scanning                       | Trivy                                             | Scan the production API/worker image and any released supporting images before release |

## 8. Development Technologies Requiring Manual Installation

These are developer-workstation prerequisites that will not be supplied by the planned Docker environment.

| Technology                                            | Why it is needed                                             | Required on which machines                   | Version policy                    | Planned installation or verification method | Why Docker does not provide it                       |
| ----------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------- | --------------------------------- | ------------------------------------------- | ---------------------------------------------------- |
| Git                                                   | Source control                                               | All developer machines                       | Supported stable                  | Future documented setup check               | Developer host tool                                  |
| Node.js LTS and npm                                   | Expo tooling and local client development                    | All developer machines                       | Supported LTS                     | Future version check                        | Mobile tooling runs on host                          |
| Android Studio and Android SDK                        | Emulator, debugging, and Android builds                      | Android app developers                       | Play-compatible supported version | Future documented setup check               | Requires host emulator/device integration            |
| Java JDK required by Gradle                           | Android builds                                               | Android app developers and Android CI runner | Expo/Gradle-compatible LTS        | Future documented setup check               | Native Android toolchain dependency                  |
| Supabase CLI                                          | Start the local Supabase stack and apply reviewed migrations | Backend developers and release CI            | Supported stable                  | Future documented setup check               | The CLI coordinates Supabase services and migrations |
| Docker Desktop/Engine                                 | Runs local NestJS and Supabase services                      | Backend developers                           | Supported stable                  | Future documented setup check               | It is the local container runtime                    |
| Google Play developer account and signing credentials | Store publishing                                             | Release owner/secure CI                      | Current Play requirements         | Obtain before release                       | Account-held credentials cannot be baked into Docker |

### Host tools intentionally not required

- **Not required because Docker supplies them:** Production-like NestJS runtime and the Supabase local service containers.
- **Not required for this platform:** Xcode, iOS SDK, Apple signing/notarization tools, and desktop packaging SDKs.

## 9. Docker Plan

- **Planned Docker role:** Local development for the NestJS backend and Supabase local services; containerized API/worker deployment to Cloud Run.
- **Future files that would be created during implementation:** API Dockerfile, Supabase local configuration, Compose/Supabase CLI configuration, `.dockerignore`, and environment templates.
- **Planned images and services:** Local multi-stage non-root NestJS API/worker image alongside the Supabase local stack; Cloud Run deploys the API/worker image and the dedicated Supabase project supplies production PostgreSQL.
- **Development container behavior:** API and Supabase local services run as separate services; source bind mount only for development; local database data is disposable and never reused for production.
- **Ports:** Bind local Supabase services and the API only to localhost or the local development network; expose production API only through a TLS-capable reverse proxy/gateway.
- **Bind mounts and named volumes:** Use Supabase-managed local volumes only for disposable development data; avoid mounting host secrets or production data.
- **Environment-variable and secret handling:** Inject runtime secrets from the platform secret manager; never copy `.env` files or credentials into images.
- **Local database or service containers:** Supabase local stack for development; use Testcontainers for isolated integration-test databases.
- **Production image or non-container release path:** Publish scanned API/worker image to Artifact Registry and deploy separate Cloud Run API and worker services with `min-instances` at least 1; connect to the dedicated Supabase project over TLS. Android artifact is built on a native Android runner and published separately.
- **Build stages and hardening:** Multi-stage build, minimal runtime base, non-root users, `.dockerignore`, pinned bases, health checks, read-only filesystem where compatible, and no embedded secrets.
- **Planned future development command:** `supabase start` (future only; do not run during planning).
- **Planned future production command:** Deployment-platform-specific image rollout command (future only; select before implementation).

## 10. GitHub Actions Plan

### A. Automated pull-request checks

- **Future workflow file:** `.github/workflows/pr-checks.yml`
- **Trigger:** `pull_request`.
- **Runner or matrix:** Ubuntu for server/static checks; Android-compatible runner/emulator for Maestro where practical.
- **Permissions:** Read-only `contents`; grant only narrowly scoped permissions required for reports.
- **Planned jobs in order:**
  1. Checkout, set up Node LTS and Java/Android tooling where needed, restore npm cache, and run lockfile-enforced `npm ci`.
  2. Verify Prettier, ESLint, TypeScript, Semgrep, Gitleaks, and dependency advisories.
  3. Run unit and integration tests with ephemeral Testcontainers PostgreSQL; collect coverage.
  4. Build API and Android application validation; run Trivy against built container images.
  5. Run practical Maestro Android flows and upload traces/screenshots/logs on failure.
  6. Run or upload CodeQL analysis according to its supported GitHub configuration.
- **Service containers:** Prefer Testcontainers-created PostgreSQL; no external production service access.
- **Caching:** npm cache keyed by lockfile; Android/Gradle cache keyed by build files.
- **Coverage and analysis reporting:** Upload coverage, security results, and concise PR summaries.
- **Failure artifacts:** Coverage reports, test logs, Maestro screenshots/traces, and build logs.
- **Checks that should block merging:** Formatting, linting, type checks, unit/integration tests, coverage policy, high/critical actionable security findings, build validation, and required mobile smoke flow.
- **Proposed branch-protection settings:** Require the preceding checks, one approving review, up-to-date branches, and no force pushes to the protected default branch.

### B. New-release deployment

- **Future workflow file:** `.github/workflows/release.yml`
- **Release trigger:** Protected `v*` tag or `workflow_dispatch` with an explicit release version.
- **Release destination:** Google Play Store production track, Cloud Run API and worker services (each `min-instances` ≥ 1), and a dedicated Supabase project providing the production PostgreSQL database with managed backups.
- **Runner or matrix:** Ubuntu for container build/scan; Android-compatible native runner for signed Android artifact.
- **Planned jobs in order:**
  1. Re-run lockfile install, static checks, tests, coverage gate, Android/API build validation, and container scan.
  2. Build, sign, and upload the Android App Bundle to the chosen Google Play track.
  3. Build and publish the scanned API/worker image to Artifact Registry, then deploy the API and worker Cloud Run services after protected-environment approval; verify each has `min-instances` ≥ 1.
  4. Run controlled database migrations, health checks, and partner-integration smoke checks; publish release notes and artifact checksums.
- **Build artifacts:** Signed Android App Bundle, API image digest, SBOM/scan report, coverage report, and checksums.
- **Signing, notarization, or store requirements:** Google Play Console account, Android app-signing key managed securely, and Play publishing service-account credentials; no Apple requirements in the Android-only release.
- **Database migration step:** Approved, backward-compatible migration job before application rollout; backup first.
- **Environment approval:** Required for production deploy and Play production promotion.
- **Post-deployment verification:** API health check, private synthetic stock-notification check, and approved partner checkout-session smoke test without real charges.
- **Failed-release or rollback approach:** Halt Play rollout or use Play rollback controls; redeploy the prior API image digest; restore only a tested backup when migration rollback is unsafe.

### GitHub configuration required later

| Name                                                 | Type                         | Purpose                                                           |
| ---------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------- |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`                   | Secret                       | Authenticate CI publishing to Google Play                         |
| `ANDROID_SIGNING_KEY` and signing passwords          | Secrets                      | Sign Android release artifacts                                    |
| `GCP_WORKLOAD_IDENTITY_PROVIDER`                     | GitHub variable              | Google Cloud Workload Identity Federation provider resource name  |
| `GCP_SERVICE_ACCOUNT`                                | GitHub variable              | Least-privilege deployer service-account email                    |
| `GCP_PROJECT_ID` and `GCP_REGION`                    | GitHub variables             | Target Artifact Registry and Cloud Run location                   |
| `SUPABASE_PROJECT_REF` and `SUPABASE_URL`            | GitHub variables             | Identify the dedicated Supabase project and API endpoint          |
| `SUPABASE_PUBLISHABLE_KEY`                           | Variable                     | Configure the mobile client with Supabase's non-secret client key |
| `SUPABASE_ACCESS_TOKEN`                              | Secret                       | Authenticate protected Supabase CLI migration operations          |
| `SUPABASE_SERVICE_ROLE_KEY` and database credentials | Secrets                      | Server-side Supabase access and controlled migration connectivity |
| Encryption-key material                              | Secret                       | Encrypt protected address fields                                  |
| Partner API credentials                              | Secrets                      | Access approved inventory and checkout integrations               |
| `production`                                         | Protected GitHub environment | Require approval and scope production secrets                     |
| Google Play Console account                          | Account                      | Own Android distribution and release controls                     |

## 11. Planned Repository Artifacts - Current Status

- [x] Root, mobile, and API application manifests and lockfiles exist; their independent verification remains a Phase 0 requirement.
- [x] Initial Expo/React Native mobile and NestJS/Supabase account slices exist; full product behavior remains incomplete.
- [x] Root TypeScript, Jest, StrykerJS, Prettier, and ESLint configuration exists; mobile/API gates and security-analysis coverage remain to be completed.
- [x] Compose PostgreSQL smoke configuration and an initial API Dockerfile exist; Supabase local configuration and final application-owned image wiring remain planned.
- [x] Initial pull-request workflow exists; it must be expanded to verify root, mobile, API, Supabase-local, and security gates.
- [x] Release workflow scaffolding exists; deployment, database migration, Google Play, and signing configuration remain protected future work.

## 12. Assumptions and Open Items

- **Assumptions:** First launch is U.S.-only; only partner retailers with approved APIs are supported; Android is the sole initial client; user confirmation via a supported wallet/provider remains required for payment authorization.
- **Decisions still requiring an external account, credential, certificate, or organizational approval:** Supabase organization/project and backup plan, partner agreements/API access, payment-provider onboarding, Google Cloud project and Workload Identity Federation setup, Cloud Run service accounts, Google Play developer account, Android signing, Expo account and project, Firebase project and FCM credentials, encryption-key management, and legal/privacy review.
- **Items to confirm before implementation begins:** Exact supported retailers and checkout contracts; provider for Android wallet/payment authorization; target Android OS range; address retention period; privacy policy, consent, deletion/export flow, incident response, and applicable U.S./California legal obligations.
