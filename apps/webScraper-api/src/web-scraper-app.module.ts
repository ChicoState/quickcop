import { Module } from "@nestjs/common";

import { WatchedItemsController } from "./watched-items/watched-items.controller";
import { WebScraperAuthGuard } from "./web-scraper-auth.guard";
import { WebScraperProductPreviewModule } from "./web-scraper-product-preview/web-scraper-product-preview.module";

@Module({
  imports: [WebScraperProductPreviewModule],
  controllers: [WatchedItemsController],
  providers: [WebScraperAuthGuard],
})
export class WebScraperAppModule {}
