import {
  BadGatewayException,
  HttpStatus,
  InternalServerErrorException,
} from '@nestjs/common';
import {
  ScreenshotRecognitionService,
  MAX_SCREENSHOT_BYTES,
} from './screenshot-recognition.service';

describe('ScreenshotRecognitionService', () => {
  const image = Buffer.from('image');
  const originalFetch = global.fetch;
  const originalKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_MODEL;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalModel;
  });

  it('extracts nullable product fields from Gemini JSON', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      productName: 'Running shoes',
                      retailer: null,
                      displayedPrice: '$89.99',
                      availability: 'unknown',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    await expect(
      new ScreenshotRecognitionService().analyze(image, 'image/png'),
    ).resolves.toEqual({
      productName: 'Running shoes',
      retailer: null,
      displayedPrice: '$89.99',
      availability: 'unknown',
      missingFields: ['retailer', 'availability'],
      conflicts: [],
      differentProducts: false,
      needsConfirmation: false,
    });
  });

  it('sends multiple screenshots together and reports partial extraction', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    delete process.env.GEMINI_MODEL;
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      productName: 'Camera',
                      retailer: 'Example Store',
                      displayedPrice: null,
                      availability: 'unknown',
                      conflicts: [],
                      differentProducts: false,
                      needsConfirmation: false,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const result = await new ScreenshotRecognitionService().analyze([
      { buffer: Buffer.from('first'), mimeType: 'image/png' },
      { buffer: Buffer.from('second'), mimeType: 'image/png' },
    ]);
    expect(result.missingFields).toEqual(['displayedPrice', 'availability']);
    const fetchMock = global.fetch as jest.MockedFunction<typeof fetch>;
    const [endpoint, options] = fetchMock.mock.calls[0];
    expect(endpoint).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
    );
    if (typeof options?.body !== 'string') {
      throw new Error('Expected a JSON request body.');
    }
    const request = JSON.parse(options.body) as {
      contents: [{ parts: unknown[] }];
      generationConfig: Record<string, unknown>;
    };
    expect(request.contents[0].parts).toHaveLength(3);
    expect(request.contents[0].parts.slice(1)).toEqual([
      {
        inline_data: {
          mime_type: 'image/png',
          data: Buffer.from('first').toString('base64'),
        },
      },
      {
        inline_data: {
          mime_type: 'image/png',
          data: Buffer.from('second').toString('base64'),
        },
      },
    ]);
    expect(request.generationConfig.maxOutputTokens).toBe(512);
    expect(request.generationConfig.mediaResolution).toBeUndefined();
    expect(request.generationConfig.thinkingConfig).toBeUndefined();
  });

  it('returns conflicts and requires confirmation for different products', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      productName: null,
                      retailer: null,
                      displayedPrice: null,
                      availability: 'unknown',
                      conflicts: ['Screenshots show different product names'],
                      differentProducts: true,
                      needsConfirmation: true,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    await expect(
      new ScreenshotRecognitionService().analyze([
        { buffer: Buffer.from('first'), mimeType: 'image/png' },
        { buffer: Buffer.from('second'), mimeType: 'image/png' },
      ]),
    ).resolves.toMatchObject({
      conflicts: ['Screenshots show different product names'],
      differentProducts: true,
      needsConfirmation: true,
    });
  });

  it('rejects oversized and unsupported screenshots before calling Gemini', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const service = new ScreenshotRecognitionService();

    await expect(
      service.analyze(Buffer.alloc(MAX_SCREENSHOT_BYTES + 1), 'image/png'),
    ).rejects.toThrow('10 MB or smaller');
    await expect(service.analyze(image, 'application/pdf')).rejects.toThrow(
      'PNG, JPEG, WEBP, HEIC, or HEIF',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects more than five screenshots', async () => {
    const service = new ScreenshotRecognitionService();
    await expect(
      service.analyze(
        Array.from({ length: 6 }, () => ({
          buffer: Buffer.from('image'),
          mimeType: 'image/png',
        })),
      ),
    ).rejects.toThrow('5 screenshots');
  });

  it('fails closed when the backend key is not configured', async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(
      new ScreenshotRecognitionService().analyze(image, 'image/png'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('maps provider rate limits and malformed responses safely', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(
        new Response('{"candidates":[]}', { status: 200 }),
      );
    const service = new ScreenshotRecognitionService();

    await expect(service.analyze(image, 'image/png')).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    await expect(service.analyze(image, 'image/png')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('maps provider timeouts to a retryable gateway timeout', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    global.fetch = jest.fn().mockRejectedValue(new Error('timeout'));

    await expect(
      new ScreenshotRecognitionService().analyze(image, 'image/png'),
    ).rejects.toMatchObject({ status: 504 });
  });
});
