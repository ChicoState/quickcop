import { Module } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { ScreenshotRecognitionController } from './screenshot-recognition.controller';
import { ScreenshotRecognitionService } from './screenshot-recognition.service';

@Module({
  controllers: [ScreenshotRecognitionController],
  providers: [ScreenshotRecognitionService, SupabaseAuthGuard],
})
export class ScreenshotRecognitionModule {}
