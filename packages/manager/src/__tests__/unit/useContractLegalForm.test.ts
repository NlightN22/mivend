import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ContractView } from '../../api/contracts';

const updateContract = vi.fn();
vi.mock('../../api/contracts', () => ({
    updateContract: (input: unknown) => updateContract(input),
}));

import { useContractLegalForm } from '../../composables/useContractLegalForm';

const contract = {
    id: '5',
    version: 3,
    signerName: 'A. Signer',
    signingChannel: null,
    vatRatePercent: '20.00',
} as unknown as ContractView;

beforeEach(() => {
    updateContract.mockReset();
    updateContract.mockResolvedValue(contract);
});

describe('useContractLegalForm', () => {
    it('sends only the changed fields with the reason and the version', async () => {
        const form = useContractLegalForm(contract);
        form.fields.value.signingChannel = 'paper';
        form.fields.value.vatRatePercent = '10,5';
        form.reason.value = ' new template ';
        await form.submit();
        expect(updateContract).toHaveBeenCalledWith({
            id: '5',
            expectedVersion: 3,
            signingChannel: 'paper',
            vatRatePercent: '10.5',
            reason: 'new template',
        });
    });

    it('refuses a bad e-mail and a missing reason before calling the server', async () => {
        const form = useContractLegalForm(contract);
        form.fields.value.noticeEmail = 'nope';
        expect(await form.submit()).toBeNull();
        expect(form.errors.value.noticeEmail).toBeTruthy();
        expect(form.errors.value.reason).toBeTruthy();
        expect(updateContract).not.toHaveBeenCalled();
    });

    it('treats 20 and 20.00 as the same rate', async () => {
        const form = useContractLegalForm(contract);
        form.fields.value.vatRatePercent = '20';
        form.reason.value = 'x';
        expect(await form.submit()).toBeNull();
        expect(updateContract).not.toHaveBeenCalled();
    });

    it('does not call the server when nothing changed', async () => {
        const form = useContractLegalForm(contract);
        form.reason.value = 'x';
        expect(await form.submit()).toBeNull();
        expect(updateContract).not.toHaveBeenCalled();
    });
});
