import { describe, expect, it } from 'vitest';
import {
    buildContractLines,
    draftFor,
    lineProblems,
    type ContractLineDraft,
} from '../../api/partnerCreditLines';
import {
    buildPartnerCreditInput,
    contractFromQuery,
    partnerStaleParts,
} from '../../api/partnerCreditRules';
import { creditChangeLocation } from '../../utils/creditChangeLocation';

const contract = {
    id: '11',
    number: 'C-1',
    name: 'Main',
    creditLimit: '1000.00',
    debtDaysLimit: 30,
};
const draft = (over: Partial<ContractLineDraft> = {}): ContractLineDraft => ({
    ...draftFor(contract, 'Counterparty A'),
    ...over,
});
const current = { amount: '5000', termDays: 45 };
const same = { amount: '5000', days: '45' };

describe('partner credit contract lines', () => {
    it('starts from the contract figures and sends only the figure that differs', () => {
        expect(buildContractLines([draft()])).toEqual([]);
        expect(buildContractLines([draft({ limit: '800' })])).toEqual([
            { contractId: '11', requestedLimit: '800', requestedTermDays: null },
        ]);
        expect(buildContractLines([draft({ days: '20' })])).toEqual([
            { contractId: '11', requestedLimit: null, requestedTermDays: 20 },
        ]);
    });

    it('drops an invalid line figure from the request and flags it', () => {
        const bad = draft({ limit: '12,5' });

        expect(lineProblems(bad)).toEqual(['limit']);
        expect(buildPartnerCreditInput('7', same, current, null, [bad])).toBeNull();
    });

    it('files a request that carries only contract lines', () => {
        const input = buildPartnerCreditInput('7', same, current, 'because', [
            draft({ days: '10' }),
        ]);

        expect(input).toMatchObject({
            partnerId: '7',
            requestedAmount: null,
            requestedTermDays: null,
            contractLines: [{ contractId: '11', requestedLimit: null, requestedTermDays: 10 }],
        });
        expect(buildPartnerCreditInput('7', same, current, null, [draft()])).toBeNull();
    });

    it('explains a stale request whose contract disappeared', () => {
        const parts = partnerStaleParts({
            statusReasonCode: 'CONTRACT_MISSING',
            statusReasonFacts: [
                { figure: null, capLevel: null, exceededBy: null, contractNumber: 'C-1' },
            ],
        });

        expect(parts).toEqual([
            expect.objectContaining({
                key: 'partners.credit.change.stale.CONTRACT_MISSING',
                contractNumber: 'C-1',
            }),
        ]);
    });

    it('hands a contract over to the partner request through the address', () => {
        const to = creditChangeLocation('7', '11');

        expect(to).toEqual({
            path: '/partners/7',
            query: { tab: 'finance', creditContract: '11' },
        });
        expect(contractFromQuery(to.query)).toBe('11');
        expect(contractFromQuery({})).toBeNull();
        for (const junk of ['x', '1 or 1', '../1', '', '1'.repeat(30)])
            expect(contractFromQuery({ creditContract: junk })).toBeNull();
        expect(contractFromQuery({ creditContract: ['1'] })).toBeNull();
    });
});
