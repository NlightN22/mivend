import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    Column,
    DataSource,
    Entity,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
} from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { TradingPoint } from '../../entities/trading-point.entity';
import { PartnerSiteService } from '../../partner-site.service';

@Entity('counterparty')
class CpRow {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'varchar', nullable: true }) fullName!: string | null;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
}

@Entity('partner_counterparty')
class LinkRow {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'date' }) validFrom!: string;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('partner_site')
class SiteLinkRow {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'int' }) partnerId!: number;
    @Column({ type: 'int' }) siteId!: number;
    @Column({ type: 'date' }) validFrom!: string;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
}

@Entity('trading_point')
class PointRow {
    @PrimaryGeneratedColumn('increment') id!: number;
    @Column({ type: 'int' }) counterpartyId!: number;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'varchar' }) address!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'varchar', default: 'active' }) customerStatus!: string;
    @OneToMany(() => ContactRow, c => c.tradingPoint, { eager: true })
    contacts!: ContactRow[];
}

@Entity('contact_person')
class ContactRow {
    @PrimaryGeneratedColumn('increment') id!: number;
    @ManyToOne(() => PointRow, tp => tp.contacts, { onDelete: 'CASCADE' })
    @JoinColumn()
    tradingPoint!: PointRow;
    @Column({ type: 'varchar' }) name!: string;
}

const { schema, extra } = testSchemaOptions('partner_site');
const shop = { apiType: 'shop' } as unknown as RequestContext;
const admin = { apiType: 'admin' } as unknown as RequestContext;
let db: DataSource;
let hidden = new Set<string>();
let service: PartnerSiteService;

function connection(): TransactionalConnection {
    const base = createTestConnection(db);
    return {
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(c, (entity === TradingPoint ? PointRow : entity) as never),
    } as unknown as TransactionalConnection;
}

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [CpRow, LinkRow, SiteLinkRow, PointRow, ContactRow],
        synchronize: true,
    });
    await db.initialize();
    service = new PartnerSiteService(connection(), {
        findOneVisible: async (_c: unknown, id: string) => (hidden.has(String(id)) ? null : { id }),
    } as never);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

const cp = async (name: string, isActive = true): Promise<string> =>
    String((await db.getRepository(CpRow).save({ shortName: name, isActive })).id);
const link = (
    partnerId: number,
    counterpartyId: string,
    validTo: string | null = null,
): Promise<LinkRow> =>
    db.getRepository(LinkRow).save({
        partnerId,
        counterpartyId: Number(counterpartyId),
        validFrom: '2020-01-01',
        validTo,
    });
const site = async (counterpartyId: string, name: string, over: Partial<PointRow> = {}) =>
    String(
        (
            await db.getRepository(PointRow).save({
                counterpartyId: Number(counterpartyId),
                name,
                address: `${name} street`,
                ...over,
            })
        ).id,
    );

let own: string;
let sibling: string;
let stranger: string;

beforeEach(async () => {
    hidden = new Set();
    for (const t of [
        'contact_person',
        'trading_point',
        'partner_counterparty',
        'partner_site',
        'counterparty',
    ])
        await db.query(`TRUNCATE ${t} RESTART IDENTITY CASCADE`);
    own = await cp('Own');
    sibling = await cp('Sibling');
    stranger = await cp('Stranger');
    await link(1, own);
    await link(1, sibling);
    await link(2, stranger);
});

describe('PartnerSiteService (real Postgres)', () => {
    it('lists own sites first, then those of the partner other counterparties, never another partner', async () => {
        await site(sibling, 'A sibling site');
        await site(own, 'Z own site');
        await site(stranger, 'Stranger site');
        const sites = await service.findForCounterparty(shop, own);
        expect(sites.map(s => [s.point.name, s.own, s.counterpartyName])).toEqual([
            ['Z own site', true, 'Own'],
            ['A sibling site', false, 'Sibling'],
        ]);
    });

    it('skips hidden, inactive and address-less sites and an inactive sibling counterparty', async () => {
        await site(sibling, 'hidden', { customerStatus: 'hidden' });
        await site(sibling, 'inactive', { isActive: false });
        await site(sibling, 'no address', { address: '' });
        const dead = await cp('Dead', false);
        await link(1, dead);
        await site(dead, 'dead site');
        await site(sibling, 'fine');
        expect((await service.findForCounterparty(shop, own)).map(s => s.point.name)).toEqual([
            'fine',
        ]);
    });

    it('includes a site linked directly to the partner, even of a counterparty outside it', async () => {
        const direct = await site(stranger, 'direct site');
        await db
            .getRepository(SiteLinkRow)
            .save({ partnerId: 1, siteId: Number(direct), validFrom: '2020-01-01' });
        const found = await service.findForCounterparty(shop, own);
        expect(found.map(s => [s.point.name, s.own, s.counterpartyName])).toEqual([
            ['direct site', false, 'Stranger'],
        ]);
        await db
            .getRepository(SiteLinkRow)
            .update({ siteId: Number(direct) }, { validTo: '2021-01-01' });
        expect(await service.findForCounterparty(shop, own)).toEqual([]);
    });

    it('ignores a link that has ended', async () => {
        const gone = await cp('Gone');
        await link(1, gone, '2021-01-01');
        await site(gone, 'gone site');
        expect(await service.findForCounterparty(shop, own)).toEqual([]);
    });

    it('find answers null for a site of another partner or a missing one', async () => {
        const mine = await site(sibling, 'mine');
        const theirs = await site(stranger, 'theirs');
        expect((await service.find(shop, own, mine))?.own).toBe(false);
        expect(await service.find(shop, own, theirs)).toBeNull();
        expect(await service.find(shop, own, '9999')).toBeNull();
    });

    it('a staff caller sees only siblings the scope lets them see', async () => {
        await site(sibling, 'sibling site');
        await site(own, 'own site');
        hidden.add(sibling);
        expect((await service.findForCounterparty(admin, own)).map(s => s.point.name)).toEqual([
            'own site',
        ]);
        hidden = new Set();
        expect(await service.findForCounterparty(admin, own)).toHaveLength(2);
    });
});
