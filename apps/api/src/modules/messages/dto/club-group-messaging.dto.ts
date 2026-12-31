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
} from 'class-validator';

export enum ClubGroupContextDto {
  STUDENT = 'STUDENT',
  CLUB_ADMIN = 'CLUB_ADMIN',
}

export enum ClubGroupModeDto {
  EVERYONE = 'EVERYONE',
  ADMINS_ONLY = 'ADMINS_ONLY',
}

export class ClubGroupScopeDto {
  @IsEnum(ClubGroupContextDto)
  context!: ClubGroupContextDto;
}

export class ClubGroupMessageQueryDto
  extends ClubGroupScopeDto
{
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

export class SendClubGroupMessageDto
  extends ClubGroupScopeDto
{
  @IsUUID()
  clientMessageId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  @Matches(/\S/)
  @Matches(/^[^\u0000]*$/)
  body!: string;
}

export class MarkClubGroupReadDto
  extends ClubGroupScopeDto
{
  @IsString()
  @Matches(/^(0|[1-9]\d{0,18})$/)
  throughSequence!: string;
}

export class UpdateClubGroupModeDto
  extends ClubGroupScopeDto
{
  @IsEnum(ClubGroupModeDto)
  mode!: ClubGroupModeDto;
}