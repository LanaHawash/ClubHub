import {
  IsBoolean,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RecordQrAttendanceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  payload!: string;
}

export class RecordShortCodeAttendanceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  shortCode!: string;
}

export class RecordManualAttendanceDto {
  @IsUUID()
  registrationId!: string;

  @IsBoolean()
  present!: boolean;
}