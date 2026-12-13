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
  await worker.listen(process.env.PORT ?? 3001, '0.0.0.0');
}

void bootstrap();
