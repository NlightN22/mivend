import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// A site may serve 0..N partners and a partner owns 0..N sites; one open link per pair, closed links keep the history.
@Entity()
@Index('IDX_partner_site_partner', ['partnerId'])
@Index('IDX_partner_site_site', ['siteId'])
@Index('IDX_partner_site_open', ['partnerId', 'siteId'], {
    unique: true,
    where: '"validTo" IS NULL',
})
export class PartnerSite {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'int' })
    partnerId!: number;

    @Column({ type: 'int' })
    siteId!: number;

    @Column({ type: 'date' })
    validFrom!: string;

    @Column({ type: 'date', nullable: true })
    validTo!: string | null;

    @Column({ type: 'varchar', nullable: true })
    createdByAdministratorId!: string | null;
}
