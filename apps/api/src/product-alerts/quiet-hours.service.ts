import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { QuietHoursDto } from './quiet-hours.dto';

type QuietRow = {
  time_zone: string;
  push_start_minute: number | null;
  push_end_minute: number | null;
  email_start_minute: number | null;
  email_end_minute: number | null;
  sms_start_minute: number | null;
  sms_end_minute: number | null;
};
const columns =
  'time_zone,push_start_minute,push_end_minute,email_start_minute,email_end_minute,sms_start_minute,sms_end_minute';
function fromRow(row: QuietRow): QuietHoursDto {
  return {
    timeZone: row.time_zone,
    pushStartMinute: row.push_start_minute,
    pushEndMinute: row.push_end_minute,
    emailStartMinute: row.email_start_minute,
    emailEndMinute: row.email_end_minute,
    smsStartMinute: row.sms_start_minute,
    smsEndMinute: row.sms_end_minute,
  };
}

@Injectable()
export class QuietHoursService {
  constructor(private readonly supabase: SupabaseService) {}

  async get(userId: string): Promise<QuietHoursDto> {
    const { data, error } = await this.supabase.admin
      .from('alert_quiet_hours')
      .select(columns)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new InternalServerErrorException();
    return data
      ? fromRow(data as QuietRow)
      : {
          timeZone: 'UTC',
          pushStartMinute: null,
          pushEndMinute: null,
          emailStartMinute: null,
          emailEndMinute: null,
          smsStartMinute: null,
          smsEndMinute: null,
        };
  }

  async save(userId: string, input: QuietHoursDto): Promise<QuietHoursDto> {
    for (const [start, end] of [
      [input.pushStartMinute, input.pushEndMinute],
      [input.emailStartMinute, input.emailEndMinute],
      [input.smsStartMinute, input.smsEndMinute],
    ]) {
      if (
        (start === null) !== (end === null) ||
        (start !== null && start === end)
      )
        throw new BadRequestException(
          'Quiet hours require distinct start and end times',
        );
    }
    const { data, error } = await this.supabase.admin
      .from('alert_quiet_hours')
      .upsert(
        {
          user_id: userId,
          time_zone: input.timeZone,
          push_start_minute: input.pushStartMinute,
          push_end_minute: input.pushEndMinute,
          email_start_minute: input.emailStartMinute,
          email_end_minute: input.emailEndMinute,
          sms_start_minute: input.smsStartMinute,
          sms_end_minute: input.smsEndMinute,
        },
        { onConflict: 'user_id' },
      )
      .select(columns)
      .single();
    if (error?.code === '23514')
      throw new BadRequestException('Invalid quiet hours');
    if (error || !data) throw new InternalServerErrorException();
    return fromRow(data as QuietRow);
  }
}
