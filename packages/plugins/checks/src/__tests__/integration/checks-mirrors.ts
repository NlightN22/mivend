import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';

// VendureEntity needs a bootstrapped EntityIdStrategy, so plain mirrors on the real table shape
// stand in for the plugin entities (matched by class name in the connection shim below).
abstract class Base {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @UpdateDateColumn() updatedAt!: Date;
    @Column({ type: 'uuid', unique: true, default: () => 'gen_random_uuid()' }) uuid!: string;
}

@Entity('check_policy')
@Index('IDX_check_policy_global', ['checkCode', 'stage'], {
    unique: true,
    where: '"branchId" IS NULL',
})
@Index('IDX_check_policy_branch', ['checkCode', 'stage', 'branchId'], {
    unique: true,
    where: '"branchId" IS NOT NULL',
})
export class CheckPolicy extends Base {
    @Column({ type: 'varchar' }) checkCode!: string;
    @Column({ type: 'varchar' }) stage!: string;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
    @Column({ type: 'varchar' }) consequence!: string;
    @Column({ type: 'varchar', nullable: true }) recipient!: string | null;
    @Column({ type: 'boolean', default: true }) enabled!: boolean;
    @Column({ type: 'date', nullable: true }) warnFrom!: string | null;
    @Column({ type: 'date', nullable: true }) blockFrom!: string | null;
}

@Entity('check_policy_history')
export class CheckPolicyHistory extends Base {
    @Column({ type: 'int' }) checkPolicyId!: number;
    @Column({ type: 'varchar', nullable: true }) changedByUserId!: string | null;
    @Column({ type: 'jsonb' }) before!: unknown;
    @Column({ type: 'jsonb' }) after!: unknown;
}

@Entity('check_result')
export class CheckResult extends Base {
    @Column({ type: 'varchar' }) subjectType!: string;
    @Column({ type: 'varchar' }) subjectId!: string;
    @Column({ type: 'varchar' }) checkCode!: string;
    @Column({ type: 'varchar', nullable: true }) stage!: string | null;
    @Column({ type: 'varchar', nullable: true }) lineRef!: string | null;
    @Column({ type: 'varchar' }) severity!: string;
    @Column({ type: 'varchar' }) messageKey!: string;
    @Column({ type: 'jsonb' }) facts!: unknown;
    @Column({ type: 'varchar', nullable: true }) dataVersion!: string | null;
    @Column({ type: 'timestamp' }) computedAt!: Date;
    @Column({ type: 'boolean', default: false }) stale!: boolean;
}

@Entity('branch')
export class Branch extends Base {
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar' }) name!: string;
}

@Entity('check_stale_request')
@Index(['kind', 'key'], { unique: true })
export class CheckStaleRequest extends Base {
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar' }) key!: string;
    @Column({ type: 'int', default: 1 }) version!: number;
    @Column({ type: 'timestamptz', nullable: true }) claimedUntil!: Date | null;
    @Column({ type: 'uuid', nullable: true }) claimToken!: string | null;
}

export const mirrors: Record<string, unknown> = {
    Branch,
    CheckPolicy,
    CheckPolicyHistory,
    CheckResult,
    CheckStaleRequest,
};
