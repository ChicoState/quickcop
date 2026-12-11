import { SupabaseService } from '../../supabase/supabase.service';
import { parseDeliveryContext, QuietHours } from './context';
import { assessDelivery } from './eligibility';
import {
  PushDevice,
  PushDispatchQueue,
  PushMessageDecision,
  PushParent,
  PushTerminalResult,
} from './push-dispatch';

export class PushQueueAdapter implements PushDispatchQueue {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly nextAllowed: (now: Date, hours: QuietHours) => Date,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  private async rpc(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const { data, error } = await this.supabase.admin.rpc(name, args);
    if (error) throw new Error('Push queue operation failed');
    return data;
  }
  private async booleanRpc(
    name: string,
    args: Record<string, unknown>,
  ): Promise<boolean> {
    const data = await this.rpc(name, args);
    if (typeof data !== 'boolean') throw new Error('Invalid push queue result');
    return data;
  }
  async claim(): Promise<PushParent | null> {
    const data = await this.rpc('claim_next_product_alert_push_parent', {});
    if (!Array.isArray(data) || data.length > 1)
      throw new Error('Invalid push claim');
    if (!data.length) return null;
    const row = data[0] as Record<string, unknown>;
    if (
      !row ||
      !Number.isSafeInteger(row.id) ||
      typeof row.lease_token !== 'string' ||
      !row.lease_token
    )
      throw new Error('Invalid push claim');
    return { id: row.id as number, lease: row.lease_token };
  }
  async prepare(parent: PushParent): Promise<boolean> {
    const data = await this.rpc('prepare_product_alert_push_deliveries', {
      p_id: parent.id,
      p_lease_token: parent.lease,
    });
    if (!Number.isInteger(data)) throw new Error('Invalid push preparation');
    return (data as number) >= 0;
  }
  async claimDevice(parent: PushParent): Promise<PushDevice | null> {
    const data = await this.rpc('claim_product_alert_push_delivery', {
      p_id: parent.id,
      p_lease_token: parent.lease,
    });
    if (!Array.isArray(data) || data.length > 1)
      throw new Error('Invalid device claim');
    if (!data.length) return null;
    const row = data[0] as Record<string, unknown>;
    if (
      !row ||
      !Number.isSafeInteger(row.id) ||
      typeof row.lease_token !== 'string' ||
      !row.lease_token ||
      !Number.isInteger(row.retry_count) ||
      (row.retry_count as number) < 0
    )
      throw new Error('Invalid device claim');
    return {
      id: row.id as number,
      lease: row.lease_token,
      retryCount: row.retry_count as number,
    };
  }
  async loadMessage(
    parent: PushParent,
    device: PushDevice,
  ): Promise<PushMessageDecision> {
    const data = await this.rpc('get_product_alert_push_payload', {
      p_id: device.id,
      p_parent_lease: parent.lease,
      p_child_lease: device.lease,
    });
    if (data === null) return { kind: 'suppressed' };
    if (typeof data !== 'object' || Array.isArray(data))
      throw new Error('Invalid push payload');
    const row = data as Record<string, unknown>;
    if (
      typeof row.token !== 'string' ||
      !/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{1,256}\]$/.test(
        row.token,
      ) ||
      typeof row.product_name !== 'string' ||
      !row.product_name.trim() ||
      !row.context ||
      typeof row.context !== 'object' ||
      Array.isArray(row.context)
    )
      throw new Error('Invalid push payload');
    const context = parseDeliveryContext(
      row.context as Record<string, unknown>,
      this.nextAllowed,
    );
    const now = this.clock();
    const decision = assessDelivery(
      context.snapshot,
      now,
      context.allowedAt ? context.allowedAt(now) : now,
    );
    if (decision.kind !== 'eligible') return decision;
    const name = row.product_name.trim().slice(0, 160);
    return {
      kind: 'ready',
      message:
        context.snapshot.kind === 'price_drop'
          ? {
              to: row.token,
              title: 'Price drop',
              body: `${name} is now $${(context.snapshot.currentPriceMinor! / 100).toFixed(2)}.`,
            }
          : {
              to: row.token,
              title: 'Back in stock',
              body: `${name} is back in stock.`,
            },
    };
  }
  async finishDevice(
    parent: PushParent,
    device: PushDevice,
    result: PushTerminalResult,
  ): Promise<boolean> {
    return this.booleanRpc('finish_product_alert_push_delivery', {
      p_id: device.id,
      p_parent_lease: parent.lease,
      p_child_lease: device.lease,
      p_status: result.kind,
      p_provider_message_id:
        result.kind === 'accepted' ? result.providerMessageId : null,
      p_error_code: result.kind === 'failed' ? result.errorCode : null,
    });
  }
  async retryDevice(
    parent: PushParent,
    device: PushDevice,
    next: Date,
  ): Promise<boolean> {
    return this.booleanRpc('retry_product_alert_push_delivery', {
      p_id: device.id,
      p_parent_lease: parent.lease,
      p_child_lease: device.lease,
      p_next: next.toISOString(),
    });
  }
  async deferDevice(
    parent: PushParent,
    device: PushDevice,
    until: Date,
  ): Promise<boolean> {
    return this.booleanRpc('defer_product_alert_push_delivery', {
      p_id: device.id,
      p_parent_lease: parent.lease,
      p_child_lease: device.lease,
      p_until: until.toISOString(),
    });
  }
  async complete(parent: PushParent): Promise<boolean> {
    return this.booleanRpc('complete_product_alert_push_parent', {
      p_id: parent.id,
      p_lease: parent.lease,
    });
  }
}
