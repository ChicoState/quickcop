import { ObservationWorkerService } from './observation-worker.service';

describe('ObservationWorkerService', () => {
  it('checks every configured offer without overlapping pages', async () => {
    const first = [{ id: 'a' }, { id: 'b' }];
    const query = {
      gt: jest.fn().mockResolvedValue({ data: [], error: null }),
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: first, error: null }),
    };
    const db = {
      from: () => ({
        select: () => ({
          not: () => ({ order: () => ({ limit: () => query }) }),
        }),
      }),
    };
    const observeOffer = jest.fn().mockResolvedValue(undefined);
    const worker = new ObservationWorkerService(
      { admin: db } as never,
      { observeOffer } as never,
    );
    await worker.runCycle();
    expect(observeOffer.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    expect(query.gt).toHaveBeenCalledWith('id', 'b');
  });

  it('continues to other offers when one observation fails', async () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    const query = {
      gt: jest.fn().mockResolvedValue({ data: [], error: null }),
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: rows, error: null }),
    };
    const db = {
      from: () => ({
        select: () => ({
          not: () => ({ order: () => ({ limit: () => query }) }),
        }),
      }),
    };
    const observeOffer = jest
      .fn()
      .mockRejectedValueOnce(new Error('failure'))
      .mockResolvedValueOnce(undefined);
    const worker = new ObservationWorkerService(
      { admin: db } as never,
      { observeOffer } as never,
    );
    await worker.runCycle();
    expect(observeOffer).toHaveBeenCalledTimes(2);
  });
});
