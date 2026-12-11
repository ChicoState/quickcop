import { ExpoReceipt } from './expo-receipts';

export type ReceiptClaim = { id: number; ticket: string; lease: string };
type ReceiptOutcome = Exclude<ExpoReceipt['status'], 'pending'>;
export interface ReceiptQueue {
  claim(): Promise<ReceiptClaim[]>;
  record(id: number, ticket: string, outcome: ReceiptOutcome): Promise<boolean>;
  defer(id: number, lease: string): Promise<boolean>;
}

/** Receipt lookups can safely be retried; notification sends cannot. */
export async function processReceiptBatch(
  queue: ReceiptQueue,
  lookup: (tickets: string[]) => Promise<ExpoReceipt[]>,
): Promise<{
  claimed: number;
  recorded: number;
  deferred: number;
  failed: number;
}> {
  const claims = await queue.claim();
  const summary = {
    claimed: claims.length,
    recorded: 0,
    deferred: 0,
    failed: 0,
  };
  if (!claims.length) return summary;
  let results: ExpoReceipt[] = [];
  try {
    results = await lookup(claims.map((item) => item.ticket));
    const requested = new Set(claims.map((item) => item.ticket));
    const received = new Set(results.map((item) => item.id));
    if (
      requested.size !== claims.length ||
      received.size !== results.length ||
      received.size !== requested.size ||
      [...received].some((id) => !requested.has(id))
    )
      results = [];
  } catch {
    results = [];
  }
  const byTicket = new Map(results.map((result) => [result.id, result.status]));
  for (const claim of claims) {
    try {
      const status = byTicket.get(claim.ticket);
      if (status && status !== 'pending') {
        if (await queue.record(claim.id, claim.ticket, status))
          summary.recorded++;
        else summary.failed++;
      } else {
        if (await queue.defer(claim.id, claim.lease)) summary.deferred++;
        else summary.failed++;
      }
    } catch {
      summary.failed++;
    }
  }
  return summary;
}
