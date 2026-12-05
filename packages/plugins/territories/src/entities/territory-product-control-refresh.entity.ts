import { Column, Entity, PrimaryColumn } from 'typeorm';

export type ControlRefreshStatus = 'ok' | 'over_limit' | 'failed';

// The last automatic rebuild of a channel's controlled range; a status other than ok keeps the saved range.
@Entity()
export class TerritoryProductControlRefresh {
    @PrimaryColumn({ type: 'int' })
    channelId!: number;

    @Column({ type: 'varchar' })
    status!: ControlRefreshStatus;

    @Column({ type: 'timestamp' })
    checkedAt!: Date;

    @Column({ type: 'timestamp', nullable: true })
    changedAt!: Date | null;

    @Column({ type: 'int', default: 0 })
    changedProducts!: number;
}
