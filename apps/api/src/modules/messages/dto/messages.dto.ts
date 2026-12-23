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

export enum MessagingSide {
  STUDENT = 'STUDENT',
  CLUB = 'CLUB',
}

export class MessagingContextDto {
  @IsEnum(MessagingSide)
  side!: MessagingSide;

  @IsOptional()
  @IsUUID()
  clubId?: string;
}

export class CreateConversationDto {
  @IsUUID()
  clubId!: string;
}

export class SendMessageDto extends MessagingContextDto {
  @IsUUID()
  clientMessageId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  @Matches(/\S/, {
    message: 'Message must not be empty.',
  })
  @Matches(/^[^\u0000]*$/, {
  message: 'Message body must not contain null characters.',
})
  body!: string;
}

export class ConversationQueryDto extends MessagingContextDto {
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

export class MessageQueryDto extends MessagingContextDto {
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

export class MarkConversationReadDto extends MessagingContextDto {
  @IsString()
  @Matches(/^(0|[1-9]\d{0,18})$/)
  throughSequence!: string;
}