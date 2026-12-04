import { Transform } from 'class-transformer';

import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import {
  EventRevisionDto,
} from './event-collaboration.dto';

export class EventApprovalDto extends EventRevisionDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedRound!: number;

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

export class EventRejectionDto extends EventRevisionDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedRound!: number;

  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim()
      : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  note!: string;
}