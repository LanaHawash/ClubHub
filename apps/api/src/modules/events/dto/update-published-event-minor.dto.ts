import {
  IsInt,
  IsISO8601,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdatePublishedEventMinorDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedRevision!: number;

  @IsISO8601({
    strict: true,
  })
  expectedUpdatedAt!: string;

  @ValidateIf(
    (_object, value) =>
      value !== undefined,
  )
  @IsString()
  @MaxLength(255)
  title?: string;

  @ValidateIf(
    (_object, value) =>
      value !== undefined,
  )
  @IsString()
  @MaxLength(10000)
  description?: string;

  @ValidateIf(
    (_object, value) =>
      value !== undefined &&
      value !== null,
  )
  @IsString()
  @MaxLength(2048)
  imageUrl?: string | null;
}