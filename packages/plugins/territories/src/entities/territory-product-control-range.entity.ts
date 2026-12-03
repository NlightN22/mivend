import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Derived from the control rules (never edited by hand): the effective periods of the products a channel controls.
@Entity()
@Index('IDX_territory_product_control_range_start', ['channelId', 'productId', 'validFrom'], {
    unique: true,
})
export class TerritoryProductControlRange {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'int' })
    channelId!: number;

    @Column({ type: 'int' })
    productId!: number;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;
}
