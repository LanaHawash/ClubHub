import {
  IsObject,
  IsOptional,
  IsUUID,
} from 'class-validator';

import {
  EventContentDto,
} from './event-content.dto';

export class CreateEventDto extends EventContentDto {
  @IsUUID()
  organizerClubId!: string;

  @IsOptional()
  @IsObject()
  certificateConfiguration?: Record<string, unknown> | null;
}