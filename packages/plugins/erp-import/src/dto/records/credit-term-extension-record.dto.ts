import { ApiProperty } from '@nestjs/swagger';

// Mirrors CreditTermExtensionRecord in ../../types.ts: a dev-seed payment term extension settled without the approvals service.
export class CreditTermExtensionRecordDto {
    @ApiProperty({ description: 'Stable seed key; importing the same key again does nothing.' })
    erpId!: string;

    @ApiProperty({ description: 'ERP identifier of the counterparty.' })
    counterpartyErpId!: string;

    @ApiProperty({ description: 'Extra payment delay days above 0.' })
    requestedExtraDays!: number;

    @ApiProperty({ required: false, nullable: true })
    requestedAmount?: number | null;

    @ApiProperty()
    justification!: string;

    @ApiProperty({
        enum: ['approved', 'rejected', 'pending'],
        description: 'The decision applied; pending leaves the request filed.',
    })
    decision!: 'approved' | 'rejected' | 'pending';
}
