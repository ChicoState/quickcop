import { ProductsService } from './products.service';

describe('ProductsService', () => {
  it('keeps catalog IDs and stock state when returning a watched snapshot', async () => {
    const product = {
      id: 'catalog-id',
      slug: 'poster',
      name: 'Poster',
      store: 'Shop',
      shopify_url: 'https://example.com/product.js',
    };
    const from = jest.fn((table: string) => {
      if (table === 'products')
        return {
          select: () => ({
            order: async () => ({ data: [product], error: null }),
          }),
        };
      if (table === 'product_watches')
        return {
          select: () => ({
            eq: async () => ({
              data: [{ product_slug: 'poster' }],
              error: null,
            }),
          }),
        };
      return {
        select: async () => ({
          data: [
            {
              product_slug: 'poster',
              available: true,
              price: '$10.00',
              image_url: null,
              checked_at: new Date().toISOString(),
            },
          ],
          error: null,
        }),
      };
    });
    const service = new ProductsService({ admin: { from } } as never);
    await expect(service.listForUser('user', true)).resolves.toEqual([
      expect.objectContaining({
        catalogId: 'catalog-id',
        available: true,
        stockStatus: 'in_stock',
        watched: true,
      }),
    ]);
  });

  it('preserves the catalog ID and reports unknown stock when a retailer fails', async () => {
    const from = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({
          data: [
            {
              id: 'catalog-id',
              slug: 'poster',
              name: 'Poster',
              store: 'Shop',
              shopify_url: 'https://example.com/product.js',
            },
          ],
          error: null,
        }),
      }),
    });
    const service = new ProductsService({ admin: { from } } as never);
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new Error('unavailable'));
    try {
      await expect(service.getStock('poster')).resolves.toMatchObject({
        catalogId: 'catalog-id',
        available: null,
        stockStatus: 'unknown',
      });
    } finally {
      fetchMock.mockRestore();
    }
  });
  it.each([
    {
      title: 'converts the sold-out Pokémon poster price from cents',
      price: 3000,
      variants: [{ id: 1, available: false, price: 3000 }],
      expected: { available: false, price: '$30.00' },
    },
    {
      title: 'uses an available size even when the first size is sold out',
      price: 10900,
      variants: [
        { id: 1, available: false, price: 10900 },
        { id: 2, available: true, price: 12950 },
      ],
      expected: { available: true, price: '$129.50' },
    },
    {
      title: 'converts the product price when there are no variants',
      price: 1999,
      variants: [],
      expected: { available: true, price: '$19.99' },
    },
  ])('$title', async ({ price, variants, expected }) => {
    const from = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({
          data: [
            {
              slug: 'product',
              name: 'Product',
              store: 'Shop of Magic',
              shopify_url: 'https://example.com/product.js',
            },
          ],
          error: null,
        }),
      }),
    });
    const service = new ProductsService({ admin: { from } } as never);
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      Response.json({
        available: expected.available,
        featured_image: null,
        price,
        variants,
      }),
    );

    try {
      await expect(service.getStock('product')).resolves.toMatchObject(
        expected,
      );
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('preserves Shopify decimal-string prices', async () => {
    const from = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({
          data: [
            {
              slug: 'poster',
              id: 'catalog-id',
              name: 'Poster',
              store: 'Shop of Magic',
              shopify_url: 'https://example.com/product.js',
            },
          ],
          error: null,
        }),
      }),
    });
    const service = new ProductsService({ admin: { from } } as never);
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          available: true,
          featured_image: null,
          price: '29.99',
          variants: [],
        }),
        { status: 200 },
      ),
    );

    await expect(service.getStock('poster')).resolves.toMatchObject({
      price: '$29.99',
    });

    fetchMock.mockRestore();
  });

  it('includes the price when the Shopify variant is out of stock', async () => {
    const from = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({
          data: [
            {
              slug: 'poster',
              name: 'Poster',
              store: 'Shop of Magic',
              shopify_url: 'https://example.com/product.js',
            },
          ],
          error: null,
        }),
      }),
    });
    const service = new ProductsService({ admin: { from } } as never);
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          available: false,
          featured_image: null,
          price: '29.99',
          variants: [{ id: 1, available: false, price: '29.99' }],
        }),
        { status: 200 },
      ),
    );

    await expect(service.getStock('poster')).resolves.toMatchObject({
      available: false,
      price: '$29.99',
    });

    fetchMock.mockRestore();
  });

  it('stores unknown availability when a claimed retailer request fails', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            slug: 'poster',
            name: 'Poster',
            store: 'Shop of Magic',
            shopify_url: 'https://example.com/product.js',
            claim_id: 'claim',
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ error: null });
    const service = new ProductsService({ admin: { rpc } } as never);
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 503 }));

    try {
      await service.checkWatchedStock();
      expect(rpc).toHaveBeenCalledWith('complete_watched_product_check', {
        p_slug: 'poster',
        p_claim: 'claim',
        p_available: null,
        p_price: '',
        p_image_url: null,
      });
    } finally {
      fetchMock.mockRestore();
    }
  });
});
