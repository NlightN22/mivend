import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';

import type { ContractView } from '../../api/contracts';

const fetchPage = vi.fn();
let failing = false;
vi.mock('../../api/contractFiles', () => ({
    fetchCounterpartyContracts: (...args: unknown[]) =>
        failing ? Promise.reject(new Error('down')) : fetchPage(...args),
}));

import { useContractScanFlag } from '../../composables/useContractScanFlag';

const contract = (over: Partial<ContractView> = {}): ContractView =>
    ({
        id: '9',
        number: '0000042',
        counterpartyId: '7',
        isActive: true,
        isCustomerContract: true,
        ...over,
    }) as ContractView;

beforeEach(() => {
    fetchPage.mockReset();
    failing = false;
});

describe('useContractScanFlag', () => {
    it('flags an active customer contract without a scan', async () => {
        fetchPage.mockResolvedValue({ items: [{ id: '9', hasScan: false }], totalItems: 1 });
        const missing = useContractScanFlag(() => contract());
        await flushPromises();
        expect(missing.value).toBe(true);
        expect(fetchPage).toHaveBeenCalledWith('7', { search: '0000042', page: 1, pageSize: 5 });
    });

    it('does not flag a contract that has the scan, an inactive one or a non-customer one', async () => {
        fetchPage.mockResolvedValue({ items: [{ id: '9', hasScan: true }], totalItems: 1 });
        const scanned = useContractScanFlag(() => contract());
        await flushPromises();
        expect(scanned.value).toBe(false);
        fetchPage.mockClear();
        const inactive = useContractScanFlag(() => contract({ isActive: false }));
        const other = useContractScanFlag(() => contract({ isCustomerContract: false }));
        await flushPromises();
        expect([inactive.value, other.value, fetchPage.mock.calls.length]).toEqual([
            false,
            false,
            0,
        ]);
    });

    it('shows no flag when the read fails', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        failing = true;
        const missing = useContractScanFlag(() => contract());
        await flushPromises();
        expect(missing.value).toBe(false);
        expect(warn.mock.calls.length).toBe(1);
    });
});
