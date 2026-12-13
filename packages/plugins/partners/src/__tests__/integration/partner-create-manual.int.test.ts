import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntityNotFoundError } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { Partner } from '../../entities/partner.entity';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerSite } from '../../entities/partner-site.entity';
import { PartnerRefusalError } from '../../partner-errors';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the manual creation rules, the atomic site links and one partner per counterparty under a race.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partner_create_manual');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const create = (
    counterpartyId: number,
    extra: object = {},
): ReturnType<typeof f.write.createManual> =>
    f.write.createManual(f.ctx, {
        counterpartyId: String(counterpartyId),
        responsibleAdministratorId: '1',
        ...extra,
    });
const partners = (): Promise<number> => f.dataSource.getRepository(Partner).count();
const code = (error: unknown): unknown =>
    (error as { extensions?: { code?: string } }).extensions?.code;

describe('manual partner creation', () => {
    it('refuses a counterparty without a valid tax id and creates nothing', async () => {
        for (const inn of [null, '', '123', '1111111111']) {
            const id = await f.counterparty(`No tax ${inn}`);
            await f.dataSource.getRepository(Counterparty).update(id, { inn });
            const error = await create(id).catch((e: unknown) => e);
            expect(error).toBeInstanceOf(PartnerRefusalError);
            expect(code(error)).toBe('PARTNER_COUNTERPARTY_TAX_ID_INVALID');
        }
        expect(await partners()).toBe(0);
    });

    it('refuses a missing manager', async () => {
        const id = await f.counterparty('Own');
        const error = await f.write
            .createManual(f.ctx, { counterpartyId: String(id) })
            .catch((e: unknown) => e);
        expect(code(error)).toBe('PARTNER_RESPONSIBLE_REQUIRED');
        expect(await partners()).toBe(0);
    });

    it('links foreign sites in the same transaction and treats own sites as derived', async () => {
        const own = await f.counterparty('Own');
        const other = await f.counterparty('Other');
        const ownSite = await f.site(own);
        const foreignSite = await f.site(other);
        const created = await create(own, {
            siteIds: [String(ownSite.id), String(foreignSite.id)],
        });
        const rows = await f.dataSource.getRepository(PartnerSite).find();
        expect(rows.map(r => [r.partnerId, r.siteId])).toEqual([
            [Number(created.id), Number(foreignSite.id)],
        ]);
        const sites = await f.siteRead.sitesOfPartner(f.ctx, Number(created.id), {});
        expect(sites.totalItems).toBe(2);
    });

    it('creates a partner without sites', async () => {
        const created = await create(await f.counterparty('Own'));
        expect(await f.dataSource.getRepository(PartnerSite).count()).toBe(0);
        expect((await f.read.get(f.ctx, Number(created.id)))?.responsibleAdministratorId).toBe('1');
    });

    it('rolls the partner back when a site cannot be linked', async () => {
        const own = await f.counterparty('Own');
        const other = await f.counterparty('Other');
        const good = await f.site(other);
        await expect(create(own, { siteIds: [String(good.id), '999999'] })).rejects.toBeInstanceOf(
            EntityNotFoundError,
        );
        f.state.unwritableCounterparties = [other];
        await expect(create(own, { siteIds: [String(good.id)] })).rejects.toBeDefined();
        f.state.unwritableCounterparties = [];
        f.state.hiddenCounterparties = [other];
        await expect(create(own, { siteIds: [String(good.id)] })).rejects.toBeInstanceOf(
            EntityNotFoundError,
        );
        expect(await partners()).toBe(0);
        expect(await f.dataSource.getRepository(PartnerCounterparty).count()).toBe(0);
        expect(await f.dataSource.getRepository(PartnerSite).count()).toBe(0);
    });

    it('lets one of two concurrent creations for the same counterparty win', async () => {
        const id = await f.counterparty('Own');
        const results = await Promise.allSettled([create(id), create(id), create(id)]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results.filter(r => r.status === 'rejected')) {
            expect(code((r as PromiseRejectedResult).reason)).toBe(
                'PARTNER_COUNTERPARTY_ALREADY_LINKED',
            );
        }
        expect(await partners()).toBe(1);
        expect(await f.dataSource.getRepository(PartnerCounterparty).count()).toBe(1);
    });
});

describe('creation candidates', () => {
    it('shows the tax id verdict and the partner that already holds a counterparty', async () => {
        const free = await f.counterparty('Candidate free');
        const held = await f.counterparty('Candidate held');
        const bad = await f.counterparty('Candidate bad');
        await f.dataSource.getRepository(Counterparty).update(bad, { inn: '12' });
        const partner = await create(held);
        const found = await f.candidates.search(f.ctx, { search: 'Candidate' });
        const byId = new Map(found.map(c => [c.counterpartyId, c]));
        expect(byId.get(free)).toMatchObject({ linked: false, taxIdDefect: null, partnerId: null });
        expect(byId.get(bad)?.taxIdDefect).toBe('WRONG_LENGTH');
        expect(byId.get(held)).toMatchObject({ linked: true, partnerId: Number(partner.id) });
    });

    it('hides the partner outside the caller scope but still marks the counterparty linked', async () => {
        const held = await f.counterparty('Candidate scoped');
        await create(held);
        f.state.scope = { kind: 'own', administratorId: 2 };
        const [row] = await f.candidates.search(f.ctx, { counterpartyId: held });
        expect(row).toMatchObject({ linked: true, partnerId: null, partnerName: null });
    });

    it('caps a broad search at 20 rows without an error and returns exactly 20 for 20 matches', async () => {
        await f.counterparty('Capped one');
        await f.bulkCounterparties(19, null);
        const twenty = await f.candidates.search(f.ctx, { search: 'Capped' });
        expect(twenty).toHaveLength(20);
        await f.bulkCounterparties(1, null);
        const twentyOne = await f.candidates.search(f.ctx, { search: 'Capped' });
        expect(twentyOne).toHaveLength(20);
    });

    it('answers nothing for an empty search', async () => {
        expect(await f.candidates.search(f.ctx, { search: ' ' })).toEqual([]);
    });
});
