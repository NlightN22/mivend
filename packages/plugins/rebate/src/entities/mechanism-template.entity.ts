import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type {
    FieldRule,
    TemplateDefinition,
    TemplateStatus,
} from '../templates/mechanism-template.types';

// One row per version; only a draft row is ever edited, so a document keeps the exact version it was made from.
@Entity('rebate_template')
@Index('IDX_rebate_template_key_version', ['key', 'version'], { unique: true })
@Index('IDX_rebate_template_number_version', ['number', 'version'], { unique: true })
@Index('IDX_rebate_template_one_published', ['key'], {
    unique: true,
    where: `"status" = 'published'`,
})
@Index('IDX_rebate_template_one_draft', ['key'], { unique: true, where: `"status" = 'draft'` })
export class MechanismTemplate extends UuidEntity {
    constructor(input?: DeepPartial<MechanismTemplate>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    key!: string;

    @Column({ type: 'int', default: 1 })
    version!: number;

    // Null only on rows that predate numbering, until the seeder fills it.
    @Column({ type: 'varchar', nullable: true })
    number!: string | null;

    // Set for built-in templates, whose name the client translates by key.
    @Column({ type: 'varchar', nullable: true })
    nameKey!: string | null;

    @Column({ type: 'varchar', nullable: true })
    name!: string | null;

    @Column({ type: 'varchar', nullable: true })
    purpose!: string | null;

    @Column({ type: 'jsonb', default: () => "'[]'" })
    mechanics!: string[];

    @Column({ type: 'jsonb', default: () => "'[]'" })
    documentKinds!: string[];

    // Empty means every role that may create the document.
    @Column({ type: 'jsonb', default: () => "'[]'" })
    allowedRoles!: string[];

    @Column({ type: 'jsonb', default: () => "'[]'" })
    fieldRules!: FieldRule[];

    @Column({ type: 'varchar', default: 'standard' })
    controlLevel!: string;

    @Column({ type: 'varchar', default: 'largest-benefit' })
    compatibility!: string;

    // What the rebate documents read: allowed metrics, intervals, goal kinds and the rate ceiling.
    @Column({ type: 'jsonb' })
    definition!: TemplateDefinition;

    @Column({ type: 'varchar', default: 'draft' })
    status!: TemplateStatus;

    @Column({ type: 'int', default: 1 })
    revision!: number;

    @Column({ type: 'timestamp', nullable: true })
    publishedAt!: Date | null;

    @Column({ type: 'timestamp', nullable: true })
    retiredAt!: Date | null;

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;

    @Column({ type: 'int', nullable: true })
    publishedByUserId!: number | null;
}
