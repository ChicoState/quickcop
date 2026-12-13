import { StockMonitorService } from './stock-monitor.service';

describe('StockMonitorService', () => {
  it('checks on startup, skips overlapping ticks, and stops when shut down', async () => {
    jest.useFakeTimers();
    let finishCheck!: () => void;
    const checkWatchedStock = jest
      .fn<Promise<void>, []>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishCheck = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const monitor = new StockMonitorService({ checkWatchedStock } as never);

    try {
      monitor.onModuleInit();
      await jest.advanceTimersByTimeAsync(2_000);
      expect(checkWatchedStock).toHaveBeenCalledTimes(1);

      finishCheck();
      await jest.advanceTimersByTimeAsync(1_000);
      expect(checkWatchedStock).toHaveBeenCalledTimes(2);

      monitor.onModuleDestroy();
      await jest.advanceTimersByTimeAsync(5_000);
      expect(checkWatchedStock).toHaveBeenCalledTimes(2);
    } finally {
      monitor.onModuleDestroy();
      jest.useRealTimers();
    }
  });
});
