import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useProgramProgress } from '../../pages/bonuses/useProgramProgress';

const { shopApi, ShopApiError } = vi.hoisted(() => ({
    shopApi: vi.fn(),
    ShopApiError: class extends Error {},
}));
vi.mock('../../api/client', () => ({ shopApi, ShopApiError }));
vi.mock('../../api/generated/graphql', () => ({
    RebateProgramsForMeDocument: 'programs',
    AcceptRebateProgramTermsDocument: 'accept',
    ApplyForRebateProgramDocument: 'apply',
}));

beforeEach(() => {
    shopApi.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('useProgramProgress', () => {
    it('keeps the programs as the server gives them, unknown progress stays null', async () => {
        shopApi.mockResolvedValue({ rebateProgramsForMe: [{ uuid: 'p1', progress: null }] });
        const { programs, failed, load } = useProgramProgress();
        await load();
        expect(programs.value).toEqual([{ uuid: 'p1', progress: null }]);
        expect(failed.value).toBe(false);
    });

    it('reports a failed load instead of an empty list', async () => {
        shopApi.mockRejectedValue(new Error('down'));
        const { failed, loading, load } = useProgramProgress();
        await load();
        expect(failed.value).toBe(true);
        expect(loading.value).toBe(false);
    });

    const needing = { uuid: 'p1', termsVersion: 3, needsAcceptance: true };

    it('accepts the shown terms version, reloads and remembers the acceptance time', async () => {
        shopApi
            .mockResolvedValueOnce({
                acceptRebateProgramTerms: { acceptedAt: '2027-01-05T10:00:00.000Z' },
            })
            .mockResolvedValueOnce({
                rebateProgramsForMe: [{ ...needing, needsAcceptance: false }],
            });
        const { programs, acceptedAt, acceptError, accept } = useProgramProgress();
        expect(await accept(needing as never)).toBe(true);
        expect(shopApi).toHaveBeenNthCalledWith(1, 'accept', {
            programUuid: 'p1',
            termsVersion: 3,
        });
        expect(programs.value[0].needsAcceptance).toBe(false);
        expect(acceptedAt.value.p1).toBe('2027-01-05T10:00:00.000Z');
        expect(acceptError.value).toEqual({});
    });

    it('reloads the program and reports the new terms when the version changed', async () => {
        shopApi
            .mockRejectedValueOnce(new ShopApiError('rebate.TERMS_VERSION_CHANGED'))
            .mockResolvedValueOnce({ rebateProgramsForMe: [{ ...needing, termsVersion: 4 }] });
        const { programs, acceptError, accept } = useProgramProgress();
        expect(await accept(needing as never)).toBe(false);
        expect(acceptError.value.p1).toBe('TERMS_VERSION_CHANGED');
        expect(programs.value[0].termsVersion).toBe(4);
    });

    it('reports any other failure as the generic one', async () => {
        shopApi.mockRejectedValueOnce(new Error('down'));
        const { acceptError, accept } = useProgramProgress();
        expect(await accept(needing as never)).toBe(false);
        expect(acceptError.value.p1).toBe('FAILED');
    });

    it('files an application with the trimmed comment and reloads', async () => {
        shopApi
            .mockResolvedValueOnce({ applyForRebateProgram: true })
            .mockResolvedValueOnce({ rebateProgramsForMe: [{ uuid: 'p1' }] });
        const { programs, apply } = useProgramProgress();
        expect(await apply({ uuid: 'p1' } as never, '  ')).toBe(true);
        expect(shopApi).toHaveBeenNthCalledWith(1, 'apply', { programUuid: 'p1', comment: null });
        expect(programs.value).toEqual([{ uuid: 'p1' }]);
    });

    it('keeps the refusal code of an application', async () => {
        shopApi.mockRejectedValue(new ShopApiError('rebate.REJOIN_TOO_EARLY'));
        const { apply, applyError } = useProgramProgress();
        expect(await apply({ uuid: 'p1' } as never, 'x')).toBe(false);
        expect(applyError.value).toEqual({ p1: 'REJOIN_TOO_EARLY' });
    });
});
