import { Column, Entity, PrimaryColumn } from 'typeorm';

// Where the expiry pass stands; persisted so a restart resumes it (docs/integration-health.md).
@Entity('integration_inbox_expiry_state')
export class InboxExpiryState {
    @PrimaryColumn({
        type: 'varchar',
        primaryKeyConstraintName: 'PK_integration_inbox_expiry_state',
    })
    name!: string;

    @Column({ type: 'bigint', default: 0 })
    cursor!: string;

    @Column({ type: 'timestamptz', nullable: true })
    passStartedAt!: Date | null;

    @Column({ type: 'int', default: 0 })
    passDeleted!: number;

    @Column({ type: 'timestamptz', nullable: true })
    nextPassAt!: Date | null;
}
