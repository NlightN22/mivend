import { describe, expect, it } from 'vitest';

import { buildRebateSettlementBody } from '../../rebate-agreement/rebate-settlement-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import type { RebateSettlementFacts } from '../../rebate-agreement/rebate-settlement-body';

const facts: RebateSettlementFacts = {
    settlementUuid: '88888888-8888-4888-8888-888888888888',
    number: '3000000001',
    revision: 3,
    currency: 'RUB',
    partnerUuid: '33333333-3333-4333-8333-333333333333',
    partnerId: 7,
    partnerName: 'Partner A',
    recipient: { id: 'cp-1', name: 'Office' },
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
    assortment: null,
    baseFigure: null,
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
            basis: { kind: 'program', name: 'Программа по обороту' },
            recipient: { id: 'cp-1', name: 'Office' },
            adjustment: { amount: -5_000, reason: 'excluded goods; late return' },
            totalAmount: 15_000,
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('links the partner page next to the settlement page (Work 7.0.0), without repeating the document', () => {
        const body = buildRebateSettlementBody(facts, options);
        expect(body.links).toEqual([
            { kind: 'partner', url: 'https://portal.example.com/partners/7' },
        ]);
        expect(buildRebateSettlementBody(facts, { sourceId: 'mivend' }).links).toBeUndefined();
    });

    it('omits an unknown recipient and keeps a long name within the contract', () => {
        const unknown = buildRebateSettlementBody({ ...facts, recipient: null }, options);
        expect(unknown.rebateSettlement).not.toHaveProperty('recipient');
        const long = buildRebateSettlementBody(
            { ...facts, recipient: { id: 'cp-1', name: 'x'.repeat(300) } },
            options,
        );
        expect(long.rebateSettlement.recipient?.name).toHaveLength(200);
        expect(approvalBodyViolations(long)).toEqual([]);
    });

    it('omits an adjustment that sums to nothing', () => {
        const body = buildRebateSettlementBody({ ...facts, adjustmentAmount: 0 }, options);
        expect(body.rebateSettlement.adjustment).toBeUndefined();
        expect(body.rebateSettlement.totalAmount).toBe(20_000);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends no kind: only a regular settlement is approved', () => {
        const body = buildRebateSettlementBody(facts, options);
        expect(body.rebateSettlement).not.toHaveProperty('kind');
        expect(body.rebateSettlement).not.toHaveProperty('linkedSettlementNumber');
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

describe('an assortment settlement', () => {
    const build = (met: number): ReturnType<typeof buildRebateSettlementBody> =>
        buildRebateSettlementBody({ ...facts, assortment: { met, total: 3, target: 2 } }, options);

    it('sends the item counts and refuses counts above the total', () => {
        expect(build(2).rebateSettlement.assortment).toEqual({ met: 2, total: 3, target: 2 });
        expect(approvalBodyViolations(build(2))).toEqual([]);
        expect(approvalBodyViolations(build(4))).toHaveLength(1);
    });
});

describe('achieved volume', () => {
    it('sends the kilograms of a volume settlement and passes the contract', () => {
        const body = buildRebateSettlementBody({ ...facts, volumeKg: '1234.500' }, options);
        expect(body.rebateSettlement.achievedVolumeKg).toBe('1234.500');
        expect(approvalBodyViolations(body as never)).toEqual([]);
    });

    it('omits it for a money settlement and for a negative weight', () => {
        for (const volumeKg of [null, '-3.000']) {
            const body = buildRebateSettlementBody({ ...facts, volumeKg }, options);
            expect(body.rebateSettlement.achievedVolumeKg).toBeUndefined();
        }
    });
});
