import { RestockEvaluatorService } from './restock-evaluator.service';

describe('RestockEvaluatorService', () => {
  it('drains pending restock work independently', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: false, error: null });
    const service = new RestockEvaluatorService({ admin: { rpc } } as never);
    expect(await service.processBatch()).toBe(1);
    expect(rpc).toHaveBeenCalledWith('process_next_restock_observation');
  });
  it('surfaces a database failure', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValue({ data: null, error: { message: 'private' } });
    const service = new RestockEvaluatorService({ admin: { rpc } } as never);
    await expect(service.processBatch()).rejects.toThrow(
      'Restock evaluation failed',
    );
  });
});
