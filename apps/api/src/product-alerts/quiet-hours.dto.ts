import {
  IsDefined,
  IsInt,
  IsTimeZone,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class QuietHoursDto {
  @IsTimeZone()
  timeZone: string;

  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(1439)
  pushStartMinute: number | null;
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(1439)
  pushEndMinute: number | null;
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(1439)
  emailStartMinute: number | null;
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(1439)
  emailEndMinute: number | null;
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(1439)
  smsStartMinute: number | null;
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(1439)
  smsEndMinute: number | null;
}
