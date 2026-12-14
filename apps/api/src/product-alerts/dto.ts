import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreatePriceAlertDto {
  @IsUUID()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(100)
  thresholdPercent: number;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(['push', 'email', 'sms'], { each: true })
  channels: ('push' | 'email' | 'sms')[];
}

export class CreateRestockAlertDto {
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  storeIds?: string[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(['push', 'email', 'sms'], { each: true })
  channels: ('push' | 'email' | 'sms')[];

  @IsBoolean()
  confirmInStock: boolean;
}

export class SetAlertEnabledDto {
  @IsBoolean()
  enabled: boolean;
}

export class UpdatePriceAlertDto {
  @IsInt()
  @Min(1)
  @Max(100)
  thresholdPercent: number;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(['push', 'email', 'sms'], { each: true })
  channels: ('push' | 'email' | 'sms')[];
}

export class UpdateRestockAlertDto {
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  storeIds?: string[];
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(['push', 'email', 'sms'], { each: true })
  channels: ('push' | 'email' | 'sms')[];
}

export class SetStoreExcludedDto {
  @IsBoolean()
  excluded: boolean;
}
