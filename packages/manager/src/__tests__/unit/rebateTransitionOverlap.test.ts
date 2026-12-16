import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k, te: () => true }) }));
vi.mock('../../api/rebate', () => ({
    publishRebate: vi.fn(),
    transitionRebate: vi.fn(async () => {
        throw new Error('overlap');
    }),
    rebateErrorParts: () => ({ code: 'OVERLAP', issues: [] }),
}));

import { useRebateTransition } from '../../composables/useRebateTransition';

describe('rebate transition refused for an overlap', () => {
    it('closes the confirmation and offers the overlap request', async () => {
        const s = useRebateTransition(ref('agr'), () => undefined);
        s.pending.value = 'submit' as never;
        await s.confirm();
        expect(s.overlap.value).toBe(true);
        expect(s.pending.value).toBeNull();
    });
});
