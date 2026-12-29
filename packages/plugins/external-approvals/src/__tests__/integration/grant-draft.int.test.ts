import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import { DocumentScopePort } from '@mivend/plugin-price-entry';

import {
    TRUNCATE,
    ctx,
    grantInput,
    seedCounterparties,
    startHarness,
} from './grant-approval-harness';
import type { GrantHarness } from './grant-approval-harness';

// Real Postgres: a draft is never sent, and the request lock makes submit send it exactly once.
let h: GrantHarness;
let ids: string[];
const manager = Object.assign(Object.create(ctx), { userHasPermissions: () => true }) as typeof ctx;

beforeAll(async () => {
    h = await startHarness('external_grant_drafts');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    ids = await seedCounterparties(h.dataSource);
    h.actor.administratorId = '41';
});

const count = async (table: string): Promise<number> =>
    (await h.dataSource.query(`SELECT count(*)::int AS total FROM ${table}`))[0].total;
const sent = (): Promise<number> => count('external_grant_approval_request');
const request = async (): Promise<Record<string, unknown>> =>
    (
        await h.dataSource.query(
            `SELECT status, payload, draft, title, number FROM discount_grant_request`,
        )
    )[0];
const entry = async (): Promise<Record<string, unknown>> =>
    (await h.dataSource.query(`SELECT * FROM discount_registry_entry`))[0];
const allowAll = async (): Promise<void> => undefined;
const submit = (id: string) => h.drafts.submit(manager, id, allowAll);
const save = (input: object, id?: string, uuid?: string) => h.drafts.save(manager, input, id, uuid);

describe('the applicability scope of a renewal', () => {
    it('is inherited once, when the draft appears or the request is filed directly', async () => {
        const inherited: Array<[string, string]> = [];
        const port = new DocumentScopePort();
        port.register({
            outside: async () => new Set(),
            attach: async () => undefined,
            exists: async () => false,
            inherit: async (_c, from, to) => void inherited.push([from, to]),
        });
        Object.assign(h.drafts, { scopes: port });
        Object.assign(h.work, { scopes: port });
        const uuid = randomUUID();
        const renewal = { ...grantInput(ids), supersedesDiscountRuleId: 'portal-old' };

        const first = await save(renewal, undefined, uuid);
        await save(renewal, first.id);
        expect(inherited).toEqual([['portal-old', uuid]]);

        await h.work.file(manager, renewal as never, ids);
        expect(inherited).toHaveLength(2);
        expect(inherited[1][1]).not.toBe(uuid);
        await save(grantInput(ids), undefined, randomUUID());
        expect(inherited).toHaveLength(2);
    });
});

describe('a special terms draft', () => {
    it('saves incomplete, with nothing sent to the approvals service', async () => {
        const saved = await save({ title: 'Winter', counterpartyIds: [ids[0]] });

        expect(saved.status).toBe('draft');
        expect(await sent()).toBe(0);
        expect(await request()).toMatchObject({ status: 'draft', payload: null, title: 'Winter' });
        expect(await entry()).toMatchObject({
            status: 'draft',
            priceTypeCode: null,
            percent: null,
            validFrom: null,
            initiatorAdministratorId: '41',
        });
    });

    it('creates one draft for a repeated or concurrent save with the same uuid', async () => {
        const uuid = randomUUID();
        const [a, b] = await Promise.all([
            save({ title: 'A' }, undefined, uuid),
            save({ title: 'B' }, undefined, uuid),
        ]);
        const again = await save({ title: 'C' }, undefined, uuid);

        expect(new Set([a.id, b.id, again.id]).size).toBe(1);
        expect(await count('discount_grant_request')).toBe(1);
        expect(await count('discount_registry_entry')).toBe(1);
    });

    it('is updated by its id and keeps its number', async () => {
        const first = await save({ title: 'A' });
        const second = await save(grantInput(ids), first.id);

        expect(second.number).toBe(first.number);
        expect(await entry()).toMatchObject({ percent: 7, priceTypeCode: 'WHOLESALE' });
        expect(await sent()).toBe(0);
    });

    it('refuses a value that could never be sent', async () => {
        await expect(save({ percent: 150 })).rejects.toThrow(/percent/);
        await expect(save({ validFrom: '2030-02-01', validTo: '2030-01-01' })).rejects.toThrow(
            /ends before/,
        );
        await expect(save({ counterpartyIds: ['999999'] })).rejects.toThrow(/unknown/);
        expect(await count('discount_grant_request')).toBe(0);
    });

    it('belongs to whoever saved it', async () => {
        const saved = await save(grantInput(ids));
        h.actor.administratorId = '42';

        await expect(save({ title: 'theirs' }, saved.id)).rejects.toThrow(/not found/);
        await expect(submit(saved.id)).rejects.toThrow(/not found/);
        expect(await request()).toMatchObject({ status: 'draft' });
        expect(await sent()).toBe(0);
    });

    it('stays a draft when what is missing is asked for at submit', async () => {
        const saved = await save({ title: 'A', counterpartyIds: ids });

        await expect(submit(saved.id)).rejects.toThrow(/price type/i);
        expect(await request()).toMatchObject({ status: 'draft' });
        expect(await sent()).toBe(0);
    });

    it('is never sent without counterparties: special terms are not company-wide', async () => {
        const saved = await save({ ...grantInput(ids), counterpartyIds: [] });

        await expect(submit(saved.id)).rejects.toThrow('specialTerms.COUNTERPARTIES_REQUIRED');
        expect(await request()).toMatchObject({ status: 'draft' });
        expect(await sent()).toBe(0);
    });

    it('is sent by submit as a new filing is, once, however often it is repeated', async () => {
        const saved = await save(grantInput(ids));

        const first = await submit(saved.id);
        const second = await submit(saved.id);

        expect(first.status).toBe('pending');
        expect(second).toEqual(first);
        expect(await sent()).toBe(1);
        expect(await request()).toMatchObject({ status: 'submitted', draft: null });
        expect(await entry()).toMatchObject({ status: 'pending', percent: 7 });
        await expect(save({ title: 'late' }, saved.id)).rejects.toThrow(/no longer a draft/);
    });

    it('is sent once by two concurrent submits', async () => {
        const saved = await save(grantInput(ids));

        const results = await Promise.all([submit(saved.id), submit(saved.id), submit(saved.id)]);

        expect(new Set(results.map(r => r.status))).toEqual(new Set(['pending']));
        expect(await sent()).toBe(1);
        expect(await count('discount_registry_entry')).toBe(1);
    });

    it('stays a draft when its price type is no longer allowed to the manager', async () => {
        const saved = await save(grantInput(ids));

        await expect(
            h.drafts.submit(manager, saved.id, async () => {
                throw new Error('price type not allowed');
            }),
        ).rejects.toThrow(/not allowed/);
        expect(await request()).toMatchObject({ status: 'draft' });
        expect(await sent()).toBe(0);
    });

    it('keeps the missed-commitment note through save and submit and tells the approver', async () => {
        const saved = await save({ ...grantInput(ids), commitmentMissAction: 'recalculate' });
        expect(await entry()).toMatchObject({ commitmentMissAction: 'recalculate' });

        await submit(saved.id);

        expect(await entry()).toMatchObject({ commitmentMissAction: 'recalculate' });
        const [sentRow] = await h.dataSource.query(
            `SELECT "requestBody" FROM external_grant_approval_request`,
        );
        expect(sentRow.requestBody.discountGrant.unmetConsequence).toBe('recalculate');
        await expect(save({ commitmentMissAction: 'fine' as never })).rejects.toThrow(/Unknown/);
    });

    it('refuses a counterparty of another partner and keeps a chosen partner on the draft', async () => {
        const [partner] = await h.dataSource.query(
            `INSERT INTO partner (uuid, number, name) VALUES ($1, '1', 'Partner 1') RETURNING id`,
            [randomUUID()],
        );
        await h.dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom")
             VALUES ($1, $2, '2000-01-01')`,
            [partner.id, ids[0]],
        );
        const partnerId = String(partner.id);

        await expect(save({ partnerId, counterpartyIds: ids })).rejects.toThrow(/does not belong/);
        const saved = await save({ partnerId });
        expect(await entry()).toMatchObject({ partnerIds: [partnerId] });
        await expect(save({ ...grantInput([ids[0]]), partnerId }, saved.id)).resolves.toMatchObject(
            { status: 'draft' },
        );
        await expect(submit(saved.id)).resolves.toMatchObject({ status: 'pending' });
    });
});
