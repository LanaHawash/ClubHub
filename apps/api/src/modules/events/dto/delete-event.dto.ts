import { Type } from 'class-transformer';

import {
  IsInt,
  Min,
  Max,
} from 'class-validator';

export class DeleteEventDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedRevision!: number;
}