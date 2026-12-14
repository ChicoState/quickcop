import { dispatchPush, PushDispatchQueue } from './push-dispatch';

const parent = { id: 1, lease: 'parent' };
const child = { id: 2, lease: 'child', retryCount: 0 };
const payload = {
  to: 'ExpoPushToken[test]',
  title: 'Price drop',
  body: 'A product is on sale.',
};
function queue(): jest.Mocked<PushDispatchQueue> {
  return {
    claim: jest.fn().mockResolvedValue(parent),
    prepare: jest.fn().mockResolvedValue(true),
    claimDevice: jest.fn().mockResolvedValue(child),
    loadMessage: jest
      .fn()
      .mockResolvedValue({ kind: 'ready', message: payload }),
    finishDevice: jest.fn().mockResolvedValue(true),
    retryDevice: jest.fn().mockResolvedValue(true),
    deferDevice: jest.fn().mockResolvedValue(true),
    complete: jest.fn().mockResolvedValue(true),
  };
}
describe('push dispatch', () => {
  it('records acceptance for one device before completing the parent', async () => {
    const q = queue();
    const send = jest
      .fn()
      .mockResolvedValue({ kind: 'accepted', providerMessageId: 'ticket' });
    expect(
      await dispatchPush(q, send, () => new Date('2026-01-01T00:00:00Z')),
    ).toBe('completed');
    expect(send).toHaveBeenCalledWith(payload);
    expect(q.finishDevice).toHaveBeenCalledWith(parent, child, {
      kind: 'accepted',
      providerMessageId: 'ticket',
    });
    expect(q.complete).toHaveBeenCalledWith(parent);
  });
  it('retries an explicit provider rate limit with backoff', async () => {
    const q = queue();
    await dispatchPush(
      q,
      async () => ({ kind: 'retry' }),
      () => new Date('2026-01-01T00:00:00Z'),
      () => 0,
    );
    expect(q.retryDevice).toHaveBeenCalledWith(
      parent,
      child,
      new Date('2026-01-01T00:00:30Z'),
    );
    expect(q.complete).toHaveBeenCalledWith(parent);
  });
  it('does not send if eligibility changed or quiet hours apply', async () => {
    const q = queue();
    const send = jest.fn();
    q.loadMessage
      .mockResolvedValueOnce({ kind: 'suppressed' })
      .mockResolvedValueOnce({
        kind: 'defer',
        until: new Date('2026-01-01T01:00:00Z'),
      });
    await dispatchPush(q, send, () => new Date('2026-01-01T00:00:00Z'));
    await dispatchPush(q, send, () => new Date('2026-01-01T00:00:00Z'));
    expect(send).not.toHaveBeenCalled();
    expect(q.finishDevice).toHaveBeenCalledWith(parent, child, {
      kind: 'suppressed',
    });
    expect(q.deferDevice).toHaveBeenCalledWith(
      parent,
      child,
      new Date('2026-01-01T01:00:00Z'),
    );
  });
  it('does not retry or complete an ambiguous provider response', async () => {
    const q = queue();
    expect(
      await dispatchPush(
        q,
        async () => {
          throw new Error('ambiguous');
        },
        () => new Date('2026-01-01T00:00:00Z'),
      ),
    ).toBe('ambiguous');
    expect(q.finishDevice).not.toHaveBeenCalled();
    expect(q.retryDevice).not.toHaveBeenCalled();
    expect(q.complete).not.toHaveBeenCalled();
  });
});
