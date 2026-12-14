export interface ClaimedDelivery {
  id: number;
  eventId: number;
  channel: 'push' | 'email' | 'sms';
  leaseToken: string;
  attemptCount: number;
  retryCount: number;
}

export type DeliveryResult =
  | { kind: 'accepted'; providerMessageId: string }
  | { kind: 'retry' }
  | { kind: 'defer'; until: Date }
  | { kind: 'suppressed' }
  | { kind: 'expired' }
  | { kind: 'failed'; errorCode: string };

export type FinishResult =
  | { status: 'accepted'; providerMessageId: string }
  | { status: 'queued'; reason: 'retry' | 'defer'; nextAttemptAt: Date }
  | { status: 'suppressed' | 'expired' }
  | { status: 'failed'; errorCode: string; retry?: boolean };

export interface DeliveryQueue {
  claim(): Promise<ClaimedDelivery[]>;
  finish(
    id: number,
    leaseToken: string,
    result: FinishResult,
  ): Promise<boolean>;
}

export type DeliveryHandler = (
  delivery: ClaimedDelivery,
) => Promise<DeliveryResult>;

/** Dispatch adapter must enforce eligibility and serialize sends before contacting a provider. */
export async function dispatchBatch(
  queue: DeliveryQueue,
  handler: DeliveryHandler,
  now: Date,
  random: () => number = Math.random,
): Promise<{
  claimed: number;
  completed: number;
  ambiguous: number;
  leaseLost: number;
}> {
  const deliveries = await queue.claim();
  const summary = {
    claimed: deliveries.length,
    completed: 0,
    ambiguous: 0,
    leaseLost: 0,
  };
  for (const delivery of deliveries) {
    try {
      const result = await handler(delivery);
      let finish: FinishResult;
      switch (result.kind) {
        case 'retry':
          finish =
            delivery.retryCount >= 4
              ? { status: 'failed', errorCode: 'retry_exhausted', retry: true }
              : {
                  status: 'queued',
                  reason: 'retry',
                  nextAttemptAt: new Date(
                    now.getTime() +
                      30_000 * 2 ** delivery.retryCount * (1 + random()),
                  ),
                };
          break;
        case 'defer':
          if (!Number.isFinite(result.until.getTime()) || result.until <= now)
            throw new RangeError('Invalid deferral');
          finish = {
            status: 'queued',
            reason: 'defer',
            nextAttemptAt: result.until,
          };
          break;
        case 'accepted':
          finish = {
            status: 'accepted',
            providerMessageId: result.providerMessageId,
          };
          break;
        case 'failed':
          finish = { status: 'failed', errorCode: result.errorCode };
          break;
        default:
          finish = { status: result.kind };
      }
      if (await queue.finish(delivery.id, delivery.leaseToken, finish))
        summary.completed++;
      else summary.leaseLost++;
    } catch {
      summary.ambiguous++;
      // Do not guess whether an external provider accepted an ambiguous request.
      // Leave the lease untouched for the recovery policy to handle.
    }
  }
  return summary;
}
