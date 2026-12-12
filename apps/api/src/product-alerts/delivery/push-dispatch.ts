import { DeliveryResult } from './dispatch';
import { ExpoPushMessage } from './expo-push';

export type PushParent = { id: number; lease: string };
export type PushDevice = { id: number; lease: string; retryCount: number };
export type PushMessageDecision =
  | { kind: 'ready'; message: ExpoPushMessage }
  | { kind: 'suppressed' | 'expired' }
  | { kind: 'defer'; until: Date };
export type PushTerminalResult = Extract<
  DeliveryResult,
  { kind: 'accepted' | 'failed' | 'suppressed' | 'expired' }
>;

export interface PushDispatchQueue {
  claim(): Promise<PushParent | null>;
  prepare(parent: PushParent): Promise<boolean>;
  claimDevice(parent: PushParent): Promise<PushDevice | null>;
  loadMessage(
    parent: PushParent,
    device: PushDevice,
  ): Promise<PushMessageDecision>;
  finishDevice(
    parent: PushParent,
    device: PushDevice,
    result: PushTerminalResult,
  ): Promise<boolean>;
  retryDevice(
    parent: PushParent,
    device: PushDevice,
    next: Date,
  ): Promise<boolean>;
  deferDevice(
    parent: PushParent,
    device: PushDevice,
    until: Date,
  ): Promise<boolean>;
  complete(parent: PushParent): Promise<boolean>;
}

/** One device per lease cycle; unknown provider outcomes are never retried automatically. */
export async function dispatchPush(
  queue: PushDispatchQueue,
  send: (message: ExpoPushMessage) => Promise<DeliveryResult>,
  clock: () => Date = () => new Date(),
  random: () => number = Math.random,
): Promise<'idle' | 'completed' | 'ambiguous'> {
  const parent = await queue.claim();
  if (!parent) return 'idle';
  try {
    if (!(await queue.prepare(parent))) return 'ambiguous';
    const device = await queue.claimDevice(parent);
    if (!device)
      return (await queue.complete(parent)) ? 'completed' : 'ambiguous';
    const decision = await queue.loadMessage(parent, device);
    let finished: boolean;
    if (decision.kind === 'defer') {
      if (
        !Number.isFinite(decision.until.getTime()) ||
        decision.until <= clock()
      )
        return 'ambiguous';
      finished = await queue.deferDevice(parent, device, decision.until);
    } else if (decision.kind !== 'ready') {
      finished = await queue.finishDevice(parent, device, {
        kind: decision.kind,
      });
    } else {
      const result = await send(decision.message);
      if (result.kind === 'retry') {
        const next = new Date(
          clock().getTime() +
            30_000 * 2 ** Math.min(device.retryCount, 4) * (1 + random()),
        );
        finished = await queue.retryDevice(parent, device, next);
      } else if (result.kind === 'defer') {
        return 'ambiguous';
      } else {
        finished = await queue.finishDevice(parent, device, result);
      }
    }
    if (!finished) return 'ambiguous';
    return (await queue.complete(parent)) ? 'completed' : 'ambiguous';
  } catch {
    return 'ambiguous';
  }
}
