import "reflect-metadata";

import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { NestFactory } from "@nestjs/core";

import { WebScraperAppModule } from "./web-scraper-app.module";

async function bootstrap(): Promise<void> {
  try {
    loadEnvFile(resolve(__dirname, "../.env"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const app = await NestFactory.create(WebScraperAppModule);

  app.enableCors();

  await app.listen(
    process.env.PORT ? Number(process.env.PORT) : 3001,
    "0.0.0.0",
  );
}

void bootstrap();
