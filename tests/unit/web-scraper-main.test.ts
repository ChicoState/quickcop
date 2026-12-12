import { loadEnvFile } from "node:process";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";

jest.mock("node:process", () => ({
  ...jest.requireActual<typeof import("node:process")>("node:process"),
  loadEnvFile: jest.fn(),
}));

test("starts the scraper on the IPv4 interface used by WSL forwarding", async () => {
  jest.mocked(loadEnvFile).mockImplementation(() => undefined);
  const listen = jest.fn().mockResolvedValue(undefined);
  const create = jest.spyOn(NestFactory, "create").mockResolvedValue({
    enableCors: jest.fn(),
    listen,
  } as unknown as INestApplication);
  const originalPort = process.env.PORT;
  delete process.env.PORT;

  try {
    jest.requireActual("../../apps/webScraper-api/src/web-scraper-main");
    await Promise.resolve();

    expect(listen).toHaveBeenCalledWith(3001, "0.0.0.0");
  } finally {
    create.mockRestore();
    if (originalPort === undefined) delete process.env.PORT;
    else process.env.PORT = originalPort;
  }
});
