import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { SliceDimension, SliceSetState } from '../types';

// A named list of members of one dimension, defined centrally; the members carry the dates (rotation by month).
@Entity()
@Index('IDX_sales_slice_set_code', ['code'], { unique: true })
export class SalesSliceSet extends UuidEntity {
    constructor(input?: DeepPartial<SalesSliceSet>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar' })
    dimension!: SliceDimension;

    // Only an approved set can be a filter of a plan KPI; any edit of the content returns it to draft.
    @Column({ type: 'varchar', default: 'draft' })
    status!: SliceSetState;

    // Bumped by every content edit; an approval of an older content is stale.
    @Column({ type: 'int', default: 1 })
    contentVersion!: number;
}
