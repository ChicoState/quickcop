import {
  Controller,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { SupabaseAuthGuard as SupabaseAuthGuardClass } from '../auth/supabase-auth.guard';
import {
  MAX_SCREENSHOT_BYTES,
  MAX_SCREENSHOTS,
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
    FileFieldsInterceptor(
      [
        { name: 'screenshots', maxCount: MAX_SCREENSHOTS },
        { name: 'screenshot', maxCount: 1 },
      ],
      {
        limits: { fileSize: MAX_SCREENSHOT_BYTES },
      },
    ),
  )
  analyze(@UploadedFiles() fields?: Record<string, UploadedScreenshot[]>) {
    const files = fields?.screenshots?.length
      ? fields.screenshots
      : (fields?.screenshot ?? []);
    return this.recognition.analyze(
      files.map((file) => ({ buffer: file.buffer, mimeType: file.mimetype })),
    );
  }
}
