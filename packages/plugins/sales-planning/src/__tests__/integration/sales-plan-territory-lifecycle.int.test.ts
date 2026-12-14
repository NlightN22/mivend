import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { asGraphql } from '../as-graphql';
import { territoryHarness, type TerritoryHarness } from './territory-harness';

// Real Postgres: a territory plan from creation to approved, with the arguments as GraphQL hands them over.
let h: TerritoryHarness;

beforeAll(async () => {
    h = await territoryHarness('sales_plan_territory_lifecycle');
});
afterAll(() => h.close());
beforeEach(() => h.reset());

const UPDATE = `mutation ($versionId: ID!, $changes: [SalesPlanLineChangeInput!]!) {
    updateSalesPlanLines(versionId: $versionId, changes: $changes) { id } }`;
const CHANGE = `mutation ($versionId: ID!, $parentLineId: ID!, $upserts: [SalesPlanLineUpsertInput!]!, $removeLineIds: [ID!]!) {
    changeSalesPlanLinesUnder(versionId: $versionId, parentLineId: $parentLineId, upserts: $upserts, removeLineIds: $removeLineIds) { id } }`;

async function setAmounts(versionId: number, amounts: Record<string, number>): Promise<void> {
    const changes = [];
    for (const [subject, amount] of Object.entries(amounts))
        changes.push({ lineId: String(await h.lineId(subject)), targetAmount: amount, amount });
    const args = asGraphql(UPDATE, { versionId: String(versionId), changes });
    await h.resolver.updateSalesPlanLines(h.ctx, args as never);
}

const goUp = async (who: string, subject: string): Promise<void> => {
    await h.submit(who, subject);
    await h.approve(subject);
};

describe('line edits as GraphQL sends them', () => {
    it('updates amounts by the line id', async () => {
        const { versionId } = await h.create();
        h.as('head');
        await setAmounts(versionId, { 'dept-1': 900, c1: 100 });
        expect(await h.amountOf('c1')).toBe(100);
    });

    it('edits a line and adds one below a named parent', async () => {
        const { versionId } = await h.create();
        h.as('head');
        const kind = 'partner';
        const args = asGraphql(CHANGE, {
            versionId: String(versionId),
            parentLineId: String(await h.lineId('head-2')),
            upserts: [
                {
                    lineId: String(await h.lineId('c1')),
                    kind,
                    subjectId: 'c1',
                    metric: 'turnover',
                    amount: 70,
                },
                {
                    key: 'n',
                    parentLineId: String(await h.lineId('head-2')),
                    kind: 'manager',
                    subjectId: 'mgr-4',
                    metric: 'turnover',
                    targetAmount: 5,
                    amount: 5,
                },
            ],
            removeLineIds: [],
        });
        await h.resolver.changeSalesPlanLinesUnder(h.ctx, args as never);
        expect(await h.amountOf('c1')).toBe(70);
        expect(await h.amountOf('mgr-4')).toBe(5);
    });
});

describe('a territory plan goes up to approved', () => {
    it('manager, then the head (the plan owner), then the department', async () => {
        const { versionId } = await h.create();
        h.as('head');
        const amounts = { 'dept-1': 700, 'head-2': 700, 'mgr-3': 700, c1: 300, c2: 400 };
        await setAmounts(versionId, amounts);
        await goUp('manager', 'mgr-3');
        expect(await h.partOf('head', versionId, 'head-2')).toMatchObject({
            canSubmit: true,
            blockedReason: null,
        });
        expect(await h.partOf('director', versionId, 'head-2')).toMatchObject({
            canSubmit: false,
            blockedReason: 'NOT_OWNER',
        });
        await goUp('head', 'head-2');
        await goUp('head', 'dept-1');
        expect(await h.statusOf(versionId)).toBe('approved');
    });

    it('lets the director send the department package after the head package', async () => {
        const { versionId } = await h.create();
        await goUp('manager', 'mgr-3');
        await goUp('head', 'head-2');
        await goUp('director', 'dept-1');
        expect(await h.statusOf(versionId)).toBe('approved');
    });

    it('does not hand the head or the director the part of the assignee', async () => {
        await h.create();
        await expect(h.submit('head', 'mgr-3')).rejects.toThrow();
        await expect(h.submit('director', 'mgr-3')).rejects.toThrow();
    });

    it('lets a head who is the assignee send both own parts', async () => {
        const { versionId } = await h.create({ assigneeAdministratorId: '2' });
        await goUp('head', 'head-2:manager');
        await goUp('head', 'head-2:head');
        await goUp('head', 'dept-1');
        expect(await h.statusOf(versionId)).toBe('approved');
    });

    it('needs only the department package when nobody is assigned', async () => {
        const { versionId } = await h.create({ assigneeAdministratorId: null });
        await expect(h.submit('head', 'head-2')).rejects.toThrow(/nothing|no lines/);
        await goUp('head', 'dept-1');
        expect(await h.statusOf(versionId)).toBe('approved');
    });

    it('does not make the head wait for an assignee without customers', async () => {
        const { versionId } = await h.create({ memberPartnerUuids: [] });
        await goUp('head', 'head-2');
        await goUp('head', 'dept-1');
        expect(await h.statusOf(versionId)).toBe('approved');
    });
});
