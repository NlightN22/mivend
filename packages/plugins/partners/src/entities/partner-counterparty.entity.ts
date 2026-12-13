import { Column, Entity, Exclusion, Index, PrimaryGeneratedColumn } from 'typeorm';

export const PARTNER_COUNTERPARTY_EXCLUSION = 'EXC_partner_counterparty_overlap';

// A counterparty belongs to one partner at a time: the constraint refuses overlapping periods (needs btree_gist).
@Entity()
@Exclusion(
    PARTNER_COUNTERPARTY_EXCLUSION,
    `USING gist ("counterpartyId" WITH =, daterange("validFrom", "validTo") WITH &&)`,
)
@Index('IDX_partner_counterparty_partner', ['partnerId'])
@Index('IDX_partner_counterparty_start', ['counterpartyId', 'validFrom'])
@Index('IDX_partner_counterparty_open', ['counterpartyId'], {
    unique: true,
    where: '"validTo" IS NULL',
})
export class PartnerCounterparty {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'varchar', nullable: true })
    createdByAdministratorId!: string | null;
}
