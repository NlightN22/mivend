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

    // Bumped by every re-queue, so a drain deletes only the version it relinked.
    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'int', default: 0 })
    attempts!: number;

    @Column({ type: 'timestamp', default: () => 'now()' })
    nextAttemptAt!: Date;
}
