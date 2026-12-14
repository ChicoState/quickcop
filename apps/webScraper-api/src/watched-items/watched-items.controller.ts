import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";

import {
  createWebScraperSupabaseClient,
  WebScraperAuthGuard,
  type AuthenticatedScraperRequest,
} from "../web-scraper-auth.guard";

const COLUMNS =
  "id, name, store, current_price, target_price, alert_enabled, image_url, source_url, created_at";
const PAGE_SIZE = 100;

type WatchedItemRow = {
  id: string;
  name: string;
  store: string;
  current_price: string;
  target_price: string;
  alert_enabled: boolean;
  image_url: string | null;
  source_url: string;
  created_at: string;
};

@Controller("watched-items")
@UseGuards(WebScraperAuthGuard)
export class WatchedItemsController {
  @Get()
  async list(@Req() request: AuthenticatedScraperRequest) {
    const db = createWebScraperSupabaseClient(request.accessToken);
    const items: WatchedItemRow[] = [];
    let lastId: string | undefined;

    for (;;) {
      const query = db
        .from("watched_items")
        .select(COLUMNS)
        .eq("user_id", request.user.id)
        .order("id")
        .limit(PAGE_SIZE);
      if (lastId) query.gt("id", lastId);

      const { data, error } = await query;
      if (error) throw storageUnavailable();
      items.push(...data);
      if (data.length < PAGE_SIZE) break;
      lastId = data.at(-1)?.id;
    }

    return items
      .sort((left, right) => left.created_at.localeCompare(right.created_at))
      .map(toWatchedItem);
  }

  @Post()
  async save(
    @Req() request: AuthenticatedScraperRequest,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    const targetPrice = readText(body?.targetPrice, 32);
    if (!/^\$?\d+(?:\.\d{1,2})?$/.test(targetPrice)) {
      throw new BadRequestException("Enter a valid target price.");
    }

    const row = {
      user_id: request.user.id,
      name: readText(body?.name, 500),
      store: readText(body?.store, 253),
      current_price: readText(body?.currentPrice, 64),
      target_price: targetPrice,
      source_url: readUrl(body?.sourceUrl, ["https:"]),
      image_url:
        body?.imageUrl === undefined
          ? null
          : readUrl(body.imageUrl, ["https:", "http:"]),
    };
    const { data, error } = await createWebScraperSupabaseClient(
      request.accessToken,
    )
      .from("watched_items")
      .upsert(row, { onConflict: "user_id,source_url" })
      .select(COLUMNS)
      .single();
    if (error) throw storageUnavailable();
    return toWatchedItem(data);
  }

  @Patch(":id")
  async updateAlert(
    @Req() request: AuthenticatedScraperRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body("alertEnabled") alertEnabled: unknown,
  ) {
    if (typeof alertEnabled !== "boolean") {
      throw new BadRequestException("An alert setting is required.");
    }
    const { data, error } = await createWebScraperSupabaseClient(
      request.accessToken,
    )
      .from("watched_items")
      .update({ alert_enabled: alertEnabled })
      .eq("user_id", request.user.id)
      .eq("id", id)
      .select(COLUMNS)
      .maybeSingle();
    if (error) throw storageUnavailable();
    if (!data) throw new NotFoundException("Watched item was not found.");
    return toWatchedItem(data);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: AuthenticatedScraperRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const { data, error } = await createWebScraperSupabaseClient(
      request.accessToken,
    )
      .from("watched_items")
      .delete()
      .eq("user_id", request.user.id)
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) throw storageUnavailable();
    if (!data) throw new NotFoundException("Watched item was not found.");
  }
}

function toWatchedItem(row: WatchedItemRow) {
  return {
    id: row.id,
    name: row.name,
    store: row.store,
    currentPrice: row.current_price,
    targetPrice: row.target_price,
    alertEnabled: row.alert_enabled,
    imageUrl: row.image_url ?? undefined,
    sourceUrl: row.source_url,
  };
}

function readText(value: unknown, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max || text.includes("\0")) {
    throw new BadRequestException("The watched product details are invalid.");
  }
  return text;
}

function readUrl(value: unknown, protocols: string[]): string {
  const url = URL.parse(readText(value, 2048));
  if (
    !url ||
    !protocols.includes(url.protocol) ||
    url.username ||
    url.password ||
    Buffer.byteLength(url.href) > 2048
  ) {
    throw new BadRequestException("The watched product URL is invalid.");
  }
  return url.href;
}

function storageUnavailable() {
  return new ServiceUnavailableException(
    "Watched items are temporarily unavailable.",
  );
}
