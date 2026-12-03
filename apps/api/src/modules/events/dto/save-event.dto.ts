import { IsInt, Min, Max } from 'class-validator';
import { EventContentDto } from './event-content.dto';

export class SaveEventDto extends EventContentDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedRevision!: number;
}