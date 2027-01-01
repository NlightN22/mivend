import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    withAggregateLock: async (
        _c: unknown,
        ctx: RequestContext,
        _k: string,
        work: (c: RequestContext) => Promise<unknown>,
    ) => work(ctx),
}));

import { EquipmentSettlementApplyService } from '../../contract-forms/equipment-settlement-apply.service';

const ctx = {} as RequestContext;
const ACT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ANNEX = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const reserved = {
    equipmentDescription: 'Fridge',
    brandManufacturerId: 'm1',
    writeOffPercent: '10.00',
    termFrom: '2031-01-01',
    termTo: '2033-12-31',
    language: 'en',
    uuid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    number: '1000000099',
};

function setup(over: { act?: Record<string, unknown>; annex?: Record<string, unknown> } = {}) {
    const rows: Record<string, Record<string, unknown>> = {
        [ACT]: {
            uuid: ACT,
            contractId: 7,
            actAnnexUuid: ANNEX,
            actState: 'pending',
            actOutcome: 'carry_over',
            issuedByName: 'Staff A',
            actDetails: { amountMinor: '250050', carryOver: reserved },
            ...over.act,
        },
        [ANNEX]: { uuid: ANNEX, settlement: null, ...over.annex },
    };
    const repo = {
        findOneBy: async ({ uuid, id }: { uuid?: string; id?: number }) =>
            uuid ? (rows[uuid] ?? null) : { id },
        save: vi.fn(async (row: Record<string, unknown>) => row),
    };
    const issueForm = vi.fn(async (..._args: unknown[]) => ({ uuid: reserved.uuid }));
    const discard = vi.fn();
    const service = new EquipmentSettlementApplyService(
        { getRepository: () => repo, query: vi.fn() } as never,
        { issueForm, discard } as never,
        { findVisible: vi.fn(async () => ({ id: 7 })) } as never,
    );
    return { service, rows, repo, issueForm, discard };
}

vi.mock('../../contract-forms/contract-equipment-annex-source', () => ({
    brandName: async () => 'Brand A',
}));

describe('EquipmentSettlementApplyService', () => {
    it('settles the annex and issues the reserved next annex once on an approval', async () => {
        const { service, rows, issueForm } = setup();
        expect(await service.applyResult(ctx, ACT, 'approved')).toEqual({ kind: 'settled' });
        expect(rows[ACT].actState).toBe('approved');
        expect(rows[ANNEX]).toMatchObject({ settlement: 'carry_over', settledByActUuid: ACT });
        expect(issueForm).toHaveBeenCalledTimes(1);
        expect(issueForm.mock.calls[0][5]).toMatchObject({
            previousAnnexUuid: ANNEX,
            uuid: reserved.uuid,
            number: reserved.number,
        });
        expect(issueForm.mock.calls[0][3]).toMatchObject({
            equipment: { valueMinor: '250050', remainingMinor: '250050' },
        });
    });

    it('settles a write-off without a next annex', async () => {
        const { service, rows, issueForm } = setup({
            act: { actOutcome: 'write_off', actDetails: { amountMinor: '1', carryOver: null } },
        });
        expect(await service.applyResult(ctx, ACT, 'approved')).toEqual({ kind: 'settled' });
        expect(rows[ANNEX].settlement).toBe('write_off');
        expect(issueForm).not.toHaveBeenCalled();
    });

    it('voids the act on a rejection and leaves the annex open', async () => {
        const { service, rows, issueForm } = setup();
        expect(await service.applyResult(ctx, ACT, 'rejected')).toEqual({ kind: 'voided' });
        expect(rows[ACT].actState).toBe('voided');
        expect(rows[ANNEX].settlement).toBeNull();
        expect(issueForm).not.toHaveBeenCalled();
    });

    it('cancels the act on a withdrawal and leaves the annex open', async () => {
        const { service, rows, issueForm } = setup();
        expect(await service.applyResult(ctx, ACT, 'cancelled')).toEqual({ kind: 'cancelled' });
        expect(rows[ACT].actState).toBe('cancelled');
        expect(rows[ANNEX].settlement).toBeNull();
        expect(issueForm).not.toHaveBeenCalled();
    });

    it('reports why an approval for an act of an already settled annex changes nothing', async () => {
        const { service, rows } = setup({ annex: { settlement: 'return' } });
        expect(await service.applyResult(ctx, ACT, 'approved')).toEqual({
            kind: 'ignored',
            reason: 'The act has no open annex or contract',
        });
        expect(rows[ACT].actState).toBe('pending');
        expect(rows[ANNEX].settlement).toBe('return');
    });

    it('refuses a withdrawal of an act that is not pending', async () => {
        const { service } = setup({ act: { actState: 'approved' } });
        await expect(service.assertWithdrawable(ctx, ACT)).rejects.toThrow(/not waiting/);
    });

    it('is idempotent: a second delivery of either answer changes nothing', async () => {
        const { service, issueForm } = setup();
        await service.applyResult(ctx, ACT, 'approved');
        expect(await service.applyResult(ctx, ACT, 'approved')).toMatchObject({ kind: 'ignored' });
        expect(await service.applyResult(ctx, ACT, 'rejected')).toMatchObject({ kind: 'ignored' });
        expect(issueForm).toHaveBeenCalledTimes(1);
    });

    it('ignores an unknown act, a voided act and an annex that is already settled', async () => {
        const { service } = setup();
        expect(
            await service.applyResult(ctx, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'approved'),
        ).toMatchObject({ kind: 'ignored' });
        expect(
            await setup({ act: { actState: 'voided' } }).service.applyResult(ctx, ACT, 'approved'),
        ).toMatchObject({ kind: 'ignored' });
        expect(
            await setup({ annex: { settlement: 'return' } }).service.applyResult(
                ctx,
                ACT,
                'approved',
            ),
        ).toMatchObject({ kind: 'ignored' });
    });

    it('removes the next annex file and rethrows when the settlement cannot be saved', async () => {
        const { service, repo, discard } = setup();
        repo.save.mockRejectedValueOnce(new Error('unique violation'));
        await expect(service.applyResult(ctx, ACT, 'approved')).rejects.toThrow(/unique/);
        expect(discard).toHaveBeenCalledTimes(1);
    });
});
