import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  Injectable,
  InternalServerErrorException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

export const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
export const MAX_SCREENSHOTS = 5;
export const MAX_TOTAL_SCREENSHOT_BYTES = 45 * 1024 * 1024;
export const SCREENSHOT_RECOGNITION_TIMEOUT_MS = 30_000;

export const SUPPORTED_SCREENSHOT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export type ScreenshotRecognition = {
  productName: string | null;
  retailer: string | null;
  displayedPrice: string | null;
  availability: 'in_stock' | 'out_of_stock' | 'limited' | 'unknown';
  missingFields: Array<
    'productName' | 'retailer' | 'displayedPrice' | 'availability'
  >;
  conflicts: string[];
  differentProducts: boolean;
  needsConfirmation: boolean;
};

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
};

// Gemini structured output schema.
// Nullable fields use a single type with nullable: true.
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    productName: {
      type: 'STRING',
      nullable: true,
    },
    retailer: {
      type: 'STRING',
      nullable: true,
    },
    displayedPrice: {
      type: 'STRING',
      nullable: true,
    },
    availability: {
      type: 'STRING',
      enum: ['in_stock', 'out_of_stock', 'limited', 'unknown'],
    },
    missingFields: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    conflicts: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    differentProducts: { type: 'BOOLEAN' },
    needsConfirmation: { type: 'BOOLEAN' },
  },
  required: [
    'productName',
    'retailer',
    'displayedPrice',
    'availability',
    'missingFields',
    'conflicts',
    'differentProducts',
    'needsConfirmation',
  ],
};

const EXTRACTION_PROMPT = `Analyze these one to five screenshots as views of one product and combine only information that is clearly visible across them.

Rules:
- Return null for productName, retailer, or displayedPrice when it is missing, unreadable, or ambiguous.
- Return availability as in_stock, out_of_stock, limited, or unknown. Use unknown unless the screenshot explicitly shows availability.
- Do not infer a retailer from an unclear logo or website styling.
- Preserve displayedPrice exactly as shown, including currency symbols and sale-price qualifiers.
- Never invent a product URL, live price, stock status, or any other information.
- Compare screenshots for conflicting names, retailers, prices, or availability. Put each clear conflict in conflicts.
- Set differentProducts and needsConfirmation to true when screenshots appear to show different products or when conflicts mean the result must be reviewed before it is used.
- Set needsConfirmation to false only when the screenshots can be safely combined as one product.
- This is a screenshot observation, not a live product lookup.`;

@Injectable()
export class ScreenshotRecognitionService {
  async analyze(
    image: Buffer,
    mimeType: string,
  ): Promise<ScreenshotRecognition>;
  async analyze(
    images: Array<{ buffer: Buffer; mimeType: string }>,
  ): Promise<ScreenshotRecognition>;
  async analyze(
    input: Buffer | Array<{ buffer: Buffer; mimeType: string }>,
    mimeType?: string,
  ): Promise<ScreenshotRecognition> {
    const images = Buffer.isBuffer(input)
      ? [{ buffer: input, mimeType: mimeType ?? '' }]
      : input;
    this.validateImages(images);

    // Load the Gemini API key from the backend environment.
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      throw new InternalServerErrorException(
        'Screenshot recognition is not configured.',
      );
    }

    // Use the configured model or the default model.
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite';

    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/` +
      `${encodeURIComponent(model)}:generateContent`;

    let response: Response;

    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: EXTRACTION_PROMPT,
                },
                ...images.map(({ buffer, mimeType }) => ({
                  inline_data: {
                    mime_type: mimeType,
                    data: buffer.toString('base64'),
                  },
                })),
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            maxOutputTokens: 512,
            temperature: 0,
          },
        }),
        signal: AbortSignal.timeout(SCREENSHOT_RECOGNITION_TIMEOUT_MS),
      });
    } catch {
      throw new GatewayTimeoutException(
        'Screenshot recognition timed out. Try again.',
      );
    }

    // Handle Gemini rate limits separately.
    if (response.status === 429) {
      throw new HttpException(
        'Screenshot recognition is temporarily rate limited. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Log the provider's HTTP status without exposing
    // credentials, screenshots, or response contents.
    if (!response.ok) {
      const errorBody = await response.json().catch(() => null);

      console.error('[Gemini] HTTP status:', response.status);
      console.error(
        '[Gemini] Error category:',
        errorBody?.error?.status ?? 'unknown',
      );

      throw new BadGatewayException(
        'Screenshot recognition is temporarily unavailable.',
      );
    }

    // Parse Gemini's response.
    let payload: GeminiResponse;

    try {
      payload = (await response.json()) as GeminiResponse;
    } catch {
      throw new BadGatewayException(
        'Screenshot recognition returned an invalid response.',
      );
    }

    // Extract the generated JSON text.
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      throw new BadGatewayException(
        'Screenshot recognition returned no result.',
      );
    }

    // Validate and normalize extracted product information.
    try {
      return normalizeRecognition(JSON.parse(text) as unknown);
    } catch {
      throw new BadGatewayException(
        'Screenshot recognition returned an invalid result.',
      );
    }
  }

  private validateImages(images: Array<{ buffer: Buffer; mimeType: string }>) {
    if (!images.length) {
      throw new BadRequestException('Choose a screenshot to analyze.');
    }
    if (images.length > MAX_SCREENSHOTS) {
      throw new BadRequestException('Choose no more than 5 screenshots.');
    }

    const totalBytes = images.reduce(
      (total, image) => total + (image.buffer?.length ?? 0),
      0,
    );
    if (totalBytes > MAX_TOTAL_SCREENSHOT_BYTES) {
      throw new BadRequestException(
        'The screenshots must total 45 MB or less.',
      );
    }

    images.forEach(({ buffer, mimeType }) => {
      if (!buffer?.length) {
        throw new BadRequestException('Each screenshot must contain an image.');
      }
      if (buffer.length > MAX_SCREENSHOT_BYTES) {
        throw new BadRequestException(
          'Each screenshot must be 10 MB or smaller.',
        );
      }
      if (!SUPPORTED_SCREENSHOT_TYPES.has(mimeType)) {
        throw new BadRequestException(
          'Screenshots must be PNG, JPEG, WEBP, HEIC, or HEIF.',
        );
      }
    });
  }
}

function getMissingFields(
  value: Pick<
    ScreenshotRecognition,
    'productName' | 'retailer' | 'displayedPrice' | 'availability'
  >,
): ScreenshotRecognition['missingFields'] {
  const missing: ScreenshotRecognition['missingFields'] = [];
  if (!value.productName) missing.push('productName');
  if (!value.retailer) missing.push('retailer');
  if (!value.displayedPrice) missing.push('displayedPrice');
  if (value.availability === 'unknown') missing.push('availability');
  return missing;
}

function normalizeConflictList(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('invalid conflicts');
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function booleanValue(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new Error('invalid boolean');
  return value;
}

function normalizeRecognition(value: unknown): ScreenshotRecognition {
  if (!isRecord(value)) {
    throw new Error('invalid result');
  }

  const availability = value.availability;

  if (
    availability !== 'in_stock' &&
    availability !== 'out_of_stock' &&
    availability !== 'limited' &&
    availability !== 'unknown'
  ) {
    throw new Error('invalid availability');
  }

  const normalized: ScreenshotRecognition = {
    productName: nullableString(value.productName),
    retailer: nullableString(value.retailer),
    displayedPrice: nullableString(value.displayedPrice),
    availability,
    missingFields: [] as ScreenshotRecognition['missingFields'],
    conflicts: normalizeConflictList(value.conflicts),
    differentProducts: booleanValue(value.differentProducts),
    needsConfirmation: booleanValue(value.needsConfirmation),
  };
  normalized.missingFields = getMissingFields(normalized);
  return normalized;
}

function nullableString(value: unknown): string | null {
  if (value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    throw new Error('invalid string');
  }

  const trimmed = value.trim();

  return trimmed ? trimmed : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
