import {
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SupabaseAuthGuard as SupabaseAuthGuardClass } from '../auth/supabase-auth.guard';
import {
  MAX_SCREENSHOT_BYTES,
  ScreenshotRecognitionService,
} from './screenshot-recognition.service';

type UploadedScreenshot = {
  buffer: Buffer;
  mimetype: string;
  size: number;
};

@Controller('screenshot-recognition')
@UseGuards(SupabaseAuthGuardClass)
export class ScreenshotRecognitionController {
  constructor(private readonly recognition: ScreenshotRecognitionService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('screenshot', {
      limits: { fileSize: MAX_SCREENSHOT_BYTES },
    }),
  )
  analyze(@UploadedFile() file?: UploadedScreenshot) {
    return this.recognition.analyze(
      file?.buffer ?? Buffer.alloc(0),
      file?.mimetype ?? '',
    );
  }
}
