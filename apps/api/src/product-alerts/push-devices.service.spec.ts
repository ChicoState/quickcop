import { BadRequestException, ConflictException } from '@nestjs/common';
import { PushDevicesService } from './push-devices.service';

describe('PushDevicesService', () => {
  const token = 'ExpoPushToken[test-device]';

  it('registers a device only for the authenticated account', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    const service = new PushDevicesService({
      admin: { rpc },
    } as never);
    await service.register('owner', 'device', 'session', token);
    expect(rpc).toHaveBeenCalledWith('register_alert_push_device', {
      p_user: 'owner',
      p_device: 'device',
      p_session: 'session',
      p_token: token,
    });
  });

  it('does not transfer an existing token from another account', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValue({ error: { code: '23505', message: token } });
    const service = new PushDevicesService({
      admin: { rpc },
    } as never);
    await expect(
      service.register('other', 'device', 'session', token),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects registration from a revoked session', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: false, error: null });
    const service = new PushDevicesService({ admin: { rpc } } as never);
    await expect(
      service.register('owner', 'device', 'session', token),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid tokens before writing', async () => {
    const service = new PushDevicesService({ admin: {} } as never);
    await expect(
      service.register('owner', 'device', 'session', 'bad'),
    ).rejects.toThrow(BadRequestException);
  });

  it('scopes device removal to the authenticated account', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    const service = new PushDevicesService({
      admin: { rpc },
    } as never);
    await service.remove('owner', 'device', 'session');
    expect(rpc).toHaveBeenCalledWith('revoke_alert_push_device', {
      p_user: 'owner',
      p_device: 'device',
      p_session: 'session',
    });
  });
});
