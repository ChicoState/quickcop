import { Module } from '@nestjs/common';
import { AccountModule } from './account/account.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ProductsModule } from './products/products.module';
import { SupabaseModule } from './supabase/supabase.module';
import { ProductAlertsModule } from './product-alerts/product-alerts.module';

@Module({
  imports: [
    SupabaseModule,
    AccountModule,
    NotificationsModule,
    ProductsModule,
    ProductAlertsModule,
  ],
})
export class AppModule {}
