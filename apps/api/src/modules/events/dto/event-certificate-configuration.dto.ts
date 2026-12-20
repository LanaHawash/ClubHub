import {
  IsDefined,
  IsIn,
  IsObject,
} from 'class-validator';

export class UpdateEventCertificateConfigurationDto {
  @IsDefined()
  @IsObject()
  certificateConfiguration!: Record<string, unknown>;
}

export class PreviewEventCertificateConfigurationDto
  extends UpdateEventCertificateConfigurationDto {
  @IsIn(['ATTENDEE', 'ORGANIZER'])
  participationType!: 'ATTENDEE' | 'ORGANIZER';
}
