import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parse, IPv6 } from "ipaddr.js";
import { Agent } from "undici";

const MAX_HTML_BYTES = 1_000_000;
const PREVIEW_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 5;

export type WebScraperProductPreview = {
  name: string;
  priceCents: number;
  currency: "USD";
  sourceUrl: string;
  images: string[];
};

export type WebScraperProductPreviewErrorCode =
  | "INVALID_URL"
  | "UNSAFE_URL"
  | "FETCH_FAILED"
  | "FETCH_TIMEOUT"
  | "UNSUPPORTED_PAGE"
  | "UNSUPPORTED_CURRENCY"
  | "PRODUCT_NOT_FOUND";

export class WebScraperProductPreviewError extends Error {
  constructor(readonly code: WebScraperProductPreviewErrorCode) {
    super(code);
  }
}

type Fetcher = (url: URL, signal: AbortSignal) => Promise<Response>;
type UrlValidator = (url: string) => URL | Promise<URL>;
type ProductPrice = { priceCents: number; currency?: "USD" | "non-USD" };
type ProductDetails = ProductPrice & { name: string; images: string[] };
type StructuredProduct = {
  item: Record<string, unknown>;
  group?: Record<string, unknown>;
};

export class WebScraperProductPreviewService {
  constructor(
    private readonly fetcher: Fetcher = fetchProductPage,
    private readonly validateUrl: UrlValidator = assertPublicHttpsUrl,
  ) {}

  async preview(rawUrl: string): Promise<WebScraperProductPreview> {
    const controller = new AbortController();
    const timeoutError = new WebScraperProductPreviewError("FETCH_TIMEOUT");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(timeoutError);
        controller.abort(timeoutError);
      }, PREVIEW_TIMEOUT_MS);
    });
    try {
      return await Promise.race([
        this.previewPage(rawUrl, controller.signal),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async previewPage(
    rawUrl: string,
    signal: AbortSignal,
  ): Promise<WebScraperProductPreview> {
    let url = await this.validateUrl(rawUrl);
    let response: Response;

    for (let redirectCount = 0; ; redirectCount += 1) {
      signal.throwIfAborted();
      response = await this.fetcher(url, signal);
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      discardBody(response);
      if (redirectCount >= MAX_REDIRECTS) {
        throw new WebScraperProductPreviewError("FETCH_FAILED");
      }

      const location = response.headers.get("location");
      if (!location) throw new WebScraperProductPreviewError("FETCH_FAILED");
      url = await this.validateUrl(new URL(location, url).toString());
    }

    if (!response.ok) {
      discardBody(response);
      throw new WebScraperProductPreviewError("FETCH_FAILED");
    }

    if (!response.headers.get("content-type")?.includes("text/html")) {
      discardBody(response);
      throw new WebScraperProductPreviewError("UNSUPPORTED_PAGE");
    }

    const html = await readHtml(response);
    if (isChallengePage(html)) {
      throw new WebScraperProductPreviewError("UNSUPPORTED_PAGE");
    }

    const metadata = readPageMetadata(html);
    const product = findProduct(html, url, metadata);
    if (!product) {
      throw new WebScraperProductPreviewError("PRODUCT_NOT_FOUND");
    }
    if (
      product.currency === "non-USD" ||
      (product.currency === undefined && !hasUsLocale(html, metadata))
    ) {
      throw new WebScraperProductPreviewError("UNSUPPORTED_CURRENCY");
    }

    return {
      name: product.name,
      priceCents: product.priceCents,
      currency: "USD",
      sourceUrl: url.toString(),
      images: product.images,
    };
  }
}

function assertPublicHttpsUrl(rawUrl: string): URL {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    throw new WebScraperProductPreviewError("INVALID_URL");
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !url.hostname
  ) {
    throw new WebScraperProductPreviewError("INVALID_URL");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(hostname) && !isPublicIpAddress(hostname)) {
    throw new WebScraperProductPreviewError("UNSAFE_URL");
  }

  return url;
}

async function fetchProductPage(
  url: URL,
  signal: AbortSignal,
): Promise<Response> {
  const addresses = await resolvePublicAddresses(url.hostname);
  signal.throwIfAborted();

  // Keep the original hostname for TLS while connecting only to addresses
  // from the lookup above. Each redirect gets its own validated addresses.
  const dispatcher = new Agent({
    connect: {
      lookup(_hostname, options, callback) {
        if (options.all) {
          callback(null, addresses);
        } else {
          const { address, family } = addresses[0];
          callback(null, address, family);
        }
      },
    },
  });
  try {
    const options = {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en-US,en;q=0.9",
        "user-agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
      },
      redirect: "manual" as const,
      signal,
      dispatcher,
    };
    return await fetch(url, options);
  } catch {
    throw new WebScraperProductPreviewError("FETCH_FAILED");
  } finally {
    void dispatcher.close().catch(() => {});
  }
}

async function resolvePublicAddresses(
  hostname: string,
): Promise<LookupAddress[]> {
  let addresses: LookupAddress[];
  try {
    addresses = await lookup(hostname.replace(/^\[|\]$/g, ""), { all: true });
  } catch {
    throw new WebScraperProductPreviewError("INVALID_URL");
  }

  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicIpAddress(address))
  ) {
    throw new WebScraperProductPreviewError("UNSAFE_URL");
  }
  return addresses;
}

function discardBody(response: Response): void {
  void response.body?.cancel().catch(() => {});
}

async function readHtml(response: Response): Promise<string> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_HTML_BYTES) {
    discardBody(response);
    throw new WebScraperProductPreviewError("UNSUPPORTED_PAGE");
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new WebScraperProductPreviewError("UNSUPPORTED_PAGE");
  }

  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw new WebScraperProductPreviewError("FETCH_FAILED");
    });
    if (done) break;
    length += value.byteLength;
    if (length > MAX_HTML_BYTES) {
      await reader.cancel();
      throw new WebScraperProductPreviewError("UNSUPPORTED_PAGE");
    }
    chunks.push(value);
  }

  const html = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    html.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(html);
}

function findProduct(
  html: string,
  baseUrl: URL,
  metadata: Map<string, string>,
): ProductDetails | undefined {
  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  const structuredProducts: (StructuredProduct & {
    product: ProductDetails;
  })[] = [];

  for (const script of scripts) {
    for (const entry of flattenJsonLd(parseJson(script[1]))) {
      const product = toProductPreview(entry.item, baseUrl);
      if (product) structuredProducts.push({ ...entry, product });
    }
  }

  const matches = structuredProducts.filter(({ item }) =>
    matchesProductPage(item, baseUrl),
  );
  const pageTitle = metadata.get("product:name") ?? metadata.get("og:title");
  const anonymousProduct =
    structuredProducts.length === 1 &&
    productPageLinks(structuredProducts[0].item).length === 0 &&
    (!pageTitle ||
      pageTitle.trim().toLowerCase() ===
        structuredProducts[0].product.name.toLowerCase())
      ? structuredProducts[0].product
      : undefined;
  const product =
    selectMatchingProduct(matches) ??
    findMetadataProduct(html, metadata) ??
    findMicrodataProduct(html) ??
    findEmbeddedProduct(html, baseUrl) ??
    anonymousProduct;
  if (!product || product.images.length > 0) return product;
  return { ...product, images: findMetadataImages(html, baseUrl) };
}

function selectMatchingProduct(
  matches: (StructuredProduct & { product: ProductDetails })[],
): ProductDetails | undefined {
  const [first, ...siblings] = matches;
  if (!first) return;
  if (siblings.length === 0) return first.product;

  const { group, product } = first;
  const name =
    typeof group?.name === "string" ? decodeHtml(group.name).trim() : "";
  if (
    !name ||
    siblings.some(
      (sibling) =>
        sibling.group !== group ||
        sibling.product.priceCents !== product.priceCents ||
        sibling.product.currency !== product.currency,
    )
  )
    return;

  // A shared product URL may list a separate offer for every size.
  return {
    ...product,
    name,
    images: product.images.filter((image) =>
      siblings.every((sibling) => sibling.product.images.includes(image)),
    ),
  };
}

function findEmbeddedProduct(
  html: string,
  baseUrl: URL,
): ProductDetails | undefined {
  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );

  let matchedProduct: ProductDetails | undefined;
  for (const script of scripts) {
    const data = parseJson(script[1]);
    for (const item of flattenJson(data)) {
      if (!matchesProductPage(item, baseUrl)) continue;
      const product = toEmbeddedProduct(item, baseUrl);
      if (!product) continue;
      if (matchedProduct) return;
      matchedProduct = product;
    }
  }
  return matchedProduct;
}

function productPageLinks(item: Record<string, unknown>): string[] {
  const mainPage = item.mainEntityOfPage;
  return [
    item.url,
    item.productUrl,
    item.canonicalUrl,
    item["@id"],
    isRecord(mainPage) ? (mainPage["@id"] ?? mainPage.url) : mainPage,
  ].filter(
    (value): value is string =>
      typeof value === "string" && /^(?:https?:\/\/|\/)[^\s]/i.test(value),
  );
}

function matchesProductPage(item: Record<string, unknown>, page: URL): boolean {
  const links = productPageLinks(item);
  if (links.length > 0) {
    const pageKey = productPageKey(page);
    return links.some((link) => {
      const candidate = URL.parse(link, page);
      return candidate !== null && productPageKey(candidate) === pageKey;
    });
  }

  const pageIds = new Set([
    page.pathname.split("/").filter(Boolean).at(-1)?.toLowerCase(),
  ]);
  for (const [key, value] of page.searchParams) {
    if (/^(?:product[_-]?id|sku)$/i.test(key)) pageIds.add(value.toLowerCase());
  }
  return [item.productID, item.productId, item.item_id, item.sku].some(
    (id) =>
      (typeof id === "string" || typeof id === "number") &&
      String(id).trim() !== "" &&
      pageIds.has(String(id).trim().toLowerCase()),
  );
}

function productPageKey(url: URL): string {
  const params = new URLSearchParams(url.search);
  for (const name of new Set(params.keys())) {
    if (/^(?:utm_|(?:gclid|fbclid)$)/i.test(name)) params.delete(name);
  }
  params.sort();
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}?${params}`;
}

function* flattenJson(data: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(data)) {
    for (const item of data) yield* flattenJson(item);
    return;
  }
  if (!isRecord(data)) return;

  yield data;
  for (const value of Object.values(data)) yield* flattenJson(value);
}

function toEmbeddedProduct(
  item: Record<string, unknown>,
  baseUrl: URL,
): ProductDetails | undefined {
  const name = item.item_name ?? item.productName ?? item.name;
  if (typeof name !== "string" || name.trim().length === 0) return;

  const price = parseProductPrice(
    item.price ?? item.currentPrice,
    item.currency,
    item.priceCurrency,
  );
  if (!price) return;

  return {
    name: decodeHtml(name).trim(),
    ...price,
    images: extractImages(
      item.image ?? item.imageUrl ?? item.productImage ?? item.thumbnailUrl,
      baseUrl,
    ),
  };
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value.trim());
  } catch {
    return undefined;
  }
}

function* flattenJsonLd(
  data: unknown,
  group?: Record<string, unknown>,
): Generator<StructuredProduct> {
  if (Array.isArray(data)) {
    for (const item of data) yield* flattenJsonLd(item, group);
    return;
  }
  if (!isRecord(data)) return;

  yield { item: data, group };
  yield* flattenJsonLd(data["@graph"]);
  yield* flattenJsonLd(data.mainEntity);
  yield* flattenJsonLd(
    data.hasVariant,
    hasSchemaType(data, "ProductGroup") ? data : undefined,
  );
}

function hasSchemaType(item: Record<string, unknown>, type: string): boolean {
  const types = Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]];
  return types.includes(type);
}

function toProductPreview(
  item: Record<string, unknown>,
  baseUrl: URL,
): ProductDetails | undefined {
  if (
    !hasSchemaType(item, "Product") ||
    typeof item.name !== "string" ||
    !item.name.trim()
  )
    return;

  const offers = Array.isArray(item.offers) ? item.offers : [item.offers];
  for (const offer of offers) {
    if (!isRecord(offer)) continue;
    for (const candidate of flattenJson(offer)) {
      const price = parseProductPrice(
        candidate.price ?? candidate.lowPrice ?? candidate.highPrice,
        candidate.priceCurrency,
        offer.priceCurrency,
      );
      if (!price) continue;

      return {
        name: decodeHtml(item.name).trim(),
        ...price,
        images: extractImages(item.image, baseUrl),
      };
    }
  }
}

function parseProductPrice(
  value: unknown,
  ...declaredCurrencies: unknown[]
): ProductPrice | undefined {
  if (typeof value !== "string" && typeof value !== "number") return;
  const match = String(value)
    .trim()
    .match(
      /^(?:([a-z]{3})\s*)?(?:([a-z]{1,3})?\s*(\p{Sc})\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s*([a-z]{3}))?$/iu,
    );
  if (!match) return;

  const [, leadingCode, qualifier, symbol, whole, fraction, trailingCode] =
    match;
  const priceCents =
    Number(whole.replace(/,/g, "")) * 100 +
    Number((fraction ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(priceCents)) return;

  const codes = [leadingCode, trailingCode, ...declaredCurrencies]
    .filter(
      (code): code is string => typeof code === "string" && code.trim() !== "",
    )
    .map((code) => code.trim().toUpperCase());
  const usDollarSign = qualifier?.toUpperCase() === "US" && symbol === "$";
  if (
    codes.some((code) => code !== "USD") ||
    (symbol && symbol !== "$") ||
    (qualifier && !usDollarSign)
  ) {
    return { priceCents, currency: "non-USD" };
  }
  return {
    priceCents,
    currency: codes.length > 0 || usDollarSign ? "USD" : undefined,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readPageMetadata(html: string): Map<string, string> {
  const metadata = new Map<string, string>();
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? html;
  for (const tag of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = parseAttributes(tag[0]);
    const key = attributes.property ?? attributes.name;
    const value = attributes.content;
    if (key && value) metadata.set(key.toLowerCase(), decodeHtml(value));
  }
  return metadata;
}

function hasUsLocale(html: string, metadata: Map<string, string>): boolean {
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
  const locale = metadata.get("og:locale") ?? parseAttributes(htmlTag).lang;
  return /^en[-_]us$/i.test(locale?.trim() ?? "");
}

function findMetadataProduct(
  html: string,
  metadata: Map<string, string>,
): ProductDetails | undefined {
  const name =
    metadata.get("product:name") ??
    metadata.get("og:title") ??
    metadata.get("twitter:title") ??
    metadata.get("title") ??
    metadata.get("name") ??
    html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const price =
    metadata.get("product:price:amount") ??
    metadata.get("og:price:amount") ??
    metadata.get("price") ??
    metadata.get("priceamount");
  const productPrice = parseProductPrice(
    price,
    metadata.get("product:price:currency"),
    metadata.get("og:price:currency"),
    metadata.get("pricecurrency"),
    metadata.get("currency"),
  );
  if (!name?.trim() || !productPrice) return;

  return {
    name: name.trim(),
    ...productPrice,
    images: [],
  };
}

function findMicrodataProduct(html: string): ProductDetails | undefined {
  const values = new Map<string, string>();
  const pattern =
    /<meta\b[^>]*>|<([a-z][\w-]*)\b([^>]*\bitemprop\s*=\s*["'][^"']+["'][^>]*)>([\s\S]*?)<\/\1>/gi;

  for (const match of html.matchAll(pattern)) {
    const attributes = parseAttributes(match[2] ?? match[0]);
    const key = attributes.itemprop?.toLowerCase();
    if (key !== "name" && key !== "price" && key !== "pricecurrency") continue;
    const text =
      attributes.content ?? attributes.value ?? stripTags(match[3] ?? "");
    if (!text.trim()) continue;
    const value = decodeHtml(text.trim());
    const previous = values.get(key);
    if (previous !== undefined && previous !== value) return;
    values.set(key, value);
  }

  const name = values.get("name");
  const price = parseProductPrice(
    values.get("price"),
    values.get("pricecurrency"),
  );
  if (!name || !price) return;

  return {
    name,
    ...price,
    images: [],
  };
}

function findMetadataImages(html: string, baseUrl: URL): string[] {
  const images: string[] = [];
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = parseAttributes(tag[0]);
    const key = (attributes.property ?? attributes.name ?? "").toLowerCase();
    if (!/(?:^|:)image(?::url)?$/.test(key) || !attributes.content) continue;
    images.push(...extractImages(attributes.content, baseUrl));
  }
  return unique(images);
}

function extractImages(value: unknown, baseUrl: URL): string[] {
  const values = Array.isArray(value) ? value : [value];
  const images: string[] = [];

  for (const item of values) {
    if (typeof item === "string") {
      const imageUrl = resolveImageUrl(item, baseUrl);
      if (imageUrl) images.push(imageUrl);
      continue;
    }

    if (isRecord(item)) {
      images.push(
        ...extractImages(item.url ?? item.contentUrl ?? item.image, baseUrl),
      );
    }
  }

  return unique(images);
}

function resolveImageUrl(value: string, baseUrl: URL): string | undefined {
  try {
    const url = new URL(value.trim(), baseUrl);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function parseAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const match of tag.matchAll(
    /([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g,
  )) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4];
  }
  return attributes;
}

function stripTags(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

function isChallengePage(html: string): boolean {
  return /pardon our interruption|we think you were a bot|verify you are human|attention required/i.test(
    html,
  );
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([\da-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    );
}

function isPublicIpAddress(address: string): boolean {
  const ip = parse(address);
  return (
    ip.range() === "unicast" &&
    (!(ip instanceof IPv6) || ip.match(IPv6.parse("2000::"), 3))
  );
}
