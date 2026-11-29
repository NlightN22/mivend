import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A member is valid from validFrom to validTo (null = open); a month is never split, so a month has one set of members.
@Entity()
@Index('IDX_sales_slice_set_member_start', ['setId', 'subjectId', 'validFrom'], { unique: true })
@Index('IDX_sales_slice_set_member_set', ['setId'])
export class SalesSliceSetMember extends UuidEntity {
    constructor(input?: DeepPartial<SalesSliceSetMember>) {
        super(input);
    }

    @Column({ type: 'int' })
    setId!: number;

    @Column({ type: 'varchar' })
    subjectId!: string;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
