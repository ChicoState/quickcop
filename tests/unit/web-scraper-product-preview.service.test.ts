import { describe, expect, it, jest } from "@jest/globals";
import type { LookupAddress, LookupAllOptions } from "node:dns";
import { lookup } from "node:dns/promises";

import {
  WebScraperProductPreviewError,
  WebScraperProductPreviewService,
} from "../../apps/webScraper-api/src/web-scraper-product-preview/web-scraper-product-preview.service";

jest.mock("node:dns/promises", () => ({ lookup: jest.fn() }));

describe("WebScraperProductPreviewService", () => {
  it("uses a dedicated dispatcher for a validated HTTPS destination", async () => {
    const resolve =
      jest.mocked<
        (
          hostname: string,
          options: LookupAllOptions,
        ) => Promise<LookupAddress[]>
      >(lookup);
    resolve.mockResolvedValue([{ address: "93.184.215.14", family: 4 }]);
    const fetch = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => productPageResponse());
    try {
      const service = new WebScraperProductPreviewService();

      await expect(
        service.preview("https://store.example/widget"),
      ).resolves.toMatchObject({ name: "Widget" });
      expect(resolve).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledWith(
        expect.any(URL),
        expect.objectContaining({ dispatcher: expect.any(Object) }),
      );
    } finally {
      fetch.mockRestore();
      resolve.mockReset();
    }
  });

  it("bounds the total time across multiple retailer redirects", async () => {
    jest.useFakeTimers();
    try {
      const fetcher = jest.fn(async (url: URL, signal: AbortSignal) => {
        await new Promise((resolve) => setTimeout(resolve, 4_000));
        expect(url.protocol).toBe("https:");
        signal.throwIfAborted();
        return new Response(null, {
          status: 302,
          headers: { location: "/product" },
        });
      });
      const service = new WebScraperProductPreviewService(
        fetcher,
        async (url) => new URL(url),
      );
      const result = expect(
        service.preview("https://store.example/widget"),
      ).rejects.toMatchObject({ code: "FETCH_TIMEOUT" });

      await jest.advanceTimersByTimeAsync(8_000);
      await result;
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(fetcher.mock.calls[0][1].aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("returns a product name and current price from JSON-LD metadata", async () => {
    const service = createService(async () => productPageResponse());

    await expect(
      service.preview("https://store.example/products/widget"),
    ).resolves.toEqual({
      name: "Widget",
      priceCents: 2499,
      currency: "USD",
      sourceUrl: "https://store.example/products/widget",
      images: ["https://store.example/images/widget.jpg"],
    });
  });

  it("rejects a non-HTTPS link before fetching it", async () => {
    const service = new WebScraperProductPreviewService(async () =>
      productPageResponse(),
    );

    await expect(
      service.preview("http://store.example/products/widget"),
    ).rejects.toMatchObject({
      code: "INVALID_URL",
    } satisfies Partial<WebScraperProductPreviewError>);
  });

  it("returns PRODUCT_NOT_FOUND when product metadata has no price", async () => {
    const service = createService(async () =>
      htmlResponse(`
      <script type="application/ld+json">
        { "@type": "Product", "name": "Widget", "image": "/images/widget.jpg" }
      </script>
    `),
    );

    await expect(
      service.preview("https://store.example/products/widget"),
    ).rejects.toMatchObject({
      code: "PRODUCT_NOT_FOUND",
    } satisfies Partial<WebScraperProductPreviewError>);
  });

  it("finds a product nested inside a JSON-LD product group", async () => {
    const service = createService(async () =>
      htmlResponse(`
      <script type="application/ld+json">
        {
          "@type": "ProductGroup",
          "hasVariant": [{
            "@type": "Product",
            "name": "Example Team Performance Jersey",
            "image": "/images/jersey.jpg",
            "offers": { "price": 150, "priceCurrency": "USD" }
          }]
        }
      </script>
    `),
    );

    await expect(
      service.preview("https://store.example/products/jersey"),
    ).resolves.toMatchObject({
      name: "Example Team Performance Jersey",
      priceCents: 15000,
      currency: "USD",
      images: ["https://store.example/images/jersey.jpg"],
    });
  });

  it.each([
    { price: 150, currency: "USD", agrees: true },
    { price: 160, currency: "USD", agrees: false },
    { price: 150, currency: "CAD", agrees: false },
  ])(
    "handles grouped sizes with a second offer of $price $currency",
    async ({ price, currency, agrees }) => {
      const productUrl = "https://store.example/products/jersey/BLUE-01";
      const service = createService(async () =>
        htmlResponse(`
        <meta property="og:title" content="Football Jersey" />
        <script type="application/ld+json">
          [{"@type":"ProductGroup","name":"Football Jersey",
            "url":"https://store.example/products/jersey",
            "hasVariant":[
              {"@type":"Product","@id":"${productUrl}#size-S","name":"Football Jersey - Size S",
               "offers":{"url":"${productUrl}","price":150,"priceCurrency":"USD"}},
              {"@type":"Product","@id":"${productUrl}#size-M","name":"Football Jersey - Size M",
               "offers":{"url":"${productUrl}","price":${price},"priceCurrency":"${currency}"}}
            ]}]
        </script>
      `),
      );

      const preview = service.preview(productUrl);
      if (agrees) {
        await expect(preview).resolves.toMatchObject({
          name: "Football Jersey",
          priceCents: 15000,
          currency: "USD",
          sourceUrl: productUrl,
        });
      } else {
        await expect(preview).rejects.toMatchObject({
          code: "PRODUCT_NOT_FOUND",
        });
      }
    },
  );

  it("reads embedded product data from a product page's JSON payload", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <script type="application/json">
          [{
            "item_id": "WIDGET-123",
            "item_name": "Example Performance Widget",
            "price": "628.95",
            "currency": "USD",
            "image": "https://cdn.example/widget.jpg"
          }]
        </script>
      `),
    );

    await expect(
      service.preview("https://store.example/parts/widget-123"),
    ).resolves.toEqual({
      name: "Example Performance Widget",
      priceCents: 62895,
      currency: "USD",
      sourceUrl: "https://store.example/parts/widget-123",
      images: ["https://cdn.example/widget.jpg"],
    });
  });

  it("reads standard product metadata when JSON-LD is unavailable", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <html>
          <head>
            <meta property="og:title" content="Performance Widget &amp; Kit" />
            <meta property="og:image" content="/images/widget.jpg" />
            <meta property="product:price:amount" content="$1,299.99" />
            <meta property="product:price:currency" content="USD" />
          </head>
        </html>
      `),
    );

    await expect(
      service.preview("https://store.example/parts/widget-123"),
    ).resolves.toEqual({
      name: "Performance Widget & Kit",
      priceCents: 129999,
      currency: "USD",
      sourceUrl: "https://store.example/parts/widget-123",
      images: ["https://store.example/images/widget.jpg"],
    });
  });

  it("preserves literal entity text in a product name after decoding", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <meta property="og:title" content="Widget &amp;quot; &amp;#169;" />
        <meta property="product:price:amount" content="19.99 USD" />
      `),
    );

    await expect(
      service.preview("https://store.example/products/widget"),
    ).resolves.toMatchObject({ name: "Widget &quot; &#169;" });
  });

  it("uses page metadata ahead of unrelated embedded and structured products", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <script type="application/ld+json">
          {"@type":"Product","name":"Hat","url":"/products/hat",
           "offers":{"price":15,"priceCurrency":"USD"}}
        </script>
        <script type="application/json">
          [{"name":"Gloves","price":20,"currency":"USD"}]
        </script>
        <meta property="og:title" content="Jacket" />
        <meta property="product:price:amount" content="75.00 USD" />
      `),
    );

    await expect(
      service.preview("https://store.example/products/jacket"),
    ).resolves.toMatchObject({
      name: "Jacket",
      priceCents: 7500,
      currency: "USD",
    });
  });

  it("selects the structured product linked to the requested page", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <script type="application/ld+json">
          {"@graph":[
            {"@type":"Product","name":"Hat","url":"/products/hat",
             "offers":{"price":15,"priceCurrency":"USD"}},
            {"@type":"Product","name":"Jacket","url":"/products/jacket",
             "offers":{"price":75,"priceCurrency":"USD"}}
          ]}
        </script>
      `),
    );

    await expect(
      service.preview("https://store.example/products/jacket"),
    ).resolves.toMatchObject({ name: "Jacket", priceCents: 7500 });
  });

  it("rejects an embedded product that cannot be matched to the page", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <script type="application/json">[{"name":"Hat","price":15,"currency":"USD"}]</script>
      `),
    );

    await expect(
      service.preview("https://store.example/products/jacket"),
    ).rejects.toMatchObject({ code: "PRODUCT_NOT_FOUND" });
  });

  it("keeps product-identifying query parameters when matching a page URL", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <script type="application/json">
          [{"url":"/product?product_id=1","name":"Hat","price":15,"currency":"USD"},
           {"url":"/product?product_id=2","name":"Jacket","price":75,"currency":"USD"}]
        </script>
      `),
    );

    await expect(
      service.preview(
        "https://store.example/product?product_id=2&utm_source=test",
      ),
    ).resolves.toMatchObject({ name: "Jacket", priceCents: 7500 });
  });

  it("rejects an unlinked structured product with a conflicting page title", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <meta property="og:title" content="Jacket" />
        <script type="application/ld+json">
          {"@type":"Product","name":"Hat","offers":{"price":15,"priceCurrency":"USD"}}
        </script>
      `),
    );

    await expect(
      service.preview("https://store.example/products/jacket"),
    ).rejects.toMatchObject({ code: "PRODUCT_NOT_FOUND" });
  });

  it.each([
    '<meta property="og:title" content="Widget" /><meta property="product:price:amount" content="199.99 CAD" />',
    '<script type="application/ld+json">{"@type":"Product","name":"Widget","offers":{"price":199.99,"priceCurrency":"CAD"}}</script>',
    '<script type="application/json">{"url":"/products/widget","name":"Widget","price":"CAD 199.99","currency":"USD"}</script>',
    '<h1 itemprop="name">Widget</h1><span itemprop="price">€199.99</span>',
    '<meta property="og:title" content="Widget" /><meta property="product:price:amount" content="CA$199.99" />',
  ])(
    "rejects a stated non-USD price across metadata formats (%#)",
    async (html) => {
      const service = createService(async () => htmlResponse(html));

      await expect(
        service.preview("https://store.example/products/widget"),
      ).rejects.toMatchObject({ code: "UNSUPPORTED_CURRENCY" });
    },
  );

  it.each([
    [
      "<html lang='en-US'>",
      "<meta property='og:title' content='Widget' /><meta property='product:price:amount' content='$19.99' />",
    ],
    [
      "<html>",
      "<meta property='og:locale' content='en_US' /><meta property='og:title' content='Widget' /><meta property='product:price:amount' content='19.99' />",
    ],
  ])(
    "defaults an unspecified price to USD for a declared U.S. locale (%#)",
    async (opening, metadata) => {
      const service = createService(async () =>
        htmlResponse(`${opening}${metadata}</html>`),
      );

      await expect(
        service.preview("https://store.example/products/widget"),
      ).resolves.toMatchObject({ priceCents: 1999, currency: "USD" });
    },
  );

  it("accepts a U.S. dollar qualifier when the page has no locale", async () => {
    const service = createService(async () =>
      htmlResponse(
        '<meta property="og:title" content="Widget" /><meta property="product:price:amount" content="US$19.99" />',
      ),
    );

    await expect(
      service.preview("https://store.example/products/widget"),
    ).resolves.toMatchObject({ priceCents: 1999, currency: "USD" });
  });

  it("rejects a bare dollar sign when the page does not declare a U.S. locale", async () => {
    const service = createService(async () =>
      htmlResponse(
        '<meta property="og:title" content="Widget" /><meta property="product:price:amount" content="$19.99" />',
      ),
    );

    await expect(
      service.preview("https://store.example/products/widget"),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_CURRENCY" });
  });

  it("reports a retailer challenge as an unsupported page", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <html>
          <head><title>Pardon Our Interruption</title></head>
          <body>As you were browsing something about your browser made us think you were a bot.</body>
        </html>
      `),
    );

    await expect(
      service.preview("https://store.example/parts/widget-123"),
    ).rejects.toMatchObject({
      code: "UNSUPPORTED_PAGE",
    } satisfies Partial<WebScraperProductPreviewError>);
  });

  it("falls back to Twitter image metadata when product JSON has no image", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <script type="application/ld+json">
          {
            "@type": "Product",
            "name": "Image Metadata Widget",
            "offers": { "price": "10.00", "priceCurrency": "USD" }
          }
        </script>
        <meta name="twitter:image" content="//cdn.example/widget.png" />
      `),
    );

    await expect(
      service.preview("https://store.example/products/widget"),
    ).resolves.toMatchObject({
      images: ["https://cdn.example/widget.png"],
    });
  });
  it("reads price specifications from JSON-LD offers", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <script type="application/ld+json">
          {
            "@type": "Product",
            "name": "Specification Widget",
            "offers": {
              "priceCurrency": "USD",
              "priceSpecification": {
                "price": "39.95"
              }
            }
          }
        </script>
      `),
    );

    await expect(
      service.preview("https://store.example/products/widget"),
    ).resolves.toMatchObject({
      name: "Specification Widget",
      priceCents: 3995,
      currency: "USD",
    });
  });

  it("reads product values from span itemprop microdata", async () => {
    const service = createService(async () =>
      htmlResponse(`
        <h1 itemprop="name">Microdata Widget</h1>
        <span itemprop="price">59.90</span>
        <meta itemprop="priceCurrency" content="USD" />
      `),
    );

    await expect(
      service.preview("https://store.example/products/widget"),
    ).resolves.toMatchObject({
      name: "Microdata Widget",
      priceCents: 5990,
      currency: "USD",
    });
  });

  it("follows a safe product-page redirect", async () => {
    const responses = [
      new Response(null, {
        status: 302,
        headers: { location: "https://store.example/products/widget" },
      }),
      htmlResponse(`
        <script type="application/ld+json">
          {
            "@type": "Product",
            "name": "Redirected Widget",
            "offers": { "price": "12.00", "priceCurrency": "USD" }
          }
        </script>
      `),
    ];
    const service = createService(async () => responses.shift()!);

    await expect(
      service.preview("https://short.example/widget"),
    ).resolves.toMatchObject({
      name: "Redirected Widget",
      priceCents: 1200,
    });
  });
});

function productPageResponse(): Response {
  return htmlResponse(`
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Product",
        "name": "Widget",
        "image": "/images/widget.jpg",
        "offers": { "@type": "Offer", "price": "24.99", "priceCurrency": "USD" }
      }
    </script>
  `);
}

function createService(
  fetcher: (url: URL) => Promise<Response>,
): WebScraperProductPreviewService {
  return new WebScraperProductPreviewService(
    fetcher,
    async (url) => new URL(url),
  );
}

function htmlResponse(html: string): Response {
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
