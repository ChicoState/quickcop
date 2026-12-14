import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { UpdateNotificationDto } from './dto';

type NotificationRow = {
  id: string;
  kind: 'price_change' | 'restock';
  name: string;
  retailer: string;
  previous_price: string;
  current_price: string;
  target_price: string;
  enabled: boolean;
  created_at: string;
};

type ProductAlertRow = {
  id: string;
  product_id: string;
  enabled: boolean;
  threshold_percent: number;
};

type ProductRow = { id: string; name: string; store: string | null };
type PriceEventRow = {
  id: number | string;
  alert_id: string;
  observation_id: number | string;
  price_minor: number | string;
  baseline_minor: number | string;
  created_at: string;
};

const NOTIFICATION_COLUMNS =
  'id, kind, name, retailer, previous_price, current_price, target_price, enabled, created_at';

const toNotification = (row: NotificationRow) => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  retailer: row.retailer,
  previousPrice: row.previous_price,
  currentPrice: row.current_price,
  targetPrice: row.target_price,
  enabled: row.enabled,
  createdAt: row.created_at,
});

const formatUsd = (minor: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(minor / 100);

@Injectable()
export class NotificationsService {
  constructor(private readonly supabase: SupabaseService) {}

  private get db() {
    return this.supabase.admin;
  }

  async list(userId: string) {
    const { data, error } = await this.db
      .from('notifications')
      .select(NOTIFICATION_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error || !data) throw new InternalServerErrorException();
    const notifications = (data as NotificationRow[]).map(toNotification);

    const { data: alertData, error: alertsError } = await this.db
      .from('product_alerts')
      .select('id, product_id, enabled, threshold_percent')
      .eq('user_id', userId)
      .eq('alert_type', 'price_drop')
      .limit(100);
    if (alertsError || !alertData) throw new InternalServerErrorException();
    const alerts = alertData as ProductAlertRow[];
    if (alerts.length === 0) return notifications;

    const alertById = new Map(alerts.map((alert) => [alert.id, alert]));
    const alertIds = alerts.map((alert) => alert.id);
    const productIds = [...new Set(alerts.map((alert) => alert.product_id))];
    const [
      { data: productData, error: productsError },
      { data: eventData, error: eventsError },
    ] = await Promise.all([
      this.db.from('products').select('id, name, store').in('id', productIds),
      this.db
        .from('product_alert_events')
        .select(
          'id, alert_id, observation_id, price_minor, baseline_minor, created_at',
        )
        .in('alert_id', alertIds)
        .eq('kind', 'price_drop')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);
    if (productsError || eventsError || !productData || !eventData)
      throw new InternalServerErrorException();

    const products = productData as ProductRow[];
    const productById = new Map(
      products.map((product) => [product.id, product]),
    );
    const events = eventData as PriceEventRow[];
    if (events.length === 0) return notifications;

    const observationIds = [
      ...new Set(events.map((event) => String(event.observation_id))),
    ];
    const { data: observationData, error: observationsError } = await this.db
      .from('alert_observations')
      .select('id, offer_id')
      .in('id', observationIds);
    if (observationsError || !observationData)
      throw new InternalServerErrorException();
    const observations = observationData as Array<{
      id: number | string;
      offer_id: string;
    }>;
    const offerIds = [...new Set(observations.map((row) => row.offer_id))];
    const { data: offerData, error: offersError } = await this.db
      .from('alert_store_offers')
      .select('id, store_id')
      .in('id', offerIds);
    if (offersError || !offerData) throw new InternalServerErrorException();
    const offers = offerData as Array<{ id: string; store_id: string }>;
    const storeIds = [...new Set(offers.map((offer) => offer.store_id))];
    const { data: storeData, error: storesError } = await this.db
      .from('alert_stores')
      .select('id, name')
      .in('id', storeIds);
    if (storesError || !storeData) throw new InternalServerErrorException();
    const storeById = new Map(
      (storeData as Array<{ id: string; name: string }>).map((store) => [
        store.id,
        store.name,
      ]),
    );
    const offerById = new Map(offers.map((offer) => [offer.id, offer]));
    const offerByObservationId = new Map(
      observations.map((observation) => [
        String(observation.id),
        offerById.get(observation.offer_id),
      ]),
    );

    const priceNotifications = events.flatMap((event) => {
      const alert = alertById.get(event.alert_id);
      const product = alert && productById.get(alert.product_id);
      if (!alert || !product) return [];
      const baselineMinor = Number(event.baseline_minor);
      const priceMinor = Number(event.price_minor);
      const offer = offerByObservationId.get(String(event.observation_id));
      return [
        {
          id: `price-event-${event.id}`,
          canToggle: false,
          kind: 'price_change' as const,
          name: product.name,
          retailer:
            (offer && storeById.get(offer.store_id)) || product.store || '',
          previousPrice: formatUsd(baselineMinor),
          currentPrice: formatUsd(priceMinor),
          targetPrice: formatUsd(
            Math.round((baselineMinor * (100 - alert.threshold_percent)) / 100),
          ),
          enabled: alert.enabled,
          createdAt: event.created_at,
        },
      ];
    });

    return [...notifications, ...priceNotifications]
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, 100);
  }

  async update(userId: string, id: string, dto: UpdateNotificationDto) {
    const { data, error } = await this.db
      .from('notifications')
      .update({ enabled: dto.enabled })
      .eq('id', id)
      .eq('user_id', userId)
      .select(NOTIFICATION_COLUMNS)
      .maybeSingle();

    if (error) throw new InternalServerErrorException();
    if (!data) throw new NotFoundException();
    return toNotification(data as NotificationRow);
  }
}
