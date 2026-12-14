import { resolve } from "node:path";
import { loadEnvFile } from "node:process";

export const DEFAULT_WEB_SCRAPER_PORT = 3001;

export function loadWebScraperPort(): number {
  try {
    loadEnvFile(resolve(__dirname, "../.env"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  return Number(process.env.WEB_SCRAPER_PORT || DEFAULT_WEB_SCRAPER_PORT);
}
