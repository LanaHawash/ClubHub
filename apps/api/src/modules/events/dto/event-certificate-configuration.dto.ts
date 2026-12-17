import {
  IsDefined,
  IsObject,
} from 'class-validator';

export class UpdateEventCertificateConfigurationDto {
  @IsDefined()
  @IsObject()
  certificateConfiguration!: Record<string, unknown>;
}