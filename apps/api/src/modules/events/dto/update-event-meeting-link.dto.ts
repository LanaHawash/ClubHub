import {
  Transform,
} from 'class-transformer';

import {
  IsDefined,
  IsISO8601,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import {
  EventRevisionDto,
} from './event-collaboration.dto';

export class UpdateEventMeetingLinkDto
  extends EventRevisionDto {
  @IsDefined()
  @IsString()
  @MaxLength(40)
  @IsISO8601({
    strict: true,
    strictSeparator: true,
  })
  expectedUpdatedAt!: string;

  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim()
      : value,
  )
  @ValidateIf(
    (_object, value) =>
      value !== null,
  )
  @IsDefined()
  @IsString()
  @MaxLength(2048)
  meetingLink!: string | null;
}