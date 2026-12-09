import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateEventExpenseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  label!: string;

  @IsString()
  @Matches(
    /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/,
    {
      message:
        'Amount must be a decimal string with at most two decimal places.',
    },
  )
  amount!: string;
}

export class UpdateEventExpenseDto {
  @ValidateIf(
    (_object, value) =>
      value !== undefined,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  label?: string;

  @ValidateIf(
    (_object, value) =>
      value !== undefined,
  )
  @IsString()
  @Matches(
    /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/,
    {
      message:
        'Amount must be a decimal string with at most two decimal places.',
    },
  )
  amount?: string;
}