import { Type } from 'class-transformer';

import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export enum StaffMessagingContextDto {
  STUDENT = 'STUDENT',
  CLUB_ADMIN = 'CLUB_ADMIN',
  SUPERVISOR = 'SUPERVISOR',
  DEANSHIP = 'DEANSHIP',
}

export class StaffMessagingScopeDto {
  @IsEnum(StaffMessagingContextDto)
  context!: StaffMessagingContextDto;

  @IsOptional()
  @IsUUID()
  clubId?: string;
}

export class CreateStaffConversationDto
  extends StaffMessagingScopeDto {
  @IsUUID()
  recipientAccountId!: string;

  @ValidateNested()
  @Type(() => StaffMessagingScopeDto)
  recipientScope!: StaffMessagingScopeDto;
}

export class StaffConversationQueryDto
  extends StaffMessagingScopeDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class StaffMessageQueryDto
  extends StaffMessagingScopeDto {
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d{0,18}$/)
  beforeSequence?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class SendStaffMessageDto
  extends StaffMessagingScopeDto {
  @IsUUID()
  clientMessageId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  @Matches(/\S/, {
    message: 'Message must not be empty.',
  })
  @Matches(/^[^\u0000]*$/, {
    message: 'Message must not contain null characters.',
  })
  body!: string;
}

export class MarkStaffConversationReadDto
  extends StaffMessagingScopeDto {
  @IsString()
  @Matches(/^(0|[1-9]\d{0,18})$/)
  throughSequence!: string;
}
export class StaffRecipientQueryDto
  extends StaffMessagingScopeDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsUUID()
  cursor?: string;
}