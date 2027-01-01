import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ContractView } from '../../api/contracts';
import en from '../../i18n/en/contracts';
import ru from '../../i18n/ru/contracts';

const updateContract = vi.fn();
const createContract = vi.fn();
vi.mock('../../api/contracts', () => ({
    updateContract: (input: unknown) => updateContract(input),
    createContract: (input: unknown) => createContract(input),
}));

import { useContractForm } from '../../composables/useContractForm';

const contract = {
    id: '5',
    version: 3,
    name: 'A',
    validFrom: '2026-01-01',
    validTo: '2026-06-01',
    priceTypeId: 'pt-1',
    contractKind: 'k',
    isActive: true,
    autoRenewal: false,
    renewalNoticeDays: null,
    paymentDelayDays: null,
} as unknown as ContractView;
const settings = { maxTermMonths: 12, expiringDays: 30 };

beforeEach(() => {
    updateContract.mockReset().mockResolvedValue(contract);
    createContract.mockReset().mockResolvedValue(contract);
});

describe('contract form price type', () => {
    it('is never sent on update and never counted as a change', async () => {
        const form = useContractForm({ contract }, settings);
        form.fields.value.name = 'B';
        form.reason.value = 'rename';
        expect(form.changed.value).toEqual(['name']);
        await form.submit();
        expect(updateContract.mock.calls[0][0]).not.toHaveProperty('priceTypeId');
    });

    it('is not required on create and not sent', async () => {
        const form = useContractForm({ counterpartyId: '7' }, settings);
        expect(form.errors.value).not.toHaveProperty('priceTypeId');
        Object.assign(form.fields.value, {
            name: 'N',
            organizationId: 'o',
            currency: 'RUB',
            contractType: 't',
            contractKind: 'k',
            paymentKind: 'p',
            contractDate: '2026-01-01',
            validFrom: '2026-01-01',
            validTo: '2026-06-01',
        });
        await form.submit();
        expect(createContract.mock.calls[0][0]).not.toHaveProperty('priceTypeId');
    });

    it('has the held-on-partner reason in both languages', () => {
        expect(en.terms.priceTypeHeld).toMatch(/partner/i);
        expect(ru.terms.priceTypeHeld).toMatch(/партнёр/i);
    });
});
