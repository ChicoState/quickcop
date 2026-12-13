import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ProductsService } from './products.service';

@Injectable()
export class StockMonitorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StockMonitorService.name);
  private timer?: ReturnType<typeof setInterval>;
  private active = false;

  constructor(private readonly products: ProductsService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.check(), 1_000);
    void this.check();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async check() {
    if (this.active) return;

    this.active = true;
    try {
      await this.products.checkWatchedStock();
    } catch {
      this.logger.warn('Could not complete the watched product stock checks.');
    } finally {
      this.active = false;
    }
  }
}
