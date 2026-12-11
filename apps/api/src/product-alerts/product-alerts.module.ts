import { Module } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { SupabaseModule } from '../supabase/supabase.module';
import { ProductAlertsController } from './product-alerts.controller';
import { ProductAlertsService } from './product-alerts.service';
import { QuietHoursService } from './quiet-hours.service';
import { PushDevicesService } from './push-devices.service';

@Module({
  imports: [SupabaseModule],
  controllers: [ProductAlertsController],
  providers: [
    ProductAlertsService,
    QuietHoursService,
    PushDevicesService,
    SupabaseAuthGuard,
  ],
})
export class ProductAlertsModule {}
