import { SupabaseService } from '../../supabase/supabase.service';
import { ClaimedDelivery, DeliveryQueue, FinishResult } from './dispatch';

/** Internal adapter; it is not registered as a running worker. */
export class DeliveryQueueAdapter implements DeliveryQueue {
  constructor(private readonly supabase: SupabaseService) {}

  async claim(): Promise<ClaimedDelivery[]> {
    // One at a time avoids allowing a batch's leases to expire while waiting to send.
    const { data, error } = await this.supabase.admin.rpc(
      'claim_product_alert_deliveries',
      {
        p_limit: 1,
        p_lease_seconds: 60,
      },
    );
    if (error || !Array.isArray(data)) throw new Error('Delivery claim failed');
    return data.map((row: Record<string, unknown>) => {
      if (
        !Number.isSafeInteger(row.id) ||
        !Number.isSafeInteger(row.event_id) ||
        !Number.isSafeInteger(row.attempt_count) ||
        !Number.isSafeInteger(row.retry_count) ||
        (row.retry_count as number) < 0 ||
        (row.attempt_count as number) < 1 ||
        typeof row.lease_token !== 'string' ||
        !row.lease_token ||
        (row.channel !== 'push' &&
          row.channel !== 'email' &&
          row.channel !== 'sms')
      ) {
        throw new Error('Invalid delivery claim');
      }
      return {
        id: row.id as number,
        eventId: row.event_id as number,
        channel: row.channel,
        leaseToken: row.lease_token,
        attemptCount: row.attempt_count as number,
        retryCount: row.retry_count as number,
      };
    });
  }

  async finish(
    id: number,
    leaseToken: string,
    result: FinishResult,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.admin.rpc(
      'finish_product_alert_delivery_v2',
      {
        p_id: id,
        p_lease_token: leaseToken,
        p_status: result.status,
        p_next_attempt_at:
          result.status === 'queued'
            ? result.nextAttemptAt.toISOString()
            : null,
        p_provider_message_id:
          result.status === 'accepted' ? result.providerMessageId : null,
        p_error_code: result.status === 'failed' ? result.errorCode : null,
        p_is_retry:
          result.status === 'queued'
            ? result.reason === 'retry'
            : result.status === 'failed' && result.retry === true,
      },
    );
    if (error || typeof data !== 'boolean')
      throw new Error('Delivery completion failed');
    return data;
  }
}
