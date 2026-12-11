import { SupabaseService } from '../../supabase/supabase.service';
import { ClaimedDelivery } from './dispatch';
import { DeliveryContext } from './handler';

export interface QuietHours {
  timeZone: string;
  startMinute: number;
  endMinute: number;
}

/** The resolver must use the project's daylight-saving-aware quiet-hours rules. */
export function parseDeliveryContext(
  row: Record<string, unknown>,
  nextAllowedTime: (now: Date, hours: QuietHours) => Date,
): DeliveryContext {
  if (
    typeof row.enabled !== 'boolean' ||
    typeof row.channel_selected !== 'boolean' ||
    typeof row.destination_verified !== 'boolean' ||
    typeof row.consent_granted !== 'boolean' ||
    typeof row.store_eligible !== 'boolean' ||
    (row.kind !== 'price_drop' && row.kind !== 'restock') ||
    (row.stock !== 'in_stock' &&
      row.stock !== 'out_of_stock' &&
      row.stock !== 'unknown')
  )
    throw new Error('Invalid delivery context');
  const start = row.quiet_start_minute;
  const end = row.quiet_end_minute;
  let allowedAt: ((now: Date) => Date) | null = null;
  if (start !== null || end !== null) {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      typeof row.quiet_time_zone !== 'string'
    )
      throw new Error('Invalid delivery context');
    const hours = {
      timeZone: row.quiet_time_zone,
      startMinute: start as number,
      endMinute: end as number,
    };
    allowedAt = (now) => nextAllowedTime(now, hours);
  }
  return {
    allowedAt,
    snapshot: {
      enabled: row.enabled,
      channelSelected: row.channel_selected,
      destinationVerified: row.destination_verified,
      consentGranted: row.consent_granted,
      observedAt: new Date(
        typeof row.observed_at === 'string' ? row.observed_at : NaN,
      ),
      stock: row.stock,
      storeEligible: row.store_eligible,
      kind: row.kind,
      currentPriceMinor:
        typeof row.current_price_minor === 'number'
          ? row.current_price_minor
          : undefined,
      baselineMinor:
        typeof row.baseline_minor === 'number' ? row.baseline_minor : undefined,
      thresholdPercent:
        typeof row.threshold_percent === 'number'
          ? row.threshold_percent
          : undefined,
    },
  };
}

export function createContextLoader(
  supabase: SupabaseService,
  nextAllowedTime: (now: Date, hours: QuietHours) => Date,
): (delivery: ClaimedDelivery) => Promise<DeliveryContext> {
  return async (delivery) => {
    const { data, error } = await supabase.admin.rpc(
      'get_alert_delivery_context',
      {
        p_id: delivery.id,
        p_lease_token: delivery.leaseToken,
      },
    );
    if (error || !data || typeof data !== 'object' || Array.isArray(data))
      throw new Error('Delivery context unavailable');
    return parseDeliveryContext(
      data as Record<string, unknown>,
      nextAllowedTime,
    );
  };
}
