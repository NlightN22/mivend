import { ApiProperty } from '@nestjs/swagger';

// Mirrors DiscountGrantRecord in ../../types.ts: a dev-seed discount grant (customer, or company-wide with an empty list) settled without the approvals service.
export class DiscountGrantRecordDto {
    @ApiProperty({ description: 'Stable seed key; importing the same key again does nothing.' })
    erpId!: string;

    @ApiProperty({ type: [String], description: 'ERP identifiers of the counterparties.' })
    counterpartyErpIds!: string[];

    @ApiProperty({ description: 'Price type code the discount applies to.' })
    priceTypeCode!: string;

    @ApiProperty({ description: 'Percent above 0, at most 100.' })
    percent!: number;

    @ApiProperty({ required: false, description: 'ISO date; defaults to the import time.' })
    validFrom?: string;

    @ApiProperty({ description: 'ISO date.' })
    validTo!: string;

    @ApiProperty()
    justification!: string;

    @ApiProperty({
        enum: ['approved', 'rejected', 'pending'],
        description: 'The decision applied; pending leaves the request filed.',
    })
    decision!: 'approved' | 'rejected' | 'pending';
}
