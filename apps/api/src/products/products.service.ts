import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import type { ShopifyProductResponse } from './shopify-product.types';

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  store: string;
  shopify_url: string;
};

type StockRow = {
  product_slug: string;
  available: boolean | null;
  price: string;
  image_url: string | null;
  checked_at: string | null;
};

type StockClaim = ProductRow & { claim_id: string };

type TrackedProduct = {
  catalogId: string;
  id: string;
  name: string;
  store: string;
  shopifyUrl: string;
};

export type ProductStockDto = {
  catalogId: string;
  id: string;
  name: string;
  store: string;
  price: string;
  available: boolean | null;
  stockStatus: 'in_stock' | 'out_of_stock' | 'unknown';
  imageUrl: string | null;
  checkedAt: string | null;
  watched?: boolean;
};

const FETCH_TIMEOUT_MS = 8_000;

function formatPrice(value: string | number): string {
  // Shopify Ajax prices are integer cents. Some feeds return decimal dollars as strings.
  const amount =
    typeof value === 'string' ? Number.parseFloat(value) : value / 100;
  return Number.isFinite(amount) ? `$${amount.toFixed(2)}` : '';
}

function normalizeImageUrl(src: string | null): string | null {
  if (!src) return null;
  return src.startsWith('//') ? `https:${src}` : src;
}

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(private readonly supabase: SupabaseService) {}

  private get db() {
    return this.supabase.admin;
  }

  async listForUser(
    userId: string,
    watchedOnly = false,
  ): Promise<ProductStockDto[]> {
    const [tracked, watches, snapshots] = await Promise.all([
      this.listTrackedProducts(),
      this.db
        .from('product_watches')
        .select('product_slug')
        .eq('user_id', userId),
      this.db
        .from('product_stock_checks')
        .select('product_slug, available, price, image_url, checked_at'),
    ]);
    if (watches.error || snapshots.error) {
      const missingWatchSchema = [watches.error, snapshots.error].every(
        (error) => !error || error.code === 'PGRST205',
      );
      if (!watchedOnly && missingWatchSchema) {
        return Promise.all(tracked.map((product) => this.fetchStock(product)));
      }
      throw new InternalServerErrorException();
    }

    const watchedIds = new Set(watches.data.map((watch) => watch.product_slug));
    const stock = new Map(
      (snapshots.data as StockRow[]).map((row) => [row.product_slug, row]),
    );
    return Promise.all(
      tracked
        .filter((product) => !watchedOnly || watchedIds.has(product.id))
        .map(async (product) => {
          const watched = watchedIds.has(product.id);
          const snapshot = stock.get(product.id);
          const recent =
            snapshot?.checked_at &&
            Date.now() - Date.parse(snapshot.checked_at) < 30_000;
          if (!watched && !recent)
            return { ...(await this.fetchStock(product)), watched };

          return {
            catalogId: product.catalogId,
            id: product.id,
            name: product.name,
            store: product.store,
            price: snapshot?.price ?? '',
            available: recent ? (snapshot?.available ?? null) : null,
            stockStatus:
              !recent || snapshot?.available == null
                ? 'unknown'
                : snapshot.available
                  ? 'in_stock'
                  : 'out_of_stock',
            imageUrl: snapshot?.image_url ?? null,
            checkedAt: snapshot?.checked_at ?? null,
            watched,
          };
        }),
    );
  }

  async setWatched(userId: string, slug: string, watched: boolean) {
    if (watched) {
      const { error } = await this.db
        .from('product_watches')
        .upsert(
          { user_id: userId, product_slug: slug },
          { onConflict: 'user_id,product_slug', ignoreDuplicates: true },
        );
      if (error?.code === '23503') throw new NotFoundException();
      if (error) throw new InternalServerErrorException();
      return;
    }

    const { error } = await this.db
      .from('product_watches')
      .delete()
      .eq('user_id', userId)
      .eq('product_slug', slug);
    if (error) throw new InternalServerErrorException();
  }

  async checkWatchedStock() {
    const { data, error } = await this.db.rpc('claim_watched_product_checks');
    if (error) throw new InternalServerErrorException();

    const checks = await Promise.allSettled(
      (data as StockClaim[]).map(async (claim) => {
        const stock = await this.fetchStock(this.toTrackedProduct(claim));
        const result = await this.db.rpc('complete_watched_product_check', {
          p_slug: claim.slug,
          p_claim: claim.claim_id,
          p_available: stock.available,
          p_price: stock.price,
          p_image_url: stock.imageUrl,
        });
        if (result.error) throw new InternalServerErrorException();
      }),
    );
    if (checks.some((check) => check.status === 'rejected')) {
      throw new InternalServerErrorException();
    }
  }

  async getStock(slug: string): Promise<ProductStockDto> {
    const tracked = await this.listTrackedProducts();
    const product = tracked.find((p) => p.id === slug);
    if (!product) throw new NotFoundException();
    return this.fetchStock(product);
  }

  private async listTrackedProducts(): Promise<TrackedProduct[]> {
    const { data, error } = await this.db
      .from('products')
      .select('id, slug, name, store, shopify_url')
      .order('created_at', { ascending: true });

    if (error) throw new InternalServerErrorException();

    return (data as ProductRow[]).map((row) => this.toTrackedProduct(row));
  }

  private toTrackedProduct(row: ProductRow): TrackedProduct {
    return {
      catalogId: row.id,
      id: row.slug,
      name: row.name,
      store: row.store,
      shopifyUrl: row.shopify_url,
    };
  }

  private async fetchStock(product: TrackedProduct): Promise<ProductStockDto> {
    try {
      const res = await fetch(product.shopifyUrl, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Shopify responded ${res.status}`);

      const data = (await res.json()) as ShopifyProductResponse;
      const variant =
        data.variants?.find((entry) => entry.available) ?? data.variants?.[0];

      const available = variant ? variant.available : data.available;
      if (typeof available !== 'boolean')
        throw new Error('Invalid availability');

      return {
        catalogId: product.catalogId,
        id: product.id,
        name: product.name,
        store: product.store,
        price: formatPrice(variant?.price ?? data.price),
        available: available === true,
        stockStatus:
          typeof available !== 'boolean'
            ? 'unknown'
            : available
              ? 'in_stock'
              : 'out_of_stock',
        imageUrl: normalizeImageUrl(data.featured_image),
        checkedAt: new Date().toISOString(),
      };
    } catch {
      this.logger.warn(`Stock check failed for ${product.id}`);
      return {
        catalogId: product.catalogId,
        id: product.id,
        name: product.name,
        store: product.store,
        price: '',
        available: null,
        stockStatus: 'unknown',
        imageUrl: null,
        checkedAt: new Date().toISOString(),
      };
    }
  }
}
