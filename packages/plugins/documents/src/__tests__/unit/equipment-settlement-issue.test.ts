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
    ctxQueryBounded: async () => [{ n: '2' }],
}));

import { EquipmentSettlementService } from '../../contract-forms/equipment-settlement.service';

const ctx = {} as RequestContext;
const ANNEX = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const carry = {
    equipmentDescription: 'Fridge',
    brandManufacturerId: 'm1',
    writeOffPercent: '10',
    termFrom: '2031-01-01',
    termTo: '2033-12-31',
};
const annex = {
    uuid: ANNEX,
    contractId: 7,
    number: '1000000007',
    issuedAt: new Date('2026-01-10T00:00:00Z'),
    annexTermTo: '2030-01-09',
    settlement: null,
};
const residual = {
    valueMinor: '1250050',
    shortfallMinor: '250050',
    writtenOffMinor: '1000000',
    remainingMinor: '250050',
};

function setup(over: { residual?: object; live?: object | null; annex?: object } = {}) {
    const issueForm = vi.fn(async (..._args: unknown[]) => ({ uuid: 'act' }));
    const service = new EquipmentSettlementService(
        { getRepository: () => ({ findOneBy: async () => over.live ?? null }) } as never,
        { findVisible: async () => ({ id: 7, currency: 'RUB' }) } as never,
        { issueForm } as never,
        {
            findAnnex: async () => ({ ...annex, ...over.annex }),
            residualOf: async () => ({ ...residual, ...over.residual }),
        } as never,
        { next: async () => '1000000099' } as never,
    );
    return { service, issueForm };
}
interface Extra {
    actDetails: { carryOver: { uuid: string; number: string } | null };
    [key: string]: unknown;
}
interface Parts {
    settlement: { newAnnex: { number: string } | null };
}
const input = {
    annexUuid: ANNEX,
    outcome: 'carry_over',
    language: 'en' as const,
    carryOver: carry,
};

describe('EquipmentSettlementService.issue', () => {
    it('files the act as pending with the frozen facts, reserving the next annex number', async () => {
        const { service, issueForm } = setup();
        await service.issue(ctx, input);
        const extra = issueForm.mock.calls[0][5] as Extra;
        expect(extra).toMatchObject({
            actAnnexUuid: ANNEX,
            actState: 'pending',
            actOutcome: 'carry_over',
        });
        expect(extra.actDetails).toMatchObject({
            amountMinor: '250050',
            carryOverCount: 2,
            equipment: {
                valueMinor: '1250050',
                writtenOffMinor: '1000000',
                remainingMinor: '250050',
            },
            carryOver: { number: '1000000099' },
        });
        expect(extra.actDetails.carryOver?.uuid).toMatch(/^[0-9a-f-]{36}$/);
        const parts = issueForm.mock.calls[0][3] as Parts;
        expect(parts.settlement.newAnnex).toEqual({ number: extra.actDetails.carryOver?.number });
    });

    it('sends no carry-over count for a write-off', async () => {
        const { service, issueForm } = setup();
        await service.issue(ctx, { ...input, outcome: 'write_off' });
        const extra = issueForm.mock.calls[0][5] as Record<string, Record<string, unknown>>;
        expect(extra.actDetails).toMatchObject({ carryOverCount: null, carryOver: null });
    });

    it('refuses a second act while one waits for approval', async () => {
        const { service, issueForm } = setup({ live: { uuid: 'act-1' } });
        await expect(service.issue(ctx, input)).rejects.toThrow(/waiting for approval/);
        expect(issueForm).not.toHaveBeenCalled();
    });

    it('refuses a settled annex and an unrepaid part below one minor unit', async () => {
        await expect(
            setup({ annex: { settlement: 'return' } }).service.issue(ctx, input),
        ).rejects.toThrow(/already settled/);
        for (const shortfallMinor of ['0', null, '1250051']) {
            await expect(
                setup({ residual: { shortfallMinor } }).service.issue(ctx, input),
            ).rejects.toThrow(/no unrepaid part/);
        }
    });
});
