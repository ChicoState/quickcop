import { PriceEvaluatorService } from './price-evaluator.service';

describe('PriceEvaluatorService', () => {
  it('processes pending observations until the queue is empty', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: false, error: null });
    const service = new PriceEvaluatorService({ admin: { rpc } } as never);
    expect(await service.processBatch()).toBe(2);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it('stops after a bounded number of observations', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    const service = new PriceEvaluatorService({ admin: { rpc } } as never);
    expect(await service.processBatch()).toBe(100);
    expect(rpc).toHaveBeenCalledTimes(100);
  });

  it('surfaces processing failures rather than silently skipping work', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValue({ data: null, error: { message: 'private' } });
    const service = new PriceEvaluatorService({ admin: { rpc } } as never);
    await expect(service.processBatch()).rejects.toThrow(
      'Price evaluation failed',
    );
  });
});
