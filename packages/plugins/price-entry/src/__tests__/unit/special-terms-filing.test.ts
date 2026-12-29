import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { ChecksService } from '@mivend/plugin-checks';

import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import type { DiscountGrantInput } from '../../discount-grant.types';

const ctx = {} as RequestContext;
const input = (over: Partial<DiscountGrantInput> = {}): DiscountGrantInput => ({
    priceTypeCode: 'WHOLESALE',
    percent: 5,
    validFrom: '2026-01-01T00:00:00.000Z',
    validTo: '2099-01-01T00:00:00.000Z',
    justification: 'why',
    ...over,
});

function setup(
    result: { findings: unknown[]; strongestConsequence: string | null },
    rows: { commitment: unknown; contract: unknown } = { commitment: null, contract: null },
) {
    const evaluate = vi.fn().mockResolvedValue(result);
    const enqueue = vi.fn();
    const connection = {
        getRepository: (_ctx: unknown, entity: { name: string }) => ({
            findOne: async () => (entity.name === 'Contract' ? rows.contract : rows.commitment),
        }),
    };
    const service = new DiscountGrantWorkRequestService(
        connection as never,
        {
            getActorErpId: async () => 'actor-1',
            getActorIdentity: async () => ({ roleCodes: ['manager'], branchId: null }),
        } as never,
        {} as never,
        {} as never,
        { enqueue } as never,
        { evaluate } as unknown as ChecksService,
        { plan: async () => null } as never,
        {
            assertProducts: async () => {},
            assertPriceList: async () => {},
            approvalPercent: async () => null,
        } as never,
        { assertWithinCaps: async () => undefined } as never,
    );
    const create = vi.spyOn(service, 'create').mockResolvedValue({
        request: { id: '1', number: '10' },
        entry: { id: 2, status: 'pending' },
    } as never);
    return { service, evaluate, create, enqueue };
}

describe('filing special terms evaluates the commitment check', () => {
    it('asks the check at the file-special-terms stage when there is no link', async () => {
        const { service, evaluate } = setup({ findings: [], strongestConsequence: null });
        await service.file(ctx, input(), ['c1']);
        expect(evaluate).toHaveBeenCalledWith(
            ctx,
            MANAGER_SUBJECT_TYPE,
            expect.objectContaining({ params: { hasCommitmentLink: false } }),
            MANAGER_STAGES.fileSpecialTerms,
        );
    });

    it('refuses special terms without counterparties and stores nothing, marketing keeps an empty list', async () => {
        const { service, evaluate, create } = setup({ findings: [], strongestConsequence: null });
        await expect(service.file(ctx, input(), [])).rejects.toThrow(
            'specialTerms.COUNTERPARTIES_REQUIRED',
        );
        expect(evaluate).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
        await service.fileRequest(ctx, input(), [], true);
        expect(create.mock.calls[0][5]).toMatchObject({
            requireCommitment: false,
            requireLevel: false,
        });
    });

    it('refuses under block and stores nothing', async () => {
        const { service, create, enqueue } = setup({
            findings: [{}],
            strongestConsequence: 'block',
        });
        await expect(service.file(ctx, input(), ['c1'])).rejects.toThrow(/commitment/);
        expect(create).not.toHaveBeenCalled();
        expect(enqueue).not.toHaveBeenCalled();
    });

    it('under warn asks create to require a reason', async () => {
        const { service, create } = setup({ findings: [{}], strongestConsequence: 'warn' });
        await service.file(ctx, input(), ['c1']);
        expect(create.mock.calls[0][5]).toEqual({
            requireOpenPeriod: true,
            requireCommitment: true,
            requireLevel: true,
        });
    });

    it('with the check off no reason is required', async () => {
        const { service, create } = setup({ findings: [], strongestConsequence: null });
        await service.file(ctx, input(), ['c1']);
        expect(create.mock.calls[0][5]).toEqual({
            requireOpenPeriod: true,
            requireCommitment: false,
            requireLevel: true,
        });
    });

    it('with a link the check is not asked', async () => {
        const { service, evaluate, create } = setup({
            findings: [{}],
            strongestConsequence: 'block',
        });
        await service.file(ctx, input({ contractCommitmentId: '7' }), ['c1']);
        expect(evaluate).not.toHaveBeenCalled();
        expect(create.mock.calls[0][5]).toEqual({
            requireOpenPeriod: true,
            requireCommitment: false,
            requireLevel: true,
        });
    });

    it('refuses an unknown commitment and a foreign one with the same message', async () => {
        const resolve = (h: ReturnType<typeof setup>): Promise<unknown> =>
            (
                h.service as unknown as {
                    resolveCommitment(
                        c: RequestContext,
                        id: string,
                        ids: string[],
                    ): Promise<unknown>;
                }
            ).resolveCommitment(ctx, '7', ['1']);
        const unknown = setup({ findings: [], strongestConsequence: null });
        const foreign = setup(
            { findings: [], strongestConsequence: null },
            { commitment: { id: 7, contractId: 3 }, contract: { id: 3, counterpartyId: 99 } },
        );
        const a = await resolve(unknown).catch((e: Error) => e.message);
        const b = await resolve(foreign).catch((e: Error) => e.message);
        expect(a).toMatch(/unknown, inactive or not one of the picked/);
        expect(a).toBe(b);
    });

    it('names the commitment and its contract by number for the registry row', async () => {
        const ok = setup(
            { findings: [], strongestConsequence: null },
            {
                commitment: { id: 7, contractId: 3, number: '1000000001' },
                contract: { id: 3, counterpartyId: 1, number: '2000000005' },
            },
        );
        const found = await (
            ok.service as unknown as {
                resolveCommitment(c: RequestContext, id: string, ids: string[]): Promise<unknown>;
            }
        ).resolveCommitment(ctx, '7', ['1']);
        expect(found).toEqual({ id: 7, number: '1000000001', contractNumber: '2000000005' });
    });
});
