import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    uploadMultipart: vi.fn(),
    fetchPartnerCounterparties: vi.fn(),
    fetchCounterpartyContractTerms: vi.fn(),
}));
vi.mock('../../api/client', () => ({ adminApi: vi.fn() }));
vi.mock('../../api/contractFiles', () => ({ uploadMultipart: mocks.uploadMultipart }));
vi.mock('../../api/partners', () => ({
    fetchPartnerCounterparties: mocks.fetchPartnerCounterparties,
}));
vi.mock('../../api/contracts', () => ({
    fetchCounterpartyContractTerms: mocks.fetchCounterpartyContractTerms,
}));
vi.mock('../../api/generated/graphql', () => ({
    UploadRebateSignedDocumentDocument: 'upload-doc',
}));

import { fetchPartnerContractCandidates, uploadSignedDocument } from '../../api/rebateDocuments';

beforeEach(() => vi.clearAllMocks());

describe('rebate documents api', () => {
    it('uploads a signed document for the rebate agreement subject', async () => {
        const file = new File(['x'], 'a.pdf');
        await uploadSignedDocument('5', 'supplementary-agreement', 'agr-1', file);
        expect(mocks.uploadMultipart).toHaveBeenCalledWith(
            'upload-doc',
            {
                contractId: '5',
                kind: 'supplementary-agreement',
                subjectType: 'rebate-agreement',
                subjectUuid: 'agr-1',
            },
            file,
        );
    });

    it('offers only active customer contracts of the partner’s counterparties', async () => {
        mocks.fetchPartnerCounterparties.mockResolvedValue({
            items: [
                { counterpartyId: '1', name: 'Buyer One', contractCount: 2 },
                { counterpartyId: '2', name: 'Buyer Two', contractCount: 0 },
            ],
        });
        mocks.fetchCounterpartyContractTerms.mockResolvedValue([
            { id: '10', number: 'C-10', name: 'Main', isCustomerContract: true, isActive: true },
            { id: '11', number: 'C-11', name: null, isCustomerContract: false, isActive: true },
            { id: '12', number: 'C-12', name: null, isCustomerContract: true, isActive: false },
        ]);
        const rows = await fetchPartnerContractCandidates('9');
        expect(rows).toEqual([
            {
                contractId: '10',
                number: 'C-10',
                name: 'Main',
                counterpartyId: '1',
                counterpartyName: 'Buyer One',
            },
        ]);
        expect(mocks.fetchCounterpartyContractTerms).toHaveBeenCalledTimes(1);
        expect(mocks.fetchPartnerCounterparties).toHaveBeenCalledWith('9', 200, 0, undefined, true);
    });
});
