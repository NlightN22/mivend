import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import { Contract, ContractTypeSetting, chooseOrderContract } from '@mivend/plugin-counterparty';

import {
    PartnerNotReadyWorklistService,
    type NotReadyArgs,
} from '../../partner-not-ready-worklist.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the SQL not-ready predicate must stay the twin of chooseOrderContract.
let f: PartnerFixture;
let worklist: PartnerNotReadyWorklistService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_not_ready_worklist');
    await f.dataSource.query(
        `CREATE TABLE "customer" ("id" serial PRIMARY KEY, "customFieldsCounterpartyid" varchar);
         CREATE TABLE "order" ("id" serial PRIMARY KEY, "customerId" integer,
            "customFieldsCounterpartyid" varchar, "orderPlacedAt" timestamp)`,
    );
    worklist = new PartnerNotReadyWorklistService(f.connection, f.counterpartyService);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "order", "customer" RESTART IDENTITY');
    await f.dataSource.query('TRUNCATE "contract_type_setting"');
    await f.dataSource
        .getRepository(ContractTypeSetting)
        .save(new ContractTypeSetting({ code: 'agency', nonCredit: true } as never));
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

let seq = 0;
const contract = async (counterpartyId: number, over: Partial<Contract> = {}): Promise<void> => {
    seq += 1;
    await f.dataSource.getRepository(Contract).save(
        new Contract({
            erpId: `k-${seq}`,
            number: `N-${seq}`,
            counterpartyId: String(counterpartyId),
            organizationId: 'org-1',
            priceTypeId: 'pt',
            contractType: 'credit',
            contractKind: 'main',
            isActive: true,
            ...over,
        } as never),
    );
};
const order = async (counterpartyId: number, monthsAgo: number): Promise<void> => {
    await f.dataSource.query(
        `INSERT INTO "order" ("customFieldsCounterpartyid", "orderPlacedAt")
         VALUES ($1, now() - ($2 || ' months')::interval)`,
        [String(counterpartyId), String(monthsAgo)],
    );
};
const list = (args: NotReadyArgs = {}): ReturnType<PartnerNotReadyWorklistService['list']> =>
    worklist.list(f.ctx, args);
const names = async (args: NotReadyArgs = {}): Promise<string[]> =>
    (await list(args)).items.map(i => i.name);

describe('counterparties not ready for an order', () => {
    it('lists no contract, only inactive, non-credit only, no organization; never a ready one', async () => {
        const none = await f.counterparty('No contract');
        const inactive = await f.counterparty('Inactive contract');
        const nonCredit = await f.counterparty('Non-credit only');
        const noOrg = await f.counterparty('No organization');
        const ready = await f.counterparty('Ready');
        await contract(inactive, { isActive: false });
        await contract(nonCredit, { contractType: 'agency' });
        await contract(noOrg, { organizationId: '' });
        await contract(ready);
        expect((await names()).sort()).toEqual(
            ['Inactive contract', 'No contract', 'No organization', 'Non-credit only'].sort(),
        );
        const [row] = (await list({ filter: { shortName: { eq: 'No contract' } } as never })).items;
        expect(row).toMatchObject({ counterpartyId: none, reasons: ['no-usable-contract'] });
    });

    it('is the twin of chooseOrderContract for every counterparty', async () => {
        const ids = [
            await f.counterparty('a'),
            await f.counterparty('b'),
            await f.counterparty('c'),
            await f.counterparty('d'),
        ];
        await contract(ids[1], { isActive: false });
        await contract(ids[2], { contractType: 'agency' });
        await contract(ids[3], { validTo: '2020-01-01' });
        const contracts = await f.dataSource.getRepository(Contract).find();
        const expected = ids.filter(
            id =>
                chooseOrderContract(
                    String(id),
                    null,
                    null,
                    contracts.filter(
                        c => c.counterpartyId === String(id) && c.contractType !== 'agency',
                    ),
                ) === null,
        );
        const got = (await list()).items.map(i => i.counterpartyId);
        expect(got.sort()).toEqual(expected.sort());
    });

    it('reports a missing ERP id and ignores inactive counterparties', async () => {
        const noErp = await f.counterparty('No erp id');
        await f.dataSource.query(`UPDATE counterparty SET "erpId" = '' WHERE id = $1`, [noErp]);
        await contract(noErp);
        const off = await f.counterparty('Switched off');
        await f.dataSource.query(`UPDATE counterparty SET "isActive" = false WHERE id = $1`, [off]);
        const items = (await list()).items;
        expect(items.map(i => i.name)).toEqual(['No erp id']);
        expect(items[0].reasons).toEqual(['counterparty-without-erp-id']);
        expect(await names({ reason: 'no-usable-contract' })).toEqual([]);
    });

    it('puts counterparties with orders in 12 months first, latest order first', async () => {
        const never = await f.counterparty('Never');
        const old = await f.counterparty('Old order');
        const recent = await f.counterparty('Recent');
        const earlier = await f.counterparty('Earlier');
        await order(old, 20);
        await order(recent, 1);
        await order(earlier, 6);
        await order(earlier, 7);
        const items = (await list()).items;
        expect(items.map(i => i.name)).toEqual(['Recent', 'Earlier', 'Never', 'Old order']);
        expect(items.map(i => i.ordersLast12Months)).toEqual([1, 2, 0, 0]);
        expect(items[3].lastOrderAt).not.toBeNull();
        expect(items[2].lastOrderAt).toBeNull();
        expect(never).toBeGreaterThan(0);
        expect(await names({ hadOrders: true })).toEqual(['Recent', 'Earlier']);
        expect(await names({ hadOrders: false })).toEqual(['Never', 'Old order']);
    });

    it('shows the current partner and leaves a counterparty without one empty', async () => {
        const own = await f.counterparty('With partner');
        await f.write.create(f.ctx, {
            counterpartyId: String(own),
            name: 'Partner A',
            responsibleAdministratorId: '1',
        });
        await f.counterparty('Alone');
        const byName = new Map((await list()).items.map(i => [i.name, i]));
        expect(byName.get('With partner')).toMatchObject({ partnerName: 'Partner A' });
        expect(byName.get('With partner')?.partnerId).not.toBeNull();
        expect(byName.get('Alone')).toMatchObject({ partnerId: null, partnerName: '' });
    });

    it('never returns a counterparty outside the caller scope', async () => {
        await f.counterparty('Visible');
        const hidden = await f.counterparty('Hidden');
        f.state.scope = { kind: 'manager', administratorId: 1 };
        f.state.hiddenCounterparties = [hidden];
        const page = await list();
        expect(page.items.map(i => i.name)).toEqual(['Visible']);
        expect(page.totalItems).toBe(1);
    });

    it('bounds a page at 50 and pages with skip', async () => {
        await f.counterparty('Template');
        await f.bulkCounterparties(60, null);
        const first = await list({ take: 500 });
        expect(first.items).toHaveLength(50);
        expect(first.totalItems).toBeGreaterThanOrEqual(60);
        const second = await list({ take: 500, skip: 50 });
        expect(second.items.length).toBeGreaterThan(0);
        expect(second.items.map(i => i.counterpartyId)).not.toContain(
            first.items[0].counterpartyId,
        );
        expect((await list({ take: 0 })).items).toEqual([]);
    });
});
