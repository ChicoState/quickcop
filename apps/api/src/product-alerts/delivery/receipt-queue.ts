import { SupabaseService } from '../../supabase/supabase.service';
import { ReceiptClaim, ReceiptQueue } from './receipt-worker';
import { ExpoReceipt } from './expo-receipts';

export class ReceiptQueueAdapter implements ReceiptQueue {
  constructor(private readonly supabase: SupabaseService) {}

  async claim(): Promise<ReceiptClaim[]> {
    const { data, error } = await this.supabase.admin.rpc(
      'claim_product_alert_push_receipts',
      { p_limit: 100 },
    );
    if (error || !Array.isArray(data)) throw new Error('Receipt claim failed');
    return data.map((row: Record<string, unknown>) => {
      if (
        !Number.isSafeInteger(row.id) ||
        typeof row.provider_message_id !== 'string' ||
        !row.provider_message_id ||
        row.provider_message_id.length > 256 ||
        typeof row.receipt_lease_token !== 'string' ||
        !row.receipt_lease_token
      )
        throw new Error('Invalid receipt claim');
      return {
        id: row.id as number,
        ticket: row.provider_message_id,
        lease: row.receipt_lease_token,
      };
    });
  }

  async record(
    id: number,
    ticket: string,
    outcome: Exclude<ExpoReceipt['status'], 'pending'>,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.admin.rpc(
      'record_product_alert_push_receipt',
      { p_id: id, p_ticket: ticket, p_status: outcome },
    );
    if (error || typeof data !== 'boolean')
      throw new Error('Receipt recording failed');
    return data;
  }

  async defer(id: number, lease: string): Promise<boolean> {
    const { data, error } = await this.supabase.admin.rpc(
      'defer_product_alert_push_receipt',
      { p_id: id, p_lease: lease },
    );
    if (error || typeof data !== 'boolean')
      throw new Error('Receipt deferral failed');
    return data;
  }
}
