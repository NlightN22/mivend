import { Column, Entity, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

// Replicas of the Vendure tables: real entities need a bootstrapped EntityIdStrategy to load.
class TProductCustomFields {
    @Column({ name: 'customFieldsOnsale', type: 'boolean', default: false }) onSale!: boolean;
    @Column({ name: 'customFieldsErpcreatedat', type: 'timestamp', nullable: true })
    erpCreatedAt!: Date | null;
}

@Entity('product')
export class TProduct {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'boolean', default: true }) enabled!: boolean;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
    @Column(() => TProductCustomFields, { prefix: false }) customFields!: TProductCustomFields;
}

@Entity('product_channels_channel')
export class TProductChannel {
    @PrimaryColumn({ type: 'int' }) productId!: number;
    @PrimaryColumn({ type: 'int' }) channelId!: number;
}

@Entity('product_variant')
export class TVariant {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) productId!: number;
    @ManyToOne(() => TProduct) product!: TProduct;
    @Column({ type: 'boolean', default: true }) enabled!: boolean;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
    @Column({ name: 'customFieldsOrganizationid', type: 'int', nullable: true })
    organizationId!: number | null;
}

@Entity('order')
export class TOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) state!: string;
    @Column({ type: 'timestamp', nullable: true }) orderPlacedAt!: Date | null;
}

@Entity('order_line')
export class TOrderLine {
    @PrimaryGeneratedColumn() id!: number;
    @ManyToOne(() => TOrder) order!: TOrder;
    @ManyToOne(() => TVariant) productVariant!: TVariant;
    @Column({ type: 'int' }) quantity!: number;
}

class TLocationCustomFields {
    @Column({ name: 'customFieldsWarehouseerpid', type: 'varchar', nullable: true })
    warehouseErpId!: string | null;
}

@Entity('stock_location')
export class TLocation {
    @PrimaryGeneratedColumn() id!: number;
    @Column(() => TLocationCustomFields, { prefix: false }) customFields!: TLocationCustomFields;
}

class TLevelCustomFields {
    @Column({ name: 'customFieldsErpavailablequantity', type: 'int', nullable: true })
    erpAvailableQuantity!: number | null;
}

@Entity('stock_level')
export class TLevel {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) productVariantId!: number;
    @Column({ type: 'int' }) stockLocationId!: number;
    @Column({ type: 'int' }) stockOnHand!: number;
    @Column({ type: 'int', default: 0 }) stockAllocated!: number;
    @Column(() => TLevelCustomFields, { prefix: false }) customFields!: TLevelCustomFields;
}

@Entity('reservation')
export class TReservation {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) productVariantId!: string;
    @Column({ type: 'varchar' }) stockLocationId!: string;
    @Column({ type: 'int' }) quantity!: number;
    @Column({ type: 'varchar' }) status!: string;
}

@Entity('collection')
export class TCollection {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'boolean', default: false }) isPrivate!: boolean;
}

@Entity('collection_translation')
export class TCollectionTranslation {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) baseId!: number;
    @Column({ type: 'varchar' }) slug!: string;
}

@Entity('facet')
export class TFacet {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) code!: string;
}

@Entity('facet_value')
export class TFacetValue {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) facetId!: number;
    @Column({ type: 'varchar' }) code!: string;
}

@Entity('product_variant_facet_values_facet_value')
export class TVariantFacetValue {
    @PrimaryColumn({ type: 'int' }) productVariantId!: number;
    @PrimaryColumn({ type: 'int' }) facetValueId!: number;
}

@Entity('product_facet_values_facet_value')
export class TProductFacetValue {
    @PrimaryColumn({ type: 'int' }) productId!: number;
    @PrimaryColumn({ type: 'int' }) facetValueId!: number;
}

@Entity('popular_ranking')
export class TPopularRanking {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
    @Column({ type: 'timestamp', default: () => 'now()' }) updatedAt!: Date;
    @Column({ type: 'int', unique: true }) channelId!: number;
    @Column({ type: 'jsonb' }) productIds!: number[];
    @Column({ type: 'timestamptz' }) computedAt!: Date;
}
