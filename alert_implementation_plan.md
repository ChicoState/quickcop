# Product Alert Implementation Plan

**Release scope update:** Prioritize Android push notifications for the initial release. Email and SMS dispatch, verification, consent, and provider setup are deferred because of time constraints. Existing email and SMS settings should be preserved, but new alerts should offer push only. The broader multi-channel design below remains background for possible later work. Push remains disabled until its full device lifecycle, per-device delivery, receipt processing, and end-to-end tests are complete.

## Context and infrastructure decision

QuickCop uses its existing NestJS API and workers with Supabase-managed PostgreSQL and authentication. The initial release targets U.S. users on Android. Product prices and availability come from a scraper or API; approved sources and their freshness guarantees remain to be established.

The existing `infrastructure_plan.md` specifies NestJS, Cloud Run, and Supabase-managed PostgreSQL. Use the established API boundary and worker hosting.

## Architecture

```mermaid
flowchart LR
    A[Scraper or product API] --> B[Product and store observations]
    B --> C[Transactional change-event outbox]
    C --> D[Alert evaluator]
    D --> E[Notification events]
    E --> F[Per-channel delivery queue]
    F --> G[NestJS notification worker]
    G --> H[Expo Push]
    G --> I[Email provider]
    G --> J[SMS provider]
    H --> K[Receipts and delivery status]
    I --> K
    J --> K
    K --> F
    L[Android app] --> M[NestJS API and Supabase Auth]
    M --> N[Alerts, preferences, and device tokens]
    O[Scheduled recovery jobs] --> C
    O --> F
```

Recommend a transactional outbox: the ingestion operation updates the current observation and inserts a compact change event in the same database transaction. A lightweight database trigger can provide this guarantee if writers cannot all use the same ingestion operation. A batched evaluator matches events to alerts. A database webhook may wake the evaluator promptly, while scheduled recovery processes any pending work. Provider calls occur outside database transactions.

Alternatives: scheduled `pg_cron` scans are straightforward but add latency and repeated scanning costs; direct Edge Function calls alone do not guarantee durable change capture; database webhooks are useful wake-ups but should not be the sole recovery mechanism. Monitor database load and queue age, and move evaluation or dispatch to dedicated workers if measured volume requires it.

## Alert behavior

### Prices

- The watched price is the lowest valid, fresh price across stores the user has not blacklisted. Compare only matching products and currencies, using integer minor units and precise percentage arithmetic. Exclude missing, invalid, stale, or failed-scrape observations.
- Capture the lowest eligible price at alert creation as a fixed baseline. For a threshold of X%, the target is `baseline × (1 − X / 100)`. Show the baseline, target, source store, and observation time. If no eligible fresh price exists, save the alert as waiting for a baseline.
- When the lowest eligible price reaches or falls below the target, send an alert. There is **no cooldown**: each subsequent price lower than the last notified price triggers another notification promptly.
- If the price rises above the target plus a margin of 2% of the baseline, rearm the alert. A later crossing of the target triggers a new notification, even if that price is higher than a previous notified low. For a $100 baseline and $80 target, the rearm boundary is above $82.
- Recalculate the lowest eligible price immediately when the blacklist changes without changing the fixed baseline. Adding a store to the blacklist can change the rearm state; removing one can generate an alert if its newly eligible price meets the normal threshold and new-low rules. Allow the user to reset the baseline explicitly.
- Compare exact product variants, including size, color, and condition, and eligible sellers. Only fresh, in-stock offers count. Use item price, excluding shipping and taxes until sources can supply them consistently. If no eligible fresh in-stock price exists, pause evaluation without resetting the baseline or rearming.
- Record each qualifying price as a last **event price** when its notification event is created. Channel acceptance or failure does not change this state or prevent later new-low events. Rearming begins a new threshold-crossing cycle.
- Deduplicate repeated processing of the same source event. Persist accepted changes with enough immutable data to reconstruct each product's eligible lowest price, and process them in a consistent order per product. A sequence of $80, $75, and $70 qualifying lows generates three events even if evaluation is delayed. Reject older observations arriving after a newer observation for the same store; serialize competing updates and define ordering for equal timestamps using stable source identifiers or a server-assigned sequence.

### Restocks

- Support all eligible stores or a user-selected subset. An all-store alert includes newly added eligible stores. Apply the user's store blacklist to eligibility.
- When the user creates a restock alert and the product is already in stock at an eligible store, show: “The product is in stock already. Do you want to create this alert for if the product goes out and back into stock?” If confirmed, do not send an immediate notification. The server captures the current state of each eligible store atomically with alert creation; each store currently in stock must subsequently transition out of stock and back in stock to trigger. If relevant stock changes while the popup is open, refresh the state and request confirmation again when appropriate.
- Track transitions independently per store. A confirmed out-of-stock to in-stock transition at an eligible store creates an alert for that store. An unknown-to-in-stock observation establishes state without triggering; stale data and failed scrapes are not out-of-stock observations.
- There is **no restock cooldown and no store aggregation window**. Each genuine store transition produces its own notification promptly; separate stores produce separate messages. Duplicate processing of the same source event must not produce duplicate notification events.

### Channels and quiet hours

Each alert can use any combination of push, email, and SMS. Users set quiet hours separately for each channel, with an IANA time zone and daylight-saving handling. Defer affected deliveries until that channel's next allowed time. For each price alert and quiet channel, replace the pending price delivery with the latest eligible current price rather than sending a backlog. At the end of quiet hours, send one current-price message only if a fresh eligible price still meets the target; otherwise expire it. Other channels operate independently. Before sending deferred restock notifications, recheck stock and freshness and expire messages that are no longer actionable; keep distinct eligible store transitions separate. Recheck consent, destination validity, and alert eligibility immediately before sending any deferred delivery.

## Data model

- **Products, stores, observations:** identity, current price and currency, stock state, source event ID, observation time, and freshness.
- **Store blacklist:** user-owned store exclusions used to determine eligible stores.
- **Alerts and alert stores:** owner, product, type, enabled state, fixed baseline and threshold where applicable, all-store or subset scope, selected stores, and selected channels.
- **Preferences and endpoints:** per-channel quiet hours and time zone; verified email and phone references; push tokens associated with a user and device.
- **Consent records:** channel, destination, consent disclosure version, timestamp, source, and revocation history.
- **Change events and evaluation state:** immutable source changes, per-alert price threshold state and last notified price, per-store restock state, and deduplication keys.
- **Notification events and deliveries:** one event per qualifying occurrence, separate delivery rows for each selected channel and push device, scheduling, attempts, provider identifiers, status, and failure details.

Index pending events, due deliveries, product/store alert matching, and owner lookups. Enforce unique source event and event/destination delivery keys. Store operational delivery records for a provisional 30 days, then delete or aggregate them. Keep consent and revocation evidence separately under a retention policy confirmed before SMS launch. Notification history is not part of the first release.

## RLS and authorization

Enable RLS for every client-exposed table and limit grants. Test with distinct authenticated users.

| Data                                      | Policy                                                                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Alerts                                    | Select, insert, update, and delete only the authenticated user's rows; enforce ownership in both `USING` and `WITH CHECK`.            |
| Alert stores and channels                 | Access only through an owned alert; prevent reassignment to another user's alert.                                                     |
| Store blacklist                           | Read and modify only the authenticated user's entries.                                                                                |
| Preferences                               | Read and update only the authenticated user's row.                                                                                    |
| Push tokens                               | Register, read, and remove only the authenticated user's tokens; use a controlled server operation for reassignment between accounts. |
| Contact destinations                      | Users can read and request changes to their own destinations; verification state is server-controlled.                                |
| Consent                                   | Users can read their records and revoke through a controlled operation; only trusted server code records verified consent.            |
| Products and stores                       | Read the approved catalog; no client writes.                                                                                          |
| Observations, outbox, attempts, callbacks | No direct client access; narrowly scoped server roles and functions only.                                                             |

Protect server-managed columns such as baseline state, verified flags, consent timestamps, provider IDs, and delivery outcomes using constrained RPCs or column grants. Validate inputs server-side, lock down `SECURITY DEFINER` functions and their search paths, and keep service credentials server-only.

## Functions and jobs

| Component                              | Responsibilities                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ingestion operation or trigger         | Validate and order observations, update current state, and atomically append a deduplicated event.                                               |
| Alert evaluator                        | Claim events in batches, match eligible alerts, maintain threshold and per-store state, and atomically create notification and delivery records. |
| NestJS dispatch worker                 | Claim due deliveries with a lease, recheck eligibility and consent, render templates, call providers, and record attempts.                       |
| Provider webhook functions             | Authenticate and deduplicate callbacks; record delivery, bounce, opt-out, and failure status.                                                    |
| Push receipt job                       | Retrieve Expo receipts and deactivate invalid push tokens.                                                                                       |
| Scheduled recovery                     | Reclaim expired leases, retry due work, and alert operators to stuck queues.                                                                     |
| Verification and unsubscribe functions | Verify email and phone ownership, process email unsubscribe and SMS STOP, and suppress affected pending sends.                                   |

Claim work atomically, such as with row locks and `SKIP LOCKED`, and use leases to recover after crashes. Use stable idempotency keys per event, channel, and destination, including provider idempotency support where available. Retry transient errors with exponential backoff and jitter, honoring rate limits; move exhausted or permanent failures to an observable dead-letter state. For price deliveries, prioritize the newest qualifying price per channel and expire an older pending or retrying price delivery when a newer qualifying delivery replaces it; never send an older retry after that channel has accepted a newer price. Record the old failure for diagnosis. An already in-flight request may still complete out of order, so serialize price sends per alert and destination and handle ambiguous responses explicitly. Track queued, attempting, accepted, delivered where confirmed, failed, suppressed, and expired separately. Provider acceptance does not prove the recipient saw a message. An ambiguous provider response can still cause a duplicate where the provider does not support idempotency.

When an SMS rate or spend cap is reached, hold eligible SMS deliveries and notify operators. Retry when capacity permits after rechecking consent, alert eligibility, and current price or stock; mark deliveries expired when stale or past a configured expiry. Surface channel problems to the user. Push and email continue independently. Choose and document expiry values before launch.

Keep provider keys in the hosting platform's secret manager and inject them into the NestJS worker; use Vault where database jobs need secrets. Never put keys in mobile code, source, logs, or migration files.

## Providers and templates

Initial recommendations: Expo Push with FCM for Android, Resend for transactional email, and Twilio for SMS. Expo is convenient for the Expo client; direct FCM is an alternative if more control is needed. SendGrid is an email alternative if its deliverability or enterprise features better fit future needs. Twilio has mature SMS tooling but adds registration, carrier, and per-segment costs.

- **Price push:** “Price drop: [Product] is [price] at [Store] — [X]% below your [baseline] baseline.”
- **Price email:** Product, store, baseline, current price, percentage drop, observation time, product link, and unsubscribe/preferences link.
- **Price SMS:** “QuickCop: [Product] is [price] at [Store] ([X]% below baseline). [short link] Reply STOP to opt out.”
- **Restock push:** “[Product] is back in stock at [Store].”
- **Restock email:** Product, newly restocked store, observation time, product link, and unsubscribe/preferences link.
- **Restock SMS:** “QuickCop: [Product] is back at [Store]. [short link] Reply STOP to opt out.”

Use verified Android app links with an HTTPS fallback and no sensitive information in URLs. Measure SMS segment count; non-GSM characters can increase cost.

Collect explicit SMS consent with an appropriate disclosure, record its version and timestamp, verify phone ownership, honor STOP promptly, and complete sender registration before launch. Verify email ownership, provide unsubscribe, and suppress bounces and complaints. Confirm applicable U.S. messaging requirements and retention with the appropriate adviser before production SMS launch.

## Android client

- Create alerts with a product, type, store scope, price threshold where relevant, and one or more channels. Display the baseline and target, verification requirements, and the already-in-stock confirmation.
- Allow users to list, edit, pause, and delete alerts, reset price baselines, and manage their store blacklist. Show waiting-for-data and channel problems.
- Provide per-channel quiet-hour settings and verified contact, SMS consent, and email unsubscribe controls.
- Request push permission in context, register and refresh device tokens after sign-in, remove account association on sign-out, and handle denied permissions. Open the product on notification tap.
- Do not include notification history in the first release.

## Implementation milestones

1. **Resolve infrastructure and source contracts.** Update the infrastructure plan using `infra-planner`; define authentication, ingestion, observation ordering and freshness, and hosting. Verify with a documented sample source event.
2. **Build a price-alert slice.** Add schema, RLS, blacklist, baseline capture, alert creation, event ingestion, evaluation, and test push delivery. Verify target crossing, each new low, rearming, and isolation between users.
3. **Add restock alerts.** Implement per-store state, store selection, already-in-stock confirmation, and individual transitions. Verify partial restocks, later restocks, and duplicate suppression.
4. **Harden delivery.** Add leased claims, retries, receipts, dead-letter visibility, and recovery. Verify crashes and transient failures do not lose events.
5. **Add email and SMS.** Implement verified destinations, consent, opt-outs, callbacks, and templates. Verify all channel combinations and suppression after revocation.
6. **Complete the Android experience and rollout checks.** Add per-channel quiet hours, token lifecycle, deep links, monitoring, and runbooks. Verify end-to-end delivery and operator visibility into delays and failures.

Each milestone should include its migration, relevant automated checks, and a working checkpoint.

## Testing and operational risks

- **Unit:** baseline and threshold arithmetic, new lows, 2% rearming, blacklist changes, exact variants, in-stock-only prices, per-store transitions, stale data, quiet hours and latest-price replacement, daylight-saving changes, templates, and retry classification.
- **Integration:** PostgreSQL and RLS with multiple users; ordered, concurrent, and out-of-order ingestion; stock changes during creation; event and delivery uniqueness; independent channel failures and superseded price retries; worker crashes; SMS caps; duplicate and forged provider callbacks; consent revocation while queued.
- **End to end:** Android test build and provider sandbox destinations; all channel combinations; app links; unsubscribe and STOP; token invalidation; provider failure and recovery. Use controlled synthetic observations.
- **Operational:** measure queue age, observation freshness, delivery latency, provider failures, and SMS spend. Load-test once volumes are known; configure alarms and conservative rate/spend caps.

Risks include unreliable observations, data arriving out of order, ambiguous provider results causing duplicates, inventory becoming unavailable during quiet hours, provider outages, and SMS cost spikes. Mitigate through freshness checks, source ordering, idempotency, bounded retries, send-time validation, monitoring, and spend controls.

## Illustrative provider costs

Prices can change. These examples exclude Supabase, taxes, verification, inbound SMS, carrier charges, registration, retries, and number rental.

- **Push:** confirm current Expo and platform terms before launch; budget for the dispatch infrastructure even if push transmission has no per-message fee.
- **Email:** Resend lists a free tier of 3,000 emails per month with a 100-per-day limit, and Pro at $20 per month for 50,000 emails. At 10,000 emails per month the listed Pro cost is $20. See [Resend pricing](https://resend.com/pricing).
- **SMS:** Twilio lists U.S. outbound SMS starting at $0.0083 per segment plus carrier fees. At 10,000 single-segment outbound messages, the base cost is $83 plus fees and number costs. See [Twilio U.S. pricing](https://www.twilio.com/en-us/sms/pricing/us?version=published).
- **Supabase:** budget for database compute and storage, function invocations, bandwidth, and retention. A once-per-minute recovery invocation is approximately 43,200 invocations per 30-day month before other calls. See [Supabase pricing](https://supabase.com/pricing).

## Open decisions before implementation

- Define ingestion and background-worker scheduling within the established NestJS and Supabase architecture.
- Confirm approved sources, freshness limits, eligible sellers, and treatment of membership discounts. Shipping and taxes are excluded until consistently available.
- Determine expected update and message volumes and required restock latency through measurement or a limited rollout.
- Set a production SMS budget, sender identity, consent language, and retention policy before enabling SMS.
- Set delivery expiry values, including for messages held by SMS caps and quiet hours.
