import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A published version is immutable; a change is a new version row of the same key.
@Entity('rebate_template')
@Index('IDX_rebate_template_key_version', ['key', 'version'], { unique: true })
export class RebateTemplate extends UuidEntity {
    constructor(input?: DeepPartial<RebateTemplate>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    key!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    @Column({ type: 'varchar' })
    nameKey!: string;

    // Allowed metrics, ranges of variables and locked fields; validated by code on save.
    @Column({ type: 'jsonb' })
    definition!: Record<string, unknown>;

    @Column({ type: 'varchar', default: 'draft' })
    status!: string;
}
