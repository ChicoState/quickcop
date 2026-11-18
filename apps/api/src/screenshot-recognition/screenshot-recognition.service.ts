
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
      enum: [
        'in_stock',
        'out_of_stock',
        'limited',
        'unknown',
      ],
    },
  },
  required: [
    'productName',
    'retailer',
    'displayedPrice',
    'availability',
  ],
};

const EXTRACTION_PROMPT = `Analyze this product screenshot and extract only information that is clearly visible in the image.

Rules:
- Return null for productName, retailer, or displayedPrice when it is missing, unreadable, or ambiguous.
- Return availability as in_stock, out_of_stock, limited, or unknown. Use unknown unless the screenshot explicitly shows availability.
- Do not infer a retailer from an unclear logo or website styling.
- Preserve displayedPrice exactly as shown, including currency symbols and sale-price qualifiers.
- Never invent a product URL, live price, stock status, or any other information.
- This is a screenshot observation, not a live product lookup.`;

@Injectable()
export class ScreenshotRecognitionService {
  async analyze(
    image: Buffer,
    mimeType: string,
  ): Promise<ScreenshotRecognition> {
    this.validateImage(image, mimeType);

    // Load the Gemini API key from the backend environment.
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      throw new InternalServerErrorException(
        'Screenshot recognition is not configured.',
      );
    }

    // Use the configured model or the default model.
    const model =
      process.env.GEMINI_MODEL?.trim() ||
      'gemini-2.5-flash-lite';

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
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: image.toString('base64'),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0,
          },
        }),
        signal: AbortSignal.timeout(60_000),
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
    const text =
      payload.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      throw new BadGatewayException(
        'Screenshot recognition returned no result.',
      );
    }

    // Validate and normalize extracted product information.
    try {
      return normalizeRecognition(
        JSON.parse(text) as unknown,
      );
    } catch {
      throw new BadGatewayException(
        'Screenshot recognition returned an invalid result.',
      );
    }
  }

  private validateImage(
    image: Buffer,
    mimeType: string,
  ) {
    if (!image?.length) {
      throw new BadRequestException(
        'Choose a screenshot to analyze.',
      );
    }

    if (image.length > MAX_SCREENSHOT_BYTES) {
      throw new BadRequestException(
        'Screenshot must be 10 MB or smaller.',
      );
    }

    if (!SUPPORTED_SCREENSHOT_TYPES.has(mimeType)) {
      throw new BadRequestException(
        'Screenshot must be PNG, JPEG, WEBP, HEIC, or HEIF.',
      );
    }
  }
}

function normalizeRecognition(
  value: unknown,
): ScreenshotRecognition {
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

  return {
    productName: nullableString(value.productName),
    retailer: nullableString(value.retailer),
    displayedPrice: nullableString(value.displayedPrice),
    availability,
  };
}

function nullableString(
  value: unknown,
): string | null {
  if (value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    throw new Error('invalid string');
  }

  const trimmed = value.trim();

  return trimmed ? trimmed : null;
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}
