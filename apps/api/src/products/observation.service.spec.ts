import { ObservationService } from './observation.service';

describe('ObservationService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('does not interpret an ambiguous numeric Shopify price as dollars', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const service = new ObservationService({
      admin: { from: () => ({ upsert }) },
    } as never);
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          variants: [{ id: 2, available: true, price: 1234 }],
        }),
      ),
    );
    await service.observe({
      offerId: 'offer',
      variantId: '2',
      url: 'https://example.com/product.js',
      eventId: 'event',
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        stock_status: 'in_stock',
        price_minor: null,
        currency: null,
      }),
      expect.anything(),
    );
  });

  it('loads the configured offer and checks its selected catalog variant', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const single = jest.fn().mockResolvedValue({
      data: {
        id: 'offer',
        source_variant_id: '2',
        source_url: 'https://example.com/product.js',
      },
      error: null,
    });
    const service = new ObservationService({
      admin: {
        from: (table: string) =>
          table === 'alert_store_offers'
            ? { select: () => ({ eq: () => ({ single }) }) }
            : { upsert },
      },
    } as never);
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          variants: [{ id: 2, available: true, price: '12.34' }],
        }),
      ),
    );
    await service.observeOffer('offer', 'event');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        offer_id: 'offer',
        stock_status: 'in_stock',
        price_minor: 1234,
      }),
      expect.anything(),
    );
  });

  it('records the exact configured variant, not the first variant', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const service = new ObservationService({
      admin: { from: () => ({ upsert }) },
    } as never);
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          variants: [
            { id: 1, available: false, price: '9.99' },
            { id: 2, available: true, price: '12.34' },
          ],
        }),
      ),
    );
    await service.observe({
      offerId: 'offer',
      variantId: '2',
      url: 'https://example.com/product.js',
      eventId: 'event',
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        offer_id: 'offer',
        source_event_id: 'event',
        stock_status: 'in_stock',
        price_minor: 1234,
        currency: 'USD',
      }),
      { onConflict: 'offer_id,source_event_id', ignoreDuplicates: true },
    );
  });

  it('records unknown on a failed request, without fabricating stock or price', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const service = new ObservationService({
      admin: { from: () => ({ upsert }) },
    } as never);
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network'));
    await service.observe({
      offerId: 'offer',
      variantId: '2',
      url: 'https://example.com/product.js',
      eventId: 'event',
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        stock_status: 'unknown',
        price_minor: null,
        currency: null,
      }),
      expect.anything(),
    );
  });

  it('propagates storage failure so callers can retry with the same event id', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: { code: 'failure' } });
    const service = new ObservationService({
      admin: { from: () => ({ upsert }) },
    } as never);
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network'));
    await expect(
      service.observe({
        offerId: 'offer',
        variantId: '2',
        url: 'https://example.com/product.js',
        eventId: 'event',
      }),
    ).rejects.toThrow('Observation storage failed');
  });
});
