import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    block,
    carry,
    createAnnexHarness,
    ctx,
    type AnnexHarness,
} from './equipment-annex-harness';
import type { EquipmentSettlementInput } from '../../contract-forms/equipment-settlement.service';

vi.mock('../../contract-forms/contract-form-source', () => ({
    loadCounterparty: async () => ({ legalName: 'Buyer', inn: '1', legalAddress: 'A' }),
    loadOrganization: async () => null,
    loadPriceTypeName: async () => null,
    withScopeNames: async (_c: unknown, _x: unknown, rows: unknown[]) => rows,
}));

// Real Postgres: the act is filed pending, the annex is settled only by the approved answer, under the annex lock.
let h: AnnexHarness;
const act = (
    annexUuid: string,
    outcome: string,
    more: Record<string, unknown> = {},
): EquipmentSettlementInput => ({ annexUuid, outcome, language: 'ru', ...more });
const carryAct = (annexUuid: string): EquipmentSettlementInput =>
    act(annexUuid, 'carry_over', { carryOver: carry });
const annexRow = (uuid: string): Promise<Record<string, unknown>> =>
    h.one(`SELECT * FROM contract_document WHERE uuid = $1`, [uuid]);

beforeAll(async () => {
    h = await createAnnexHarness('contract_equipment_settlement');
});
afterAll(() => h.close());
beforeEach(() => h.reset());

describe('issuing the settlement act', () => {
    it('files a pending act with the frozen facts and leaves the annex open', async () => {
        const annex = await h.original();
        const row = await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        expect(row).toMatchObject({
            templateKind: 'contract-equipment-settlement-act',
            actAnnexUuid: annex.uuid,
            actOutcome: 'write_off',
            actState: 'pending',
        });
        expect(row.actDetails).toMatchObject({
            amountMinor: '900000',
            carryOverCount: null,
            equipment: { valueMinor: '1250050', writtenOffMinor: '350050', termEnd: '2030-01-09' },
        });
        expect(await annexRow(annex.uuid)).toMatchObject({ settlement: null, settledAt: null });
        expect(await h.count()).toBe(2);
    });

    it('reserves the next annex number for a carry-over but issues no annex yet', async () => {
        const annex = await h.original();
        const row = await h.settlements.issue(ctx, carryAct(annex.uuid));
        expect(row.actDetails?.carryOver?.number).toMatch(/^\d+$/);
        expect(row.actDetails?.carryOverCount).toBe(0);
        expect(h.state.values.at(-1)?.outcomeText).toContain(row.actDetails?.carryOver?.number);
        expect(await h.count()).toBe(2);
    });

    it('counts the earlier carry-overs of the chain', async () => {
        const first = await h.original();
        const a1 = await h.settlements.issue(ctx, carryAct(first.uuid));
        await h.apply.applyResult(ctx, a1.uuid, 'approved');
        const second = await annexRow(a1.actDetails?.carryOver?.uuid as string);
        const a2 = await h.settlements.issue(ctx, carryAct(String(second.uuid)));
        expect(a2.actDetails?.carryOverCount).toBe(1);
    });

    it('refuses a second act while one waits, and a settled or repaid annex', async () => {
        const annex = await h.original();
        await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        await expect(
            h.settlements.issue(ctx, act(annex.uuid, 'return', { returnedEquipment: 'x' })),
        ).rejects.toThrow(/waiting for approval/);
        const fresh = await h.original();
        h.state.blocks = [{ ...block, shortfallMinor: '0' }];
        await expect(h.settlements.issue(ctx, act(fresh.uuid, 'write_off'))).rejects.toThrow(
            /no unrepaid part/,
        );
        expect(await h.count()).toBe(3);
    });

    it('files exactly one act when eight staff members issue at once', async () => {
        const annex = await h.original();
        const results = await Promise.allSettled(
            Array.from({ length: 8 }, () => h.settlements.issue(ctx, carryAct(annex.uuid))),
        );
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results.filter(r => r.status === 'rejected')) {
            expect(String((r as PromiseRejectedResult).reason)).toMatch(/waiting for approval/);
        }
        expect(await h.count()).toBe(2);
    });

    it('allows a new act after the first was rejected, and refuses it again once approved', async () => {
        const annex = await h.original();
        const first = await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        await h.apply.applyResult(ctx, first.uuid, 'rejected');
        const second = await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        await h.apply.applyResult(ctx, second.uuid, 'approved');
        await expect(h.settlements.issue(ctx, act(annex.uuid, 'write_off'))).rejects.toThrow(
            /already settled/,
        );
    });

    it('refuses a form that is not an annex and an annex of a contract the caller does not see', async () => {
        const form = await h.one(
            `INSERT INTO contract_document (uuid, "contractId", "templateKind", number, "fileKey", "issuedAt", "issuedByName")
             VALUES (gen_random_uuid(), 5, 'contract-framework', '1', 'k', now(), 'x') RETURNING uuid`,
            [],
        );
        await expect(h.settlements.issue(ctx, act(String(form.uuid), 'write_off'))).rejects.toThrow(
            /annex not found/,
        );
        const annex = await h.original();
        h.state.visible = false;
        await expect(h.settlements.issue(ctx, act(annex.uuid, 'write_off'))).rejects.toThrow(
            /annex not found/,
        );
    });
});

describe('applying the approval answer', () => {
    it('an approval settles the annex with the outcome, time and the act', async () => {
        const annex = await h.original();
        const row = await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        expect(await h.apply.applyResult(ctx, row.uuid, 'approved')).toEqual({ kind: 'settled' });
        expect(await annexRow(annex.uuid)).toMatchObject({
            settlement: 'write_off',
            settledByActUuid: row.uuid,
        });
        expect((await annexRow(annex.uuid)).settledAt).not.toBeNull();
        expect((await annexRow(row.uuid)).actState).toBe('approved');
    });

    it('a carry-over approval issues exactly one next annex with the reserved number, worth the unrepaid part', async () => {
        const annex = await h.original();
        const row = await h.settlements.issue(ctx, carryAct(annex.uuid));
        await h.apply.applyResult(ctx, row.uuid, 'approved');
        const next = await h.one(`SELECT * FROM contract_document WHERE "previousAnnexUuid" = $1`, [
            annex.uuid,
        ]);
        expect(next).toMatchObject({
            templateKind: 'contract-equipment-annex',
            uuid: row.actDetails?.carryOver?.uuid,
            number: row.actDetails?.carryOver?.number,
            annexValueMinor: '900000',
            annexWriteOffPercent: '10.00',
            annexTermFrom: '2031-01-01',
            issuedByName: row.issuedByName,
        });
        expect(await h.count()).toBe(3);
    });

    it('a rejection voids the act and leaves the annex open for a new act', async () => {
        const annex = await h.original();
        const row = await h.settlements.issue(ctx, carryAct(annex.uuid));
        expect(await h.apply.applyResult(ctx, row.uuid, 'rejected')).toEqual({ kind: 'voided' });
        expect((await annexRow(row.uuid)).actState).toBe('voided');
        expect(await annexRow(annex.uuid)).toMatchObject({ settlement: null });
        expect(await h.count()).toBe(2);
    });

    it('settles once and issues one next annex under eight concurrent deliveries', async () => {
        const annex = await h.original();
        const row = await h.settlements.issue(ctx, carryAct(annex.uuid));
        const results = await Promise.all(
            Array.from({ length: 8 }, () => h.apply.applyResult(ctx, row.uuid, 'approved')),
        );
        expect(results.filter(r => r.kind === 'settled')).toHaveLength(1);
        expect(results.filter(r => r.kind === 'ignored')).toHaveLength(7);
        expect(await h.count()).toBe(3);
    });

    it('ignores an unknown act and an answer for an act already rejected', async () => {
        expect(
            await h.apply.applyResult(ctx, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'approved'),
        ).toMatchObject({ kind: 'ignored' });
        const annex = await h.original();
        const row = await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        await h.apply.applyResult(ctx, row.uuid, 'rejected');
        expect(await h.apply.applyResult(ctx, row.uuid, 'approved')).toMatchObject({
            kind: 'ignored',
        });
        expect(await annexRow(annex.uuid)).toMatchObject({ settlement: null });
    });

    it('a cancelled act frees the annex for a new act', async () => {
        const annex = await h.original();
        const first = await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        expect(await h.apply.applyResult(ctx, first.uuid, 'cancelled')).toEqual({
            kind: 'cancelled',
        });
        expect((await annexRow(first.uuid)).actState).toBe('cancelled');
        const second = await h.settlements.issue(ctx, act(annex.uuid, 'write_off'));
        expect((await annexRow(second.uuid)).actState).toBe('pending');
    });
});
