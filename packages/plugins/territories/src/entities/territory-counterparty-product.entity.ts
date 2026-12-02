import { Column, Entity, Exclusion, Index, PrimaryGeneratedColumn } from 'typeorm';

export const COUNTERPARTY_PRODUCT_EXCLUSION = 'EXC_territory_counterparty_product_overlap';

// One row per member period crossed with a range period, product territories only. The constraint makes an overlap
// of one counterparty's product in a channel impossible to save (needs btree_gist, installed by the migration).
@Entity()
@Exclusion(
    COUNTERPARTY_PRODUCT_EXCLUSION,
    `USING gist ("counterpartyId" WITH =, "channelId" WITH =, "productId" WITH =, daterange("validFrom", "validTo") WITH &&)`,
)
@Index('IDX_territory_counterparty_product_territory', ['territoryId', 'counterpartyId'])
export class TerritoryCounterpartyProduct {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'int' })
    counterpartyId!: number;

    @Column({ type: 'int' })
    channelId!: number;

    @Column({ type: 'int' })
    productId!: number;

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
