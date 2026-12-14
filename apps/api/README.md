<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Screenshot recognition

The authenticated `POST /screenshot-recognition` endpoint accepts one to five
multipart fields named `screenshots` (and retains the singular `screenshot`
field for compatibility). It sends the images to Gemini in memory, combines
visible information, and returns nullable product name, retailer, displayed
price, availability, missing fields, and conflict/confirmation metadata.
Uploaded images are not persisted by the API. Each image is limited to 10 MB;
the request is limited to 45 MB total.

Configure the backend-only `GEMINI_API_KEY` and optional `GEMINI_MODEL`
environment variables. The default model is `gemini-3.1-flash-lite`. Never put
the key in an `EXPO_PUBLIC_*` variable, mobile code, logs, or client responses.

## Product observation worker

The worker is separate from the API and starts only when explicitly invoked. After building, configure `SUPABASE_URL` and the server-only `SUPABASE_SERVICE_ROLE_KEY` for a test project or local Supabase instance, then run:

```bash
OBSERVATION_WORKER_ENABLED=true npm run start:observations
```

`OBSERVATION_INTERVAL_SECONDS` defaults to 300 and must be an integer from 60 through 86400. Each cycle reads configured `alert_store_offers` in pages and records an observation per offer. The database migration must already exist, and offers must be configured with an exact source variant. A failed fetch is recorded as unknown; ambiguous numeric prices are not recorded until their source units are confirmed.

Each cycle also processes up to 100 queued observations each for price and restock alerts, creating internal events and channel-level delivery records; it does not send notifications. Each offer requires a separately configured HTTPS source URL and exact variant. Numeric prices are deliberately not interpreted until their units are verified. Run only one worker instance: the current in-process overlap guard does not coordinate observation polling across instances. This process has not been adapted to Cloud Run's service lifecycle or deployed. Avoid using the production project until source approval and allowlisting, the migrations, offer setup, concurrent stock-snapshot behavior, multi-instance coordination, delivery, and deployment have been reviewed and tested.

Price and restock alert creation are disabled by default. `PRODUCT_ALERTS_ENABLED=true` is intended only for controlled local tests until those components are complete; delivery requires an eligible event and the separately enabled push worker. The baseline and stock snapshot use a provisional 15-minute observation freshness limit. Restock creation returns HTTP 409 when a fresh eligible store is already in stock and `confirmInStock` is false; after the user confirms, submit the request with `confirmInStock` true. An omitted `storeIds` means all eligible stores.

Authenticated clients can call `GET /product-alerts/:productId/stores` to list up to 100 configured stores for a product, excluding the signed-in user's blacklist. The existing product responses include a `catalogId` for this lookup while retaining their existing `id`. Mobile alert creation is connected behind a disabled-by-default flag.

`GET` and `PUT /product-alerts/preferences/quiet-hours` read and replace per-channel quiet-hour settings for the authenticated user. Times are minutes since midnight in the supplied IANA time zone; each channel must provide either both distinct endpoints or two null values. The push worker checks push quiet hours before sending. Email and SMS schedules are stored for those channels.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

The delivery queue adapter and dispatch core are internal building blocks, not a running notification worker. Expired delivery leases are marked failed with `ambiguous_lease_expired` instead of automatically retried: the provider may have accepted the request before the lease expired. This conservative policy can leave a notification unsent and requires operator investigation. Explicitly classified transient failures can be requeued; provider integration must add send-time eligibility and consent checks, destination verification, price-send serialization, and an appropriate recovery process before dispatch is enabled.

A new price event expires older queued deliveries for the same alert and selected channel, including pending retries. If an older in-flight attempt later requests a retry or deferral, it is expired when a newer channel delivery exists. Accepted and ambiguous in-flight outcomes are preserved. This queue behavior does not serialize provider requests: price-send serialization and provider idempotency remain required before dispatch is enabled.

`PATCH /product-alerts/:id/enabled` accepts `{ "enabled": true | false }` for the signed-in owner. Pausing expires queued deliveries. Resuming ignores observations received during the pause and refreshes restock state from fresh, unambiguous offers. Already in-flight provider requests cannot be recalled; the delivery worker remains disabled.

`POST /product-alerts/:id/baseline-reset` resets an owned price alert to its current lowest fresh eligible in-stock price, or to waiting for a baseline when none exists. It expires queued deliveries and starts a new evaluation boundary; already in-flight provider requests cannot be recalled.

`PUT /product-alerts/:id/price-settings` updates an owned price alert's integer threshold and selected channels. The baseline is retained. Changed settings expire queued deliveries and restart evaluation on the next observation; already in-flight requests cannot be recalled.

`PUT /product-alerts/:id/restock-settings` replaces an owned restock alert's selected channels and store scope (`storeIds` omitted means all eligible stores). Editing expires queued deliveries and captures a fresh stock snapshot; stores already in stock must go out of stock and back in stock before creating a new restock event.

`GET /product-alerts/stores` returns up to 100 stores with the signed-in user's exclusion status, including existing exclusions for stores without an active offer. Use `PUT /product-alerts/stores/:storeId/excluded` with `{ "excluded": true | false }` to update an exclusion. The transaction recalculates affected price alerts, refreshes restock snapshots, and expires queued deliveries affected by the change.

`GET /product-alerts/stores/page` returns `{ items, nextCursor }`, with up to 100 stores ordered by ID. Pass the returned cursor as `?after=<uuid>` to fetch the next page. The legacy `GET /product-alerts/stores` remains bounded to 100 stores.

To run the local exclusion concurrency test, start the local Supabase stack and run from the repository root:

```sh
QUICKCOP_SUPABASE_TEST_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run test:integration -- --runInBand alert-exclusion-concurrency.test.ts
```

The test only runs when the supplied database URL has a loopback host; use the local test stack, not shared data.

`GET /product-alerts/page` returns up to 100 owned alerts and a `nextCursor`. Pass it as `?after=<uuid>` to fetch the next page. Results use stable ID ordering; the legacy `GET /product-alerts` remains bounded to 100 alerts.

Internal Expo Push send and receipt lookup transports distinguish Expo ticket acceptance, platform acceptance, pending receipts, and unregistered devices; platform acceptance does not confirm delivery to the user. Both transports support an optional server-side Expo access token and are connected to separately gated workers. End-to-end verification is still required before enabling push delivery for real users.

Authenticated `PUT /product-alerts/push-devices/:deviceId` registers an Expo token for the caller and device UUID, and `DELETE` removes that caller's device. Tokens are server-only and a token already associated with another account produces a conflict; there is no automatic account reassignment. When the mobile push registration flag is enabled, the client registers and refreshes tokens and revokes the device on sign-out. Registration alone does not enable delivery.

The local database supports a lease-fenced, one-time fanout from a push event to its owner's enabled devices. Each child records the device registration version, which is checked before sending. Receipt outcomes are persisted separately, and an unregistered receipt disables a device only if its registration version still matches.

Push parents are claimed with a per-alert serialization guard. A server-only payload lookup requires active parent and device leases, the current enabled device version, enabled push preferences, and current eligible product state. The sender evaluates quiet hours immediately before sending. Do not enable the sender for real users before end-to-end delivery is verified.

For isolated testing only, build the API and set `PUSH_DELIVERY_WORKER_ENABLED=true` before running `npm run start:push-delivery`. `PUSH_DELIVERY_INTERVAL_SECONDS` optionally sets a 1–60 second polling interval. The sender can make real Expo requests when enabled; use disposable local data and a fake provider in automated tests. Ambiguous provider outcomes are held rather than retried automatically.

For controlled testing, build the API and run `PUSH_RECEIPT_WORKER_ENABLED=true npm run start:push-receipts` with the server-side Supabase configuration. `PUSH_RECEIPT_INTERVAL_SECONDS` optionally sets a 30–3600 second polling interval; `EXPO_ACCESS_TOKEN` is optional and belongs only in server-side secret storage. The worker polls accepted tickets after 15 minutes, defers pending or failed lookups, and records missing receipts as unavailable after 24 hours. It never sends notifications; the delivery worker must be enabled separately.
