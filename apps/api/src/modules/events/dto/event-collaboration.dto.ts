import { Transform } from 'class-transformer';

import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class EventRevisionDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedRevision!: number;
}

export class InviteEventClubDto extends EventRevisionDto {
  @IsUUID()
  clubId!: string;
}

export class DeclineEventInvitationDto extends EventRevisionDto {
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim()
      : value,
  )
  @IsString()
  @MaxLength(2000)
  note?: string | null;
}