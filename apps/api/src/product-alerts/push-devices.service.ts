import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class PushDevicesService {
  constructor(private readonly supabase: SupabaseService) {}

  async register(
    userId: string,
    deviceId: string,
    sessionId: string,
    token: string,
  ): Promise<void> {
    if (
      typeof token !== 'string' ||
      !/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{1,256}\]$/.test(token)
    ) {
      throw new BadRequestException('Invalid push token');
    }
    const { data, error } = await this.supabase.admin.rpc(
      'register_alert_push_device',
      {
        p_user: userId,
        p_device: deviceId,
        p_session: sessionId,
        p_token: token,
      },
    );
    if (error?.code === '23505')
      throw new ConflictException('Device registration conflict');
    if (error) throw new InternalServerErrorException();
    if (data === false)
      throw new ConflictException('Device registration conflict');
    if (data !== true) throw new InternalServerErrorException();
  }

  async remove(
    userId: string,
    deviceId: string,
    sessionId: string,
  ): Promise<void> {
    const { data, error } = await this.supabase.admin.rpc(
      'revoke_alert_push_device',
      { p_user: userId, p_device: deviceId, p_session: sessionId },
    );
    if (error || data !== true) throw new InternalServerErrorException();
  }
}
