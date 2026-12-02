import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// Owners whose characteristic links must be recomputed after a definition change; one row per
// owner, so any number of events queues an owner once.
@Entity()
export class ErpPropertyRelinkQueue extends VendureEntity {
    constructor(input?: DeepPartial<ErpPropertyRelinkQueue>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    ownerId!: string;
}
