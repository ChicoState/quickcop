import { Module } from '@nestjs/common';
import { AccountModule } from './account/account.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ProductsModule } from './products/products.module';
import { ScreenshotRecognitionModule } from './screenshot-recognition/screenshot-recognition.module';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [
    SupabaseModule,
    AccountModule,
    NotificationsModule,
    ProductsModule,
    ScreenshotRecognitionModule,
  ],
})
export class AppModule {}
