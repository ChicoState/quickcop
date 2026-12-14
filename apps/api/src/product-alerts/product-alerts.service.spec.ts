import {
  ConflictException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ProductAlertsService } from './product-alerts.service';

describe('ProductAlertsService', () => {
  it('looks up eligible stores for the authenticated user and product', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: [{ id: 'store', name: 'Store' }],
      error: null,
    });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await expect(
      service.listEligibleStores('owner', 'product'),
    ).resolves.toEqual([{ id: 'store', name: 'Store' }]);
    expect(rpc).toHaveBeenCalledWith('eligible_alert_stores', {
      p_user_id: 'owner',
      p_product_id: 'product',
    });
  });
  const previousFlag = process.env.PRODUCT_ALERTS_ENABLED;
  beforeEach(() => {
    process.env.PRODUCT_ALERTS_ENABLED = 'true';
  });
  afterAll(() => {
    if (previousFlag === undefined) delete process.env.PRODUCT_ALERTS_ENABLED;
    else process.env.PRODUCT_ALERTS_ENABLED = previousFlag;
  });

  it('requests confirmation when the database finds an eligible store already in stock', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'P0001',
        message: 'Confirmation required for currently in-stock product',
      },
    });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await expect(
      service.createRestockAlert('owner', {
        productId: 'product',
        channels: ['push'],
        confirmInStock: false,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('uses the signed-in owner and saves a selected store', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValue({ data: { id: 'alert' }, error: null });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await service.createRestockAlert('owner', {
      productId: 'product',
      channels: ['email'],
      storeIds: ['store'],
      confirmInStock: true,
    });
    expect(rpc).toHaveBeenCalledWith('create_restock_alert', {
      p_user_id: 'owner',
      p_product_id: 'product',
      p_store_ids: ['store'],
      p_channels: ['email'],
      p_confirm_in_stock: true,
    });
  });

  it('does not create alerts while the unfinished delivery pipeline is disabled', async () => {
    delete process.env.PRODUCT_ALERTS_ENABLED;
    const rpc = jest.fn();
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await expect(
      service.createPriceAlert('owner', {
        productId: 'product',
        thresholdPercent: 20,
        channels: ['push'],
      }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(rpc).not.toHaveBeenCalled();
  });
  it('creates a price alert for the authenticated owner using the database baseline operation', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: { id: 'alert', baseline_minor: 1234 },
      error: null,
    });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    const result = await service.createPriceAlert('owner', {
      productId: 'product',
      thresholdPercent: 20,
      channels: ['push'],
    });
    expect(result).toEqual({ id: 'alert', baseline_minor: 1234 });
    expect(rpc).toHaveBeenCalledWith('create_price_alert', {
      p_user_id: 'owner',
      p_product_id: 'product',
      p_threshold_percent: 20,
      p_channels: ['push'],
    });
  });

  it('does not expose database errors', async () => {
    const service = new ProductAlertsService({
      admin: {
        rpc: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'private detail' },
        }),
      },
    } as never);
    await expect(
      service.createPriceAlert('owner', {
        productId: 'product',
        thresholdPercent: 20,
        channels: ['push'],
      }),
    ).rejects.toThrow(InternalServerErrorException);
  });
  it('changes only the signed-in owner’s alert enabled state', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await service.setEnabled('owner', 'alert', false);
    expect(rpc).toHaveBeenCalledWith('set_product_alert_enabled', {
      p_user_id: 'owner',
      p_alert_id: 'alert',
      p_enabled: false,
    });
  });
  it('resets the authenticated owner baseline through the database', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValue({ data: { baseline_minor: 1000 }, error: null });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await expect(service.resetBaseline('owner', 'alert')).resolves.toEqual({
      baseline_minor: 1000,
    });
    expect(rpc).toHaveBeenCalledWith('reset_product_alert_baseline', {
      p_user_id: 'owner',
      p_alert_id: 'alert',
    });
  });
  it('edits the signed-in owner price settings', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await service.updatePrice('owner', 'alert', {
      thresholdPercent: 15,
      channels: ['email'],
    });
    expect(rpc).toHaveBeenCalledWith('update_price_alert', {
      p_user_id: 'owner',
      p_alert_id: 'alert',
      p_threshold_percent: 15,
      p_channels: ['email'],
    });
  });
  it('updates restock settings for the authenticated owner', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await service.updateRestock('owner', 'alert', {
      storeIds: ['store'],
      channels: ['push'],
    });
    expect(rpc).toHaveBeenCalledWith('update_restock_alert', {
      p_user_id: 'owner',
      p_alert_id: 'alert',
      p_store_ids: ['store'],
      p_channels: ['push'],
    });
  });
  it('lists store exclusion status for the authenticated owner', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: [{ id: 'store', name: 'Shop', excluded: true }],
      error: null,
    });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await expect(service.listStores('owner')).resolves.toEqual([
      { id: 'store', name: 'Shop', excluded: true },
    ]);
    expect(rpc).toHaveBeenCalledWith('list_alert_stores', {
      p_user_id: 'owner',
    });
  });
  it('updates a store exclusion for the authenticated owner', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    await service.setStoreExcluded('owner', 'store', true);
    expect(rpc).toHaveBeenCalledWith('set_alert_store_excluded', {
      p_user_id: 'owner',
      p_store_id: 'store',
      p_excluded: true,
    });
  });
  it('returns a bounded store page and a continuation cursor', async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({
      id: String(i),
      name: `Store ${i}`,
      excluded: false,
    }));
    const rpc = jest.fn().mockResolvedValue({ data: rows, error: null });
    const service = new ProductAlertsService({ admin: { rpc } } as never);
    expect(await service.listStoresPage('owner', null)).toEqual({
      items: rows.slice(0, 100),
      nextCursor: '99',
    });
    expect(rpc).toHaveBeenCalledWith('list_alert_stores_page', {
      p_user_id: 'owner',
      p_after: null,
    });
  });
  it('pages alerts for the owner using the ID cursor', async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ id: String(i) }));
    const query = {
      select: jest.fn(),
      eq: jest.fn(),
      gt: jest.fn(),
      order: jest.fn(),
      limit: jest.fn(),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.gt.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.limit.mockResolvedValue({ data: rows, error: null });
    const service = new ProductAlertsService({
      admin: { from: jest.fn().mockReturnValue(query) },
    } as never);
    expect(await service.listPage('owner', 'cursor')).toEqual({
      items: rows.slice(0, 100),
      nextCursor: '99',
    });
    expect(query.eq).toHaveBeenCalledWith('user_id', 'owner');
    expect(query.gt).toHaveBeenCalledWith('id', 'cursor');
    expect(query.limit).toHaveBeenCalledWith(101);
  });
});
