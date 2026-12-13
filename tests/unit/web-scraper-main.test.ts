import { loadEnvFile } from "node:process";
import type { INestApplication } from "@nestjs/common";

jest.mock("node:process", () => ({
  ...jest.requireActual<typeof import("node:process")>("node:process"),
  loadEnvFile: jest.fn(),
}));

test.each([
  [undefined, 3001],
  ["3011", 3011],
])(
  "starts the scraper on IPv4 with port override %s",
  async (override, port) => {
    const originalEnv = process.env;
    process.env = { ...originalEnv, PORT: "3000" };
    delete process.env.WEB_SCRAPER_PORT;
    if (override !== undefined) process.env.WEB_SCRAPER_PORT = override;

    const listen = jest.fn().mockResolvedValue(undefined);
    try {
      await jest.isolateModulesAsync(async () => {
        jest.mocked(loadEnvFile).mockImplementation(() => undefined);
        const { NestFactory } =
          jest.requireActual<typeof import("@nestjs/core")>("@nestjs/core");
        jest.spyOn(NestFactory, "create").mockResolvedValue({
          enableCors: jest.fn(),
          listen,
        } as unknown as INestApplication);

        jest.requireActual("../../apps/webScraper-api/src/web-scraper-main");
        await Promise.resolve();
      });

      expect(listen).toHaveBeenCalledWith(port, "0.0.0.0");
    } finally {
      jest.restoreAllMocks();
      process.env = originalEnv;
    }
  },
);
