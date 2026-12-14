import { type INestApplication } from '@nestjs/common';

jest.mock('dotenv/config', () => ({}));

describe('stock worker listener', () => {
  const originalEnv = process.env;
  const listen = jest.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: 'development' };
    delete process.env.PORT;
    delete process.env.STOCK_WORKER_PORT;
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
    listen.mockClear();
  });

  it.each([
    ['default port', {}, 3002],
    ['local API port present', { PORT: '3000' }, 3002],
    ['worker override', { STOCK_WORKER_PORT: '3012' }, 3012],
    ['deployment port', { NODE_ENV: 'production', PORT: '8080' }, 8080],
  ])('uses the expected port with %s', async (_case, env, port) => {
    Object.assign(process.env, env);

    await jest.isolateModulesAsync(async () => {
      const { NestFactory } =
        jest.requireActual<typeof import('@nestjs/core')>('@nestjs/core');
      jest.spyOn(NestFactory, 'create').mockResolvedValue({
        enableShutdownHooks: jest.fn(),
        listen,
      } as unknown as INestApplication);
      jest.requireActual('./stock-worker');
      await Promise.resolve();
    });

    expect(listen).toHaveBeenCalledWith(port, '0.0.0.0');
  });
});
