import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

type ObservationJob = {
  offerId: string;
  variantId: string;
  /** Only a trusted scheduler may supply an approved catalog URL. */
  url: string;
  eventId: string;
};

function priceInMinorUnits(value: unknown): number | null {
  // Numeric Shopify prices can be minor units depending on the endpoint;
  // require an explicit decimal string until the source contract is confirmed.
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,12})\.(\d{1,2})$/.exec(value);
  if (!match) return null;
  const amount =
    Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

@Injectable()
export class ObservationService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Load the offer and its source from server-controlled catalog tables. */
  async observeOffer(offerId: string, eventId: string): Promise<void> {
    const { data, error } = await this.supabase.admin
      .from('alert_store_offers')
      .select('id,source_variant_id,source_url')
      .eq('id', offerId)
      .single();
    const offer = data as unknown as {
      id: string;
      source_variant_id: string;
      source_url: string | null;
    } | null;
    if (error || !offer?.source_url)
      throw new Error('Observation offer unavailable');
    await this.observe({
      offerId: offer.id,
      variantId: offer.source_variant_id,
      url: offer.source_url,
      eventId,
    });
  }

  /** Internal job only: caller must resolve the offer and URL from trusted catalog data. */
  async observe(job: ObservationJob): Promise<void> {
    let stockStatus: 'unknown' | 'in_stock' | 'out_of_stock' = 'unknown';
    let priceMinor: number | null = null;
    const observedAt = new Date().toISOString();
    try {
      const response = await fetch(job.url, {
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error('Retailer request failed');
      const payload: unknown = await response.json();
      const variants = (payload as { variants?: unknown } | null)?.variants;
      if (Array.isArray(variants)) {
        const variant = variants.find((entry: unknown) => {
          if (!entry || typeof entry !== 'object') return false;
          const id = (entry as { id?: unknown }).id;
          return (
            (typeof id === 'string' ||
              (typeof id === 'number' && Number.isSafeInteger(id))) &&
            String(id) === job.variantId
          );
        }) as { available?: unknown; price?: unknown } | undefined;
        if (typeof variant?.available === 'boolean') {
          stockStatus = variant.available ? 'in_stock' : 'out_of_stock';
          priceMinor = priceInMinorUnits(variant.price);
        }
      }
    } catch {
      // Unknown is not evidence of an out-of-stock transition.
    }
    const { error } = await this.supabase.admin
      .from('alert_observations')
      .upsert(
        {
          offer_id: job.offerId,
          source_event_id: job.eventId,
          observed_at: observedAt,
          stock_status: stockStatus,
          price_minor: priceMinor,
          currency: priceMinor === null ? null : 'USD',
        },
        { onConflict: 'offer_id,source_event_id', ignoreDuplicates: true },
      );
    if (error) throw new Error('Observation storage failed');
  }
}
