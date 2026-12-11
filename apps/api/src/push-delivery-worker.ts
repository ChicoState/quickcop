import 'dotenv/config';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SupabaseModule } from './supabase/supabase.module';
import { SupabaseService } from './supabase/supabase.service';
import { sendExpoPush } from './product-alerts/delivery/expo-push';
import { dispatchPush } from './product-alerts/delivery/push-dispatch';
import { PushQueueAdapter } from './product-alerts/delivery/push-queue';
import { nextAllowedTime } from './product-alerts/delivery/push-quiet-hours';

@Module({ imports: [SupabaseModule] })
class PushDeliveryWorkerModule {}

async function bootstrap(): Promise<void> {
  if (process.env.PUSH_DELIVERY_WORKER_ENABLED !== 'true')
    throw new Error('Push delivery worker disabled');
  const interval = Number(process.env.PUSH_DELIVERY_INTERVAL_SECONDS ?? '2');
  if (!Number.isInteger(interval) || interval < 1 || interval > 60)
    throw new Error('Invalid delivery worker interval');
  const app = await NestFactory.createApplicationContext(
    PushDeliveryWorkerModule,
  );
  const queue = new PushQueueAdapter(app.get(SupabaseService), nextAllowedTime);
  const logger = new Logger('PushDeliveryWorker');
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const shutdown = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    void app.close();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  const run = async () => {
    try {
      const result = await dispatchPush(queue, (message) =>
        sendExpoPush(message, fetch, process.env.EXPO_ACCESS_TOKEN),
      );
      if (result !== 'idle')
        logger.log(
          JSON.stringify({ event: 'push_delivery_cycle_completed', result }),
        );
    } catch {
      logger.error('push_delivery_cycle_failed');
    }
    if (!stopped) timer = setTimeout(() => void run(), interval * 1000);
  };
  await run();
}

void bootstrap().catch(() => {
  process.stderr.write(
    'Push delivery worker failed to start. Check configuration.\n',
  );
  process.exitCode = 1;
});
