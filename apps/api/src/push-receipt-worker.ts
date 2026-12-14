import 'dotenv/config';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SupabaseModule } from './supabase/supabase.module';
import { SupabaseService } from './supabase/supabase.service';
import { getExpoReceipts } from './product-alerts/delivery/expo-receipts';
import { ReceiptQueueAdapter } from './product-alerts/delivery/receipt-queue';
import { processReceiptBatch } from './product-alerts/delivery/receipt-worker';

@Module({ imports: [SupabaseModule] })
class PushReceiptWorkerModule {}

async function bootstrap(): Promise<void> {
  if (process.env.PUSH_RECEIPT_WORKER_ENABLED !== 'true')
    throw new Error('Receipt worker disabled');
  const interval = Number(process.env.PUSH_RECEIPT_INTERVAL_SECONDS ?? '60');
  if (!Number.isInteger(interval) || interval < 30 || interval > 3600)
    throw new Error('Invalid receipt worker interval');
  const app = await NestFactory.createApplicationContext(
    PushReceiptWorkerModule,
  );
  const queue = new ReceiptQueueAdapter(app.get(SupabaseService));
  const logger = new Logger('PushReceiptWorker');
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
      const result = await processReceiptBatch(queue, (tickets) =>
        getExpoReceipts(tickets, fetch, process.env.EXPO_ACCESS_TOKEN),
      );
      logger.log(
        JSON.stringify({ event: 'push_receipt_batch_completed', ...result }),
      );
    } catch {
      logger.error('push_receipt_batch_failed');
    }
    if (!stopped) timer = setTimeout(() => void run(), interval * 1000);
  };
  await run();
}

void bootstrap().catch(() => {
  process.stderr.write(
    'Push receipt worker failed to start. Check configuration.\n',
  );
  process.exitCode = 1;
});
