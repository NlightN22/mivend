import { ApiProperty } from '@nestjs/swagger';

// Dev and test seeds only: reserves an order as an approved manual term would.
export class ApprovedReservationTermRecordDto {
    @ApiProperty({ description: 'Code of an existing order.' })
    orderCode!: string;

    @ApiProperty({ description: 'The approved reservation days.' })
    days!: number;
}
