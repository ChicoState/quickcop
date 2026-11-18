import {
  BadGatewayException,
  HttpException,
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

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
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
    } satisfies Partial<HttpException>);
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
