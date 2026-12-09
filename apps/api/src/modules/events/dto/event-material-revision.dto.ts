import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import {
  EventDeliveryMode,
} from '../../../generated/prisma/client';

export class EventMaterialRevisionDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  baseRevision!: number;

  @IsISO8601({
    strict: true,
  })
  startsAt!: string;

  @ValidateIf(
    (_object, value) =>
      value !== null,
  )
  @IsISO8601({
    strict: true,
  })
  endsAt!: string | null;

  @IsEnum(EventDeliveryMode)
  deliveryMode!: EventDeliveryMode;

  @ValidateIf(
    (_object, value) =>
      value !== null,
  )
  @IsString()
  @MaxLength(255)
  location!: string | null;

  @ValidateIf(
    (_object, value) =>
      value !== null,
  )
  @IsISO8601({
    strict: true,
  })
  registrationDeadlineAt!: string | null;

  @ValidateIf(
    (_object, value) =>
      value !== null,
  )
  @IsInt()
  @Min(1)
  @Max(2147483647)
  capacity!: number | null;

  @IsBoolean()
  issuesCertificate!: boolean;

  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', {
    each: true,
  })
  collaboratingClubIds!: string[];
}