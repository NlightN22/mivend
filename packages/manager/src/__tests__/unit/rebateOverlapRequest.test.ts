import { describe, expect, it, vi } from 'vitest';

const request = vi.fn(async () => undefined);
vi.mock('vue', async importOriginal => ({
    ...(await importOriginal<typeof import('vue')>()),
    onMounted: vi.fn(),
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k, te: () => false }) }));
vi.mock('../../api/rebateOverlap', () => ({
    loadOverlapPreview: vi.fn(),
    overlapErrorCode: () => null,
    requestOverlapApproval: (...args: unknown[]) => request(...(args as [])),
}));

import { useRebateOverlapRequest } from '../../composables/useRebateOverlapRequest';

const target = { kind: 'agreement', uuid: 'a' } as never;

describe('overlap request cap', () => {
    it('sends the typed cap only for the cap policy', async () => {
        const s = useRebateOverlapRequest(target, () => undefined);
        s.preview.value = { documents: [] } as never;
        s.cap.value = '6,5';
        s.mode.value = 'stacking';
        await s.submit();
        expect(request.mock.calls[0]).toEqual([target, 'stacking', null, []]);
        s.mode.value = 'cap';
        await s.submit();
        expect(request.mock.calls[1]).toEqual([target, 'cap', 6.5, []]);
    });
});
