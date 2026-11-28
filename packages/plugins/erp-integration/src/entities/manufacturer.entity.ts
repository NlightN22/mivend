import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';
import { SearchKeyColumn } from 'shared';

// ProductChanged.manufacturer is an ERP directory GUID, not the display name (OpenAPI doc is wrong).
// Name backfills from attributes['Производитель'].raw; never cleared to null by later events.
@Entity()
export class Manufacturer extends VendureEntity {
    constructor(input?: DeepPartial<Manufacturer>) {
        super(input);
    }

    // ERP directory GUID is the stable identity; the display name can change, so never key on it.
    // Same own-id plus indexed erpId pattern as Warehouse and ProductTaxCodeFlag.
    @Index({ unique: true })
    @Column({ type: 'varchar' })
    externalId!: string;

    @Column({ type: 'varchar', nullable: true })
    name!: string | null;

    @SearchKeyColumn()
    searchKey!: string | null;

    // Cleared by an ERP deletion/deactivation; the row and name stay so products remain labelled.
    @Column({ type: 'boolean', default: true })
    isActive!: boolean;

    // ERP id of the parent group; a soft link, set only from the manufacturer stream.
    @Column({ type: 'varchar', nullable: true })
    parentExternalId!: string | null;
}
