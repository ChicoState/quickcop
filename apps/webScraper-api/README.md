# QuickCop webScraper-api

This NestJS API accepts a public U.S. product-page link and returns its name and USD price. It prefers JSON-LD linked to the requested page and page-level Open Graph, product meta tags, or microdata. Matching variants from the same product group can share a preview when their prices and currencies agree. Embedded JSON must match the page URL or a product identifier in the URL. A single JSON-LD product without a URL can serve as a fallback when it agrees with any declared page title.

## Run locally

Use Node.js 22.14.0 and install dependencies at the repository root:

```bash
npm ci
npm run webscraper:start
```

The API listens on `http://localhost:3001` by default. Set `WEB_SCRAPER_PORT` in the shell or in an uncommitted `apps/webScraper-api/.env` to change the port for both the API and the terminal demo. If you set it in the shell, use the same value in both terminals. Update `EXPO_PUBLIC_WEB_SCRAPER_URL` in the mobile app to match.

## Watched items

Use the same Supabase project as the mobile app. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the shell or in an uncommitted `apps/webScraper-api/.env` file. Locally, the scraper also accepts the corresponding `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` values when both server variables are unset.

From the repository root, run `supabase start` and `supabase migration up` to apply the watched-items migration to the local Supabase stack.

Watched-item requests require `Authorization: Bearer <access-token>` from the signed-in user. Each account has one watch per product URL. Saving it again updates the product details and target price. The list and alert settings are stored in Supabase.

| Method | Path                 | Effect                                     |
| ------ | -------------------- | ------------------------------------------ |
| GET    | `/watched-items`     | List the signed-in account's watched items |
| POST   | `/watched-items`     | Save a product preview with a target price |
| PATCH  | `/watched-items/:id` | Change an item's `alertEnabled` setting    |
| DELETE | `/watched-items/:id` | Remove a watched item                      |

## Endpoint

`POST /product-previews`

Request body:

```json
{
  "url": "https://www.somewebsite.com"
}
```

Successful response:

```json
{
  "name": "Some Hyped Up Product",
  "priceCents": 15000,
  "currency": "USD",
  "sourceUrl": "https://www.somewebsite.com",
  "images": ["https://cdn.somewebsite.com/products/example.jpg"]
}
```

`priceCents` is an integer, so `$150.00` is returned as `15000`. Successful previews always return `"currency": "USD"`. The scraper checks currency fields and price text for explicit currency. For a price without a currency code or a U.S. dollar qualifier, it uses the U.S. page locale (`og:locale` or the HTML language). Non-USD prices and prices with insufficient currency information return HTTP 422 with `UNSUPPORTED_CURRENCY`.

`images` contains zero or more validated HTTP(S) image URLs discovered from generic product metadata. The API returns URLs rather than embedding or downloading image bytes. Relative URLs are resolved against the submitted product URL, and duplicate or unsupported-protocol URLs are ignored.

Failure responses use this shape:

```json
{
  "error": {
    "code": "PRODUCT_NOT_FOUND",
    "message": "Product name or price was not found."
  }
}
```

Possible error codes are `INVALID_URL`, `UNSAFE_URL`, `FETCH_FAILED`, `FETCH_TIMEOUT`, `UNSUPPORTED_PAGE`, `UNSUPPORTED_CURRENCY`, and `PRODUCT_NOT_FOUND`.

## Terminal demo

Start the API in one terminal:

```bash
npm run webscraper:start
```

In another terminal, run:

```bash
npm run webscraper:demo
```

Paste a product URL at the prompt. The demo prints the product name, formatted price, source URL, and any returned image URLs.

## Limits and safety

The API only fetches public HTTPS links. It follows up to five redirects, revalidating every destination as a public HTTPS URL, and rejects non-HTML responses and pages larger than 1 MB. DNS lookup, redirects, and downloading the page share an eight-second deadline. When the deadline expires, the API returns HTTP 504 with `FETCH_TIMEOUT`. It does not execute JavaScript or bypass site protections. Some sites require JavaScript, block automated requests, or omit product metadata; those pages return an error instead of an unreliable result.

The scraper is intentionally generic: it does not contain retailer-specific selectors. It can read prices formatted as plain numbers, currency-prefixed values such as `$1,299.99`, or values with a trailing ISO currency code. A retailer bot challenge is reported as `UNSUPPORTED_PAGE`; use an approved retailer API or a browser-based integration if that retailer does not expose public product HTML.
