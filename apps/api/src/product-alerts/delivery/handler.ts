import { ClaimedDelivery, DeliveryHandler, DeliveryResult } from './dispatch';
import { assessDelivery, DeliverySnapshot } from './eligibility';

export interface DeliveryContext {
  snapshot: DeliverySnapshot;
  /** Calculated from current quiet hours, or null when they are disabled. */
  allowedAt: ((now: Date) => Date) | null;
}

type ContextLoader = (delivery: ClaimedDelivery) => Promise<DeliveryContext>;
type Sender = (
  delivery: ClaimedDelivery,
  snapshot: DeliverySnapshot,
) => Promise<DeliveryResult>;

/** The loader and sender must enforce a safe send-time concurrency policy. */
export function createDeliveryHandler(
  load: ContextLoader,
  send: Sender,
  clock: () => Date = () => new Date(),
): DeliveryHandler {
  return async (delivery) => {
    const context = await load(delivery);
    if (context.allowedAt === undefined)
      throw new Error('Missing quiet hours state');
    const now = clock();
    const decision = assessDelivery(
      context.snapshot,
      now,
      context.allowedAt === null ? now : context.allowedAt(now),
    );
    if (decision.kind !== 'eligible') return decision;
    return send(delivery, context.snapshot);
  };
}
