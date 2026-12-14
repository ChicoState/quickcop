import { BadRequestException } from '@nestjs/common';
import { QuietHoursService } from './quiet-hours.service';

describe('QuietHoursService', () => {
  const valid = {
    timeZone: 'America/Los_Angeles',
    pushStartMinute: 1320,
    pushEndMinute: 420,
    emailStartMinute: null,
    emailEndMinute: null,
    smsStartMinute: 1260,
    smsEndMinute: 480,
  };

  it('writes settings for the authenticated user', async () => {
    const single = jest
      .fn()
      .mockResolvedValue({ data: { user_id: 'owner' }, error: null });
    const upsert = jest.fn().mockReturnValue({ select: () => ({ single }) });
    const service = new QuietHoursService({
      admin: { from: () => ({ upsert }) },
    } as never);
    await service.save('owner', valid);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'owner',
        time_zone: 'America/Los_Angeles',
        push_start_minute: 1320,
        email_start_minute: null,
        sms_end_minute: 480,
      }),
      { onConflict: 'user_id' },
    );
  });

  it('rejects incomplete and zero-length quiet-hour ranges', async () => {
    const service = new QuietHoursService({ admin: {} } as never);
    await expect(
      service.save('owner', { ...valid, pushEndMinute: null }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.save('owner', { ...valid, smsEndMinute: 1260 }),
    ).rejects.toThrow(BadRequestException);
  });
});
