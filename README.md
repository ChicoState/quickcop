# QuickCop

Android-first stock tracking and partner-retailer checkout is planned here. The repository contains the development infrastructure plus initial mobile authentication/account UI and a NestJS/Supabase account API slice; product monitoring, notifications, and checkout behavior remain incomplete.

## Repository map

- `infrastructure_plan.md` — approved stack, security, hosting, and release decisions.
- `package.json`, `tsconfig.json`, `eslint.config.mjs`, Jest and Stryker configuration — shared TypeScript quality harness.
- `compose.yaml`, `docker/` — local PostgreSQL and future API image configuration.
- `scripts/smoke-postgres.sh` — disposable PostgreSQL readiness/`SELECT 1` smoke test.
- `tests/` — unit and integration test locations, including product-preview tests.
- `.github/workflows/` — pull-request checks and guarded release prerequisite workflow.
- `.agents/skills/` — project-supplied agent guidance.
- `apps/mobile` — Expo/React Native Android foundation with local-only login and account-creation UI.
- `apps/webScraper-api` — NestJS product-preview API.
- `apps/api` — initial NestJS/Supabase account boundary and tests; application behavior is incomplete.

## Getting Started

1. Install [Git](https://git-scm.com/downloads), [Docker Desktop or Docker Engine](https://docs.docker.com/get-docker/), and [Node.js 22.14.0 LTS](https://nodejs.org/). Android application developers also need [Android Studio and the Android SDK](https://developer.android.com/studio) plus the JDK required by the selected Gradle/Expo version. Docker does not replace Android tooling or Google Play signing.
2. Copy the safe local-service template, then keep real values untracked:

   ```bash
   cp .env.example .env
   ```

   `.env` is only for local PostgreSQL. Production secrets belong in Google Cloud Secret Manager and GitHub protected-environment secrets, never in source control.

3. Install the locked tooling with Node 22:

   ```bash
   npm ci
   ```

   The current host has Node 18, so this equivalent containerized command is verified here:

   ```bash
   docker run --rm --user "$(id -u):$(id -g)" -v "$PWD":/workspace -w /workspace node:22.14-bookworm-slim npm ci
   ```

4. Verify the root package and then the mobile package independently:

   ```bash
   npm run verify
   npm test -- --runInBand
   npm run typecheck
   npm run test:smoke

   cd apps/mobile
   npm ci
   npm test -- --runInBand
   npm run typecheck
   ```

   Each package's clean `npm ci` must succeed; root `npm ci` does not restore mobile or API dependencies. `npm run test:smoke` starts Compose PostgreSQL, performs only `SELECT 1`, and stops/removes its local volume. It does not validate the Supabase local stack used by application development.

5. For an interactive local database, run `npm run docker:up`; clean it up with `npm run docker:down`.

## Mobile app

The initial Android UI is in `apps/mobile`. It does not authenticate or persist data yet. With Node.js 22.14.0, an Android SDK/emulator, and its locked dependencies installed, run `cd apps/mobile && npm run android:run` to compile and launch the debug app. Run `npm run android` instead when using Expo Go on a running emulator, and `npm test -- --runInBand` for component tests.

## Local ports

| Service                                              | Port                                        | Local override         |
| ---------------------------------------------------- | ------------------------------------------- | ---------------------- |
| Main API                                             | `3000`                                      | `PORT`                 |
| Product-preview API                                  | `3001`                                      | `WEB_SCRAPER_PORT`     |
| Stock worker                                         | `3002`                                      | `STOCK_WORKER_PORT`    |
| Expo Metro                                           | `8081`                                      | Expo CLI `--port`      |
| Nest API debugger                                    | `9229`                                      | Nest CLI `--debug`     |
| API test debugger                                    | `9230`                                      | Node `--inspect-brk`   |
| Compose smoke PostgreSQL                             | `5432`                                      | `POSTGRES_PORT`        |
| Supabase API, PostgreSQL, Studio, mail UI, analytics | `54321`, `54322`, `54323`, `54324`, `54327` | `supabase/config.toml` |
| Supabase Edge Runtime inspector and shadow database  | `8083`, `54320`                             | `supabase/config.toml` |

Choose an unused host port for any override. When changing either API port, update its corresponding mobile URL and restart Expo. The stock worker honors the deployment-provided `PORT` when `NODE_ENV=production`.

## Product-preview API

Start the local API with:

```bash
npm run webscraper:start
```

It listens on port `3001` by default and accepts a product page URL:

```bash
curl --request POST http://localhost:3001/product-previews \
  --header 'content-type: application/json' \
  --data '{"url":"https://store.example/products/widget-123"}'
```

The scraper uses product data linked to the requested page and page-level product metadata. Embedded JSON must match the product URL or identifier. Each successful preview returns `name`, integer `priceCents`, `currency` set to `USD`, and `sourceUrl`. If the price does not specify a currency, the scraper requires a U.S. page locale.

It also returns an `images` array containing generic HTTP(S) image URLs found in product JSON-LD, embedded product JSON, Open Graph, or Twitter metadata. Relative URLs are resolved against the product page; image bytes are not embedded or persisted. It only fetches public HTTPS URLs, follows up to five redirects after revalidating each destination, and rejects oversized/non-HTML responses. It does not execute JavaScript or bypass bot challenges. For example, the Summit Racing test link may return an Imperva “Pardon Our Interruption” page instead of the product page; the API reports that as `UNSUPPORTED_PAGE` rather than pretending the product is missing.

## Docker and deployment boundary

`compose.yaml` runs pinned `postgres:17.2-bookworm` locally and exposes it only on `127.0.0.1`; it is retained for the root smoke gate. Application development and Supabase migrations use the Supabase CLI/local stack. `docker/api.Dockerfile` remains a hardened API image template and must be coordinated with the existing `apps/api` application boundary.

Production is planned for Cloud Run API and worker services with at least one minimum instance each, plus a dedicated Supabase project providing managed PostgreSQL and backups. The release workflow deliberately stops at prerequisites while production credentials and protected-environment settings are absent; it does not publish, deploy, migrate, or contact cloud services.

## GitHub setup required later

Create a `production` protected environment and configure the plan-named Google Cloud, Supabase, partner, encryption, and Android signing credentials. Google Play publishing also needs its service-account JSON and Android signing key/password secrets; Supabase migrations require protected project access and server-only credentials.

## Troubleshooting

- **Node version mismatch:** use Node 22.14.0 (`nvm use`) or the documented Node 22 Docker command.
- **Docker permission denied:** ensure Docker Desktop/Engine is running and your user can access the Docker daemon, then retry `npm run test:smoke`.
- **Port 5432 occupied:** change `POSTGRES_PORT` in untracked `.env` and restart the Compose service.
- **Missing environment variable in release:** configure the named GitHub `production` environment variable; the guarded workflow intentionally fails before release actions.
