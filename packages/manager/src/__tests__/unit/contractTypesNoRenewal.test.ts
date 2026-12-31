import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.fn();
vi.mock('../../api/client', () => ({ adminApi: (...a: unknown[]) => adminApi(...a) }));

beforeEach(() => {
    vi.resetModules();
    adminApi.mockReset();
});

describe('loadNonCreditTypes', () => {
    it('keeps the types that do not renew next to the non-credit ones', async () => {
        adminApi
            .mockResolvedValueOnce({ nonCreditContractTypes: ['loan'] })
            .mockResolvedValueOnce({ noAutoRenewalContractTypes: ['loan', 'lease'] });
        const mod = await import('../../components/contracts/contractTypes');
        await mod.loadNonCreditTypes();
        expect(mod.nonCreditTypes.value).toEqual(['loan']);
        expect(mod.noAutoRenewalTypes.value).toEqual(['loan', 'lease']);
    });
});
