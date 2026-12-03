import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  EventCategory,
  EventDeliveryMode,
  EventEligibility,
} from '../../../generated/prisma/client';

export class EventContentDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(3, 70)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string | null;

  @IsOptional()
  @IsEnum(EventCategory)
  category?: EventCategory | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  startsAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  endsAt?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string | null;

  @IsOptional()
  @IsEnum(EventDeliveryMode)
  deliveryMode?: EventDeliveryMode | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  location?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  meetingLink?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  imageUrl?: string | null;

  @IsBoolean()
  registrationOpen!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  registrationDeadlineAt?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  capacity?: number | null;

  @IsEnum(EventEligibility)
  eligibility!: EventEligibility;

  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  eligibleFacultyIds!: string[];

  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  eligibleMajorIds!: string[];

  @IsBoolean()
  isFree!: boolean;

  @IsString()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/)
  memberFee!: string;

  @IsString()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/)
  nonMemberFee!: string;

  @IsBoolean()
  issuesCertificate!: boolean;
}