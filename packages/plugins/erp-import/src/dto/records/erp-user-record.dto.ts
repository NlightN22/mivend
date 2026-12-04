import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// An ERP user of the staff stream: links an existing Administrator matched by email, never creates one.
export class ErpUserRecordDto {
    @ApiProperty({ description: 'ERP identifier of the user.' })
    erpId!: string;

    @ApiProperty({ description: 'Matched against an existing Administrator.emailAddress.' })
    email!: string;

    @ApiPropertyOptional({ type: String, nullable: true, description: 'Display name in the ERP.' })
    fullName?: string | null;
}
