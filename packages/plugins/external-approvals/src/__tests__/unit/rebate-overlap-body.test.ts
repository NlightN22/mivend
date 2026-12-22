import { describe, expect, it } from 'vitest';

import { buildRebateOverlapBody } from '../../rebate-agreement/rebate-overlap-body';
import type {
    OverlapFactsItem,
    RebateOverlapBody,
    RebateOverlapFacts,
} from '../../rebate-agreement/rebate-overlap-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROGRAM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const item = (
    kind: 'agreement' | 'program',
    uuid: string,
    number: string,
    over = {},
): OverlapFactsItem => ({
    kind,
    uuid,
    number,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    maxAmount: 500_000,
    ...over,
});
const facts: RebateOverlapFacts = {
    overlapUuid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    number: '3000000007',
    partnerUuid: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    partnerId: 7,
    partnerName: 'Partner One',
    mode: 'largest-benefit',
    capPercent: null,
    priority: [],
    items: [
        item('agreement', AGREEMENT, '1000000002'),
        item('program', PROGRAM, '2000000001', {
            periodFrom: '2026-10-01',
            periodTo: '2027-06-30',
        }),
    ],
    currency: 'RUB',
    totalPayout: 1_000_000,
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend' };
const build = (over: Partial<RebateOverlapFacts> = {}): RebateOverlapBody =>
    buildRebateOverlapBody({ ...facts, ...over }, options);

describe('rebate overlap approval body', () => {
    it('names the partner page as link and document so Work accepts the request (7.0.0)', () => {
        const body = buildRebateOverlapBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://portal.example.com',
        });
        expect(body.links).toEqual([
            { kind: 'partner', url: 'https://portal.example.com/partners/7' },
        ]);
        expect(body.documentUrl).toBe('https://portal.example.com/partners/7?tab=finance');
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(build().links).toBeUndefined();
    });

    it('keeps the published contract for every policy', () => {
        const priority = [`program:${PROGRAM}`];
        const cases = [
            build(),
            build({ mode: 'stacking' }),
            build({ mode: 'cap', capPercent: 6 }),
            build({ mode: 'priority', priority }),
        ];
        for (const body of cases) expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('lists a repeated priority key once', () => {
        const key = `program:${PROGRAM}`;
        const body = build({ mode: 'priority', priority: [key, key] });
        const refs = body.rebateOverlap.priority ?? [];
        expect(new Set(refs.map(r => r.documentUuid)).size).toBe(refs.length);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('names the overlap, the documents and the span of their periods', () => {
        const body = build();
        expect(body).toMatchObject({
            approvalType: 'rebate.overlap',
            documentId: facts.overlapUuid,
            documentNumber: '3000000007',
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            currency: 'RUB',
        });
        expect(body.rebateOverlap).toMatchObject({
            overlapUuid: facts.overlapUuid,
            overlapNumber: '3000000007',
            partner: { id: facts.partnerUuid, name: 'Partner One' },
            policy: 'largest-benefit',
            totalPayout: 1_000_000,
            period: { from: '2026-10-01', to: '2027-12-31' },
        });
        expect(body.rebateOverlap.documents).toEqual([
            {
                kind: 'agreement',
                documentUuid: AGREEMENT,
                documentNumber: '1000000002',
                maxAmount: 500_000,
                currency: 'RUB',
            },
            {
                kind: 'program-participation',
                documentUuid: PROGRAM,
                documentNumber: '2000000001',
                maxAmount: 500_000,
                currency: 'RUB',
            },
        ]);
    });

    it('sends the cap only for the cap policy and the order only for the priority policy', () => {
        const plain = build({ capPercent: 5, priority: [`program:${PROGRAM}`] });
        expect(plain.rebateOverlap).not.toHaveProperty('capPercent');
        expect(plain.rebateOverlap).not.toHaveProperty('priority');
        const cap = build({ mode: 'cap', capPercent: 5 });
        expect(cap.rebateOverlap.capPercent).toBe(5);
        expect(cap.rebateOverlap).not.toHaveProperty('priority');
        const ordered = build({ mode: 'priority', priority: [`program:${PROGRAM}`] });
        expect(ordered.rebateOverlap.priority?.map(p => p.documentUuid)).toEqual([
            PROGRAM,
            AGREEMENT,
        ]);
    });

    it('spells out the whole order, the unlisted documents following by number', () => {
        const body = build({ mode: 'priority', priority: [] });
        expect(body.rebateOverlap.priority?.map(p => p.documentNumber)).toEqual([
            '1000000002',
            '2000000001',
        ]);
    });

    it('keeps an unknown total and an unknown maximum null, never zero', () => {
        const body = build({
            totalPayout: null,
            items: [item('agreement', AGREEMENT, '1', { maxAmount: null }), facts.items[1]],
        });
        expect(body.rebateOverlap.totalPayout).toBeNull();
        expect(body.rebateOverlap.documents[0].maxAmount).toBeNull();
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends no total when the documents differ in currency', () => {
        const body = build({
            items: [facts.items[0], item('program', PROGRAM, '2', { currency: 'EUR' })],
        });
        expect(body.rebateOverlap.totalPayout).toBeNull();
    });
});

interface Loose {
    documentId: string;
    currency?: string;
    rebateOverlap: {
        [key: string]: unknown;
        documents: Array<Record<string, unknown>>;
        period: { to: string };
    };
}

const ref = ({
    kind,
    documentUuid,
    documentNumber,
}: Record<string, unknown>): Record<string, unknown> => ({
    kind,
    documentUuid,
    documentNumber,
});

describe('rebate overlap schema', () => {
    const violations = (mutate: (b: Loose) => void): string[] => {
        const body = JSON.parse(JSON.stringify(build({ mode: 'cap', capPercent: 5 }))) as Loose;
        mutate(body);
        return approvalBodyViolations(body);
    };

    it('refuses the parts the contract refuses', () => {
        expect(violations(b => delete b.currency)).not.toEqual([]);
        expect(violations(b => (b.rebateOverlap.documents.length = 1))).not.toEqual([]);
        expect(violations(b => (b.rebateOverlap.overlapNumber = '30-07'))).not.toEqual([]);
        expect(violations(b => (b.rebateOverlap.policy = 'other'))).not.toEqual([]);
        expect(violations(b => (b.rebateOverlap.totalPayout = 1.5))).not.toEqual([]);
        expect(violations(b => (b.documentId = 'short'))).not.toEqual([]);
        expect(violations(b => (b.rebateOverlap.extra = 1))).not.toEqual([]);
    });

    it('refuses the cross rules of the contract', () => {
        expect(violations(b => delete b.rebateOverlap.capPercent)).toContain(
            'rebateOverlap.capPercent is required for the policy cap and refused for the others',
        );
        expect(
            violations(b => (b.rebateOverlap.priority = [ref(b.rebateOverlap.documents[0])])),
        ).toEqual(expect.arrayContaining([expect.stringContaining('refused for the others')]));
        expect(
            violations(b => b.rebateOverlap.documents.push(b.rebateOverlap.documents[0])),
        ).toContain('rebateOverlap.documents must not repeat a document');
        expect(violations(b => (b.rebateOverlap.overlapUuid = PROGRAM))).toContain(
            'rebateOverlap.overlapUuid must equal documentId',
        );
        expect(violations(b => (b.rebateOverlap.period.to = '2020-01-01'))).toContain(
            'rebateOverlap.period ends before it starts',
        );
    });

    it('requires an ordered list among the documents for the priority policy', () => {
        const body = JSON.parse(JSON.stringify(build({ mode: 'priority' }))) as Loose;
        body.rebateOverlap.priority = [
            {
                ...ref(body.rebateOverlap.documents[0]),
                documentUuid: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            },
        ];
        expect(approvalBodyViolations(body)).toContain(
            'rebateOverlap.priority must list documents of rebateOverlap.documents',
        );
    });
});
