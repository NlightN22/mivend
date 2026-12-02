import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Derived from the rules (never edited by hand): the effective product periods of a product territory.
@Entity()
@Index('IDX_territory_product_range_start', ['territoryId', 'productId', 'validFrom'], {
    unique: true,
})
@Index('IDX_territory_product_range_product', ['productId'])
export class TerritoryProductRange {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'int' })
    territoryId!: number;

    @Column({ type: 'int' })
    productId!: number;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
