import { Module, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ProductsModule } from './products/products.module';
import { ObservationWorkerService } from './products/observation-worker.service';
import { PriceEvaluatorService } from './products/price-evaluator.service';
import { RestockEvaluatorService } from './products/restock-evaluator.service';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [SupabaseModule, ProductsModule],
  providers: [ObservationWorkerService],
})
class ObservationWorkerModule {}

async function bootstrap(): Promise<void> {
  if (process.env.OBSERVATION_WORKER_ENABLED !== 'true') {
    throw new Error(
      'Set OBSERVATION_WORKER_ENABLED=true to start the observation worker',
    );
  }
  const interval = Number(process.env.OBSERVATION_INTERVAL_SECONDS ?? '300');
  if (!Number.isInteger(interval) || interval < 60 || interval > 86400) {
    throw new Error(
      'OBSERVATION_INTERVAL_SECONDS must be between 60 and 86400',
    );
  }
  const app = await NestFactory.createApplicationContext(
    ObservationWorkerModule,
  );
  const worker = app.get(ObservationWorkerService);
  const evaluator = app.get(PriceEvaluatorService);
  const restockEvaluator = app.get(RestockEvaluatorService);
  const logger = new Logger('ObservationWorker');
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
      await worker.runCycle();
      const processed = await evaluator.processBatch();
      logger.log(
        JSON.stringify({
          event: 'price_evaluation_batch_completed',
          processed,
        }),
      );
      const restocksProcessed = await restockEvaluator.processBatch();
      logger.log(
        JSON.stringify({
          event: 'restock_evaluation_batch_completed',
          processed: restocksProcessed,
        }),
      );
    } catch {
      logger.error('observation_cycle_failed');
    }
    if (!stopped) timer = setTimeout(() => void run(), interval * 1000);
  };
  await run();
}

void bootstrap().catch(() => {
  process.stderr.write(
    'Observation worker failed to start. Check configuration.\n',
  );
  process.exitCode = 1;
});
