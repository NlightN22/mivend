import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// One row per restore of mivend's intended limit and term after the ERP echoed another value (owner 2026-12-26).
@Entity()
@Index('IDX_contract_limit_reconcile_log_contract', ['contractId', 'createdAt'])
export class ContractLimitReconcileLog {
    @PrimaryGeneratedColumn()
    id!: number;

    @CreateDateColumn({ type: 'timestamptz' })
    createdAt!: Date;

    @Column({ type: 'uuid' })
    runId!: string;

    @Column({ type: 'int' })
    contractId!: number;

    @Column({ type: 'uuid' })
    contractUuid!: string;

    @Column({ type: 'int' })
    intendedVersion!: number;

    @Column({ type: 'varchar', nullable: true })
    observedLimit!: string | null;

    @Column({ type: 'int', nullable: true })
    observedDebtDays!: number | null;

    @Column({ type: 'varchar', nullable: true })
    restoredLimit!: string | null;

    @Column({ type: 'int', nullable: true })
    restoredDebtDays!: number | null;

    @Column({ type: 'int' })
    sentVersion!: number;
}
