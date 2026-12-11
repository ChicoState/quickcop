import { IsString, Matches } from 'class-validator';

export class PushDeviceDto {
  @IsString()
  @Matches(/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{1,256}\]$/)
  token: string;
}
