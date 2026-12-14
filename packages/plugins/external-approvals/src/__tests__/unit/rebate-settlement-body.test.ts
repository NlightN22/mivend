import { describe, expect, it } from 'vitest';

import { buildRebateSettlementBody } from '../../rebate-agreement/rebate-settlement-body';
import type { RebateSettlementFacts } from '../../rebate-agreement/rebate-settlement-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: RebateSettlementFacts = {
    settlementUuid: '88888888-8888-4888-8888-888888888888',
    number: '3000000001',
    revision: 3,
    currency: 'RUB',
    partnerUuid: '33333333-3333-4333-8333-333333333333',
    partnerId: 7,
    partnerName: 'Partner A',
    recipientName: 'Office',
    basisKind: 'program',
    basisUuid: '55555555-5555-4555-8555-555555555555',
    basisNumber: '2000000001',
    templateKey: 'rebate-program-turnover',
    ownTemplateName: null,
    periodFrom: '2027-01-01',
    periodTo: '2027-03-31',
    turnover: 1_000_000,
    ratePercent: 2,
    calculatedAmount: 20_000,
    adjustmentAmount: -5_000,
    adjustmentReasons: ['excluded goods', 'late return'],
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://portal.example.com' };

describe('rebate settlement approval body', () => {
    it('sends the adjusted total with the reasons, Russian names and page links', () => {
        const body = buildRebateSettlementBody(facts, options);
        expect(body.documentUrl).toBe(
            `https://portal.example.com/commercial-terms/rebate-settlements/${facts.settlementUuid}`,
        );
        expect(body.rebateSettlement).toMatchObject({
            partner: { url: 'https://portal.example.com/partners/7' },
            basis: { kind: 'program', name: 'Получатель бонуса: Office. Программа по обороту' },
            adjustment: { amount: -5_000, reason: 'excluded goods; late return' },
            totalAmount: 15_000,
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('names an unknown recipient and keeps the basis name within the contract', () => {
        const unknown = buildRebateSettlementBody({ ...facts, recipientName: null }, options);
        expect(unknown.rebateSettlement.basis.name).toContain('Получатель бонуса: не определён.');
        const long = buildRebateSettlementBody(
            { ...facts, recipientName: 'x'.repeat(300) },
            options,
        );
        expect(long.rebateSettlement.basis.name).toHaveLength(200);
        expect(approvalBodyViolations(long)).toEqual([]);
    });

    it('omits an adjustment that sums to nothing', () => {
        const body = buildRebateSettlementBody({ ...facts, adjustmentAmount: 0 }, options);
        expect(body.rebateSettlement.adjustment).toBeUndefined();
        expect(body.rebateSettlement.totalAmount).toBe(20_000);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it.each([
        [{ adjustmentAmount: -20_001 }, 'totalAmount'],
        [{ periodTo: '2026-12-31' }, 'period'],
        [{ adjustmentReasons: [] }, 'reason'],
    ])('is refused before sending for %o', (change, expected) => {
        const body = buildRebateSettlementBody({ ...facts, ...change }, options);
        expect(approvalBodyViolations(body).join(';')).toContain(expected);
    });
});
