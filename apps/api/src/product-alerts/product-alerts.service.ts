import {
  Injectable,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import {
  CreatePriceAlertDto,
  CreateRestockAlertDto,
  UpdatePriceAlertDto,
  UpdateRestockAlertDto,
} from './dto';

const SAVED_ALERT_COLUMNS =
  'id,product_id,alert_type,enabled,threshold_percent,baseline_minor,channels,created_at,any_store,product_alert_stores(store_id),products(name)';

type SavedAlertRow = {
  id: string;
  product_id: string;
  alert_type: 'price_drop' | 'restock';
  enabled: boolean;
  threshold_percent: number | null;
  baseline_minor: number | null;
  channels: string[];
  created_at: string;
  any_store: boolean;
  product_alert_stores: { store_id: string }[];
  products: { name: string } | null;
};

@Injectable()
export class ProductAlertsService {
  constructor(private readonly supabase: SupabaseService) {}

  async setStoreExcluded(userId: string, storeId: string, excluded: boolean) {
    const { data, error } = await this.supabase.admin.rpc(
      'set_alert_store_excluded',
      { p_user_id: userId, p_store_id: storeId, p_excluded: excluded },
    );
    if (error || typeof data !== 'boolean')
      throw new InternalServerErrorException();
    if (!data) throw new NotFoundException();
  }

  async listStoresPage(userId: string, after: string | null) {
    const { data, error } = await this.supabase.admin.rpc(
      'list_alert_stores_page',
      { p_user_id: userId, p_after: after },
    );
    if (error || !Array.isArray(data)) throw new InternalServerErrorException();
    const items = data.slice(0, 100);
    return {
      items,
      nextCursor: data.length > 100 ? items[items.length - 1].id : null,
    };
  }

  async listStores(userId: string) {
    const { data, error } = await this.supabase.admin.rpc('list_alert_stores', {
      p_user_id: userId,
    });
    if (error || !data) throw new InternalServerErrorException();
    return data;
  }

  async listEligibleStores(userId: string, productId: string) {
    const { data, error } = await this.supabase.admin.rpc(
      'eligible_alert_stores',
      {
        p_user_id: userId,
        p_product_id: productId,
      },
    );
    if (error || !data) throw new InternalServerErrorException();
    return data;
  }

  async createRestockAlert(userId: string, input: CreateRestockAlertDto) {
    if (process.env.PRODUCT_ALERTS_ENABLED !== 'true')
      throw new ServiceUnavailableException(
        'Product alerts are not available yet',
      );
    const { data, error } = await this.supabase.admin.rpc(
      'create_restock_alert',
      {
        p_user_id: userId,
        p_product_id: input.productId,
        p_store_ids: input.storeIds ?? null,
        p_channels: input.channels,
        p_confirm_in_stock: input.confirmInStock,
      },
    );
    if (
      error?.code === 'P0001' &&
      error.message === 'Confirmation required for currently in-stock product'
    ) {
      throw new ConflictException(
        'Product is already in stock; confirm to create a restock alert',
      );
    }
    if (error?.code === '22023')
      throw new BadRequestException('Invalid or unavailable store selection');
    if (error || !data) throw new InternalServerErrorException();
    return data;
  }

  async listPage(userId: string, after: string | null) {
    let query = this.supabase.admin
      .from('product_alerts')
      .select(SAVED_ALERT_COLUMNS)
      .eq('user_id', userId)
      .order('id', { ascending: true });
    if (after !== null) query = query.gt('id', after);
    const { data, error } = await query.limit(101);
    if (error || !data) throw new InternalServerErrorException();
    const rows = data as unknown as SavedAlertRow[];
    const items = rows.slice(0, 100);
    return {
      items,
      nextCursor: rows.length > 100 ? items[items.length - 1].id : null,
    };
  }

  async list(userId: string) {
    const { data, error } = await this.supabase.admin
      .from('product_alerts')
      .select(SAVED_ALERT_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new InternalServerErrorException();
    return data as unknown as SavedAlertRow[];
  }

  async updateRestock(
    userId: string,
    alertId: string,
    input: UpdateRestockAlertDto,
  ) {
    const { data, error } = await this.supabase.admin.rpc(
      'update_restock_alert',
      {
        p_user_id: userId,
        p_alert_id: alertId,
        p_store_ids: input.storeIds ?? null,
        p_channels: input.channels,
      },
    );
    if (error?.code === '22023')
      throw new BadRequestException('Invalid alert settings');
    if (error || typeof data !== 'boolean')
      throw new InternalServerErrorException();
    if (!data) throw new NotFoundException();
  }

  async updatePrice(
    userId: string,
    alertId: string,
    input: UpdatePriceAlertDto,
  ) {
    const { data, error } = await this.supabase.admin.rpc(
      'update_price_alert',
      {
        p_user_id: userId,
        p_alert_id: alertId,
        p_threshold_percent: input.thresholdPercent,
        p_channels: input.channels,
      },
    );
    if (error?.code === '22023')
      throw new BadRequestException('Invalid alert settings');
    if (error || typeof data !== 'boolean')
      throw new InternalServerErrorException();
    if (!data) throw new NotFoundException();
  }

  async resetBaseline(userId: string, alertId: string) {
    const { data, error } = await this.supabase.admin.rpc(
      'reset_product_alert_baseline',
      { p_user_id: userId, p_alert_id: alertId },
    );
    if (error) throw new InternalServerErrorException();
    if (!data) throw new NotFoundException();
    return data;
  }

  async setEnabled(userId: string, alertId: string, enabled: boolean) {
    const { data, error } = await this.supabase.admin.rpc(
      'set_product_alert_enabled',
      {
        p_user_id: userId,
        p_alert_id: alertId,
        p_enabled: enabled,
      },
    );
    if (error || typeof data !== 'boolean')
      throw new InternalServerErrorException();
    if (!data) throw new NotFoundException();
  }

  async remove(userId: string, alertId: string) {
    const { data, error } = await this.supabase.admin
      .from('product_alerts')
      .delete()
      .eq('user_id', userId)
      .eq('id', alertId)
      .select('id')
      .maybeSingle();
    if (error) throw new InternalServerErrorException();
    if (!data) throw new NotFoundException();
  }

  async createPriceAlert(userId: string, input: CreatePriceAlertDto) {
    if (process.env.PRODUCT_ALERTS_ENABLED !== 'true') {
      throw new ServiceUnavailableException(
        'Product alerts are not available yet',
      );
    }
    const { data, error } = await this.supabase.admin.rpc(
      'create_price_alert',
      {
        p_user_id: userId,
        p_product_id: input.productId,
        p_threshold_percent: input.thresholdPercent,
        p_channels: input.channels,
      },
    );
    if (error || !data) throw new InternalServerErrorException();
    return data;
  }
}
