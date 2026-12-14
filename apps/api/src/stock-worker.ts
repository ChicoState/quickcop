import 'dotenv/config';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ProductsModule } from './products/products.module';
import { StockMonitorService } from './products/stock-monitor.service';

@Module({
  imports: [ProductsModule],
  providers: [StockMonitorService],
})
class StockWorkerModule {}

async function bootstrap() {
  const worker = await NestFactory.create(StockWorkerModule);
  worker.enableShutdownHooks();
  const deploymentPort =
    process.env.NODE_ENV === 'production' ? process.env.PORT : undefined;
  const port = Number(deploymentPort || process.env.STOCK_WORKER_PORT || 3002);
  await worker.listen(port, '0.0.0.0');
}

void bootstrap();
