import "reflect-metadata";

import { NestFactory } from "@nestjs/core";

import { WebScraperAppModule } from "./web-scraper-app.module";
import { loadWebScraperPort } from "./web-scraper-port";

async function bootstrap(): Promise<void> {
  const port = loadWebScraperPort();
  const app = await NestFactory.create(WebScraperAppModule);

  app.enableCors();

  await app.listen(port, "0.0.0.0");
}

void bootstrap();
