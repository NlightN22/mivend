import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

import type { PositionRoleRuleKind } from '../position-role-resolution';

// Staff-maintained suggestion rule: an exact position or a lowercase substring of a position name.
@Entity()
export class PositionRoleDefault extends VendureEntity {
    constructor(input?: DeepPartial<PositionRoleDefault>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    kind!: PositionRoleRuleKind;

    // Soft link to ErpPosition.erpId; set only for kind 'position'.
    @Index({ unique: true })
    @Column({ type: 'varchar', nullable: true })
    positionErpId!: string | null;

    // Stored trimmed and lowercased; set only for kind 'keyword'.
    @Index({ unique: true })
    @Column({ type: 'varchar', nullable: true })
    keyword!: string | null;

    @Column({ type: 'varchar' })
    roleCode!: string;

    // Lower wins among keyword rules.
    @Column({ type: 'int', default: 100 })
    priority!: number;
}
