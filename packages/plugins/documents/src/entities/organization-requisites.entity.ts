import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';
import { SearchKeyColumn } from 'shared';

export interface OrganizationSignatory {
    role: string;
    roleLabel: string;
    personName: string;
    position: string | null;
}

@Entity()
@Index(['erpId'], { unique: true })
export class OrganizationRequisites extends VendureEntity {
    constructor(input?: DeepPartial<OrganizationRequisites>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    erpId!: string;

    @Column({ type: 'varchar' })
    legalName!: string;

    @SearchKeyColumn()
    searchKey!: string | null;

    // Nullable: a row may be created before its requisites arrive; never fabricate a placeholder.
    @Column({ type: 'varchar', nullable: true })
    inn!: string | null;

    @Column({ type: 'varchar', nullable: true })
    kpp!: string | null;

    @Column({ type: 'varchar', nullable: true })
    ogrn!: string | null;

    @Column({ type: 'varchar', nullable: true })
    legalAddress!: string | null;

    @Column({ type: 'varchar', nullable: true })
    bankName!: string | null;

    @Column({ type: 'varchar', nullable: true })
    bankAccount!: string | null;

    @Column({ type: 'varchar', nullable: true })
    bankBik!: string | null;

    @Column({ type: 'varchar', nullable: true })
    correspondentAccount!: string | null;

    @Column({ type: 'varchar', nullable: true })
    signatoryName!: string | null;

    @Column({ type: 'varchar', nullable: true })
    signatoryTitle!: string | null;

    @Column({ type: 'varchar', nullable: true })
    phone!: string | null;

    // Portal-owned: the stream never writes it.
    @Column({ type: 'varchar', nullable: true })
    edoId!: string | null;

    // Portal-owned: the basis the head signs contracts on (the signer's name and position come from the ERP).
    @Column({ type: 'varchar', nullable: true })
    signerBasis!: string | null;

    // Portal-owned: the e-mail printed in the requisites of contracts.
    @Column({ type: 'varchar', nullable: true })
    email!: string | null;

    // BankAccountChanged entity id of the organization's primary account; the bank columns are derived from it.
    @Index()
    @Column({ type: 'varchar', nullable: true })
    mainBankAccountId!: string | null;

    // Latest ERP signatory list; role is the ERP enum name (e.g. head, chief accountant).
    @Column({ type: 'simple-json', nullable: true })
    signatories!: OrganizationSignatory[] | null;

    @Column({ type: 'boolean', default: true })
    isActive!: boolean;

    // ERP flag "controls stock per organization"; null = the ERP never said (not the same as false).
    @Column({ type: 'boolean', nullable: true })
    controlsStock!: boolean | null;

    // Set only via the Admin API, never by ERP push: the logo is branding, not ERP data.
    // Kept out of the ERP-pushed shape so a routine requisites upsert cannot overwrite it.
    @Column({ type: 'varchar', nullable: true })
    logoAssetId!: string | null;
}

// Narrowed type document generation needs — DocumentsService.assertRequisitesComplete proves the
// required fields (see requisites-completeness.ts) are non-null; address, kpp, phone are optional.
export type CompleteOrganizationRequisites = OrganizationRequisites & {
    inn: string;
    bankName: string;
    bankBik: string;
    bankAccount: string;
};
