import { IsUUID } from 'class-validator';
import { EventContentDto } from './event-content.dto';

export class CreateEventDto extends EventContentDto {
  @IsUUID()
  organizerClubId!: string;
}