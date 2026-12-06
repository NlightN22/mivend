import type { OrderLineAvailability } from '../../api/orderLineEdit';
import { describe, expect, it } from 'vitest';
import type { OrderDetailLine } from '../../api/orderDetail';
import type { OrderReservation } from '../../api/reservation';
import type { FindingConsequence } from '../../utils/findingConsequence';
import type { OrderCheckFinding } from '../../utils/orderCheckMessages';
import {
    contractBlockedTone,
    contractMissingTone,
    findingTone,
    LineProblems,
    lineProblems,
    orderLevelProblem,
} from '../../utils/orderLineProblems';
import { buildLineRows } from '../../utils/orderLineRows';

const line = (over: Partial<OrderDetailLine> = {}): OrderDetailLine =>
    ({
        id: 'l1',
        quantity: 2,
        unitPriceWithTax: 10000,
        discountedUnitPriceWithTax: 10000,
        discountedLinePriceWithTax: 20000,
        productVariant: { id: 'v1', name: 'Oil', sku: 'SKU-1', customFields: {} },
        customFields: { manualUnitPrice: null, manualPriceReason: null },
        ...over,
    }) as OrderDetailLine;

const finding = (checkCode: string, over: Partial<OrderCheckFinding> = {}): OrderCheckFinding => ({
    id: checkCode,
    checkCode,
    stage: null,
    lineRef: 'l1',
    severity: 'error',
    messageKey: `${checkCode}.x`,
    facts: {},
    computedAt: '2026-10-16T00:00:00Z',
    stale: false,
    ...over,
});

const consequence = (value: string): Map<string, FindingConsequence> =>
    new Map([
        ['f', { consequence: value, label: value, variant: 'info', holdsConfirmation: false }],
    ]);

function problemsOf(
    findings: OrderCheckFinding[],
    opts: {
        reservations?: OrderReservation[];
        l?: OrderDetailLine;
        warehouseShort?: boolean;
    } = {},
    consequences = new Map<string, FindingConsequence>(),
): LineProblems {
    const row = buildLineRows({
        lines: [opts.l ?? line()],
        findings,
        availability: new Map(
            opts.warehouseShort === undefined
                ? []
                : [['l1', { warehouseShort: opts.warehouseShort } as OrderLineAvailability]],
        ),
        reservations: opts.reservations ?? [],
    })[0];
    return lineProblems(row, consequences);
}

describe('finding tone', () => {
    it.each([
        ['hold', 'danger'],
        ['block', 'danger'],
        ['require-approval', 'orange'],
        ['warn', 'warning'],
        ['info', 'warning'],
    ])('maps the %s consequence to %s', (value, tone) => {
        expect(findingTone(finding('x', { id: 'f' }), consequence(value))).toBe(tone);
    });

    it('falls back to the check severity when no policy applies', () => {
        expect(findingTone(finding('x'), new Map())).toBe('danger');
        expect(findingTone(finding('x', { severity: 'warning' }), new Map())).toBe('warning');
    });
});

describe('line problems', () => {
    it('is green with no findings', () => {
        expect(problemsOf([])).toEqual({ cells: {}, stripe: 'ok' });
    });

    it('puts each finding in the cell where it occurs', () => {
        const p = problemsOf([
            finding('erp.organization-stock'),
            finding('order.below-floor-price'),
            finding('order.multiplicity.violated', { checkCode: 'order.multiplicity' }),
        ]);
        expect(Object.keys(p.cells).sort()).toEqual(['available', 'price', 'qty']);
        expect(p.stripe).toBe('danger');
    });

    it('flags a reserve shortfall as a warning', () => {
        const reserve = problemsOf([], {
            reservations: [
                { orderLineId: 'l1', status: 'active', quantity: 1 } as OrderReservation,
            ],
        });
        expect(reserve.cells.reserve?.tone).toBe('warning');
        expect(reserve.stripe).toBe('warning');
    });

    it('shows a warehouse shortage as a warning, since it blocks nothing', () => {
        const p = problemsOf([finding('order.warehouse-stock', { severity: 'warning' })]);
        expect(p.cells.available?.tone).toBe('warning');
        expect(p.stripe).toBe('warning');
    });

    it('marks a live shortage no run has stored yet, in the tone of the check policy', () => {
        expect(problemsOf([], { warehouseShort: true }).stripe).toBe('warning');
        const policy = (value: string) =>
            new Map([['policy:order.warehouse-stock', consequence(value).get('f')!]]);
        expect(problemsOf([], { warehouseShort: true }, policy('hold')).stripe).toBe('danger');
        expect(problemsOf([], { warehouseShort: true }, policy('off')).stripe).toBe('ok');
    });

    it('drops a stored shortage that stock has since covered', () => {
        const stored = finding('order.warehouse-stock', { severity: 'warning' });
        expect(problemsOf([stored], { warehouseShort: false }).stripe).toBe('ok');
    });

    it('takes the worst tone for the stripe and honours a policy override', () => {
        const f = finding('order.below-floor-price', { id: 'f' });
        expect(problemsOf([f], {}, consequence('warn')).stripe).toBe('warning');
        expect(problemsOf([f], {}, consequence('require-approval')).stripe).toBe('orange');
    });
});

describe('order level problem', () => {
    it('collects only findings that belong to no line', () => {
        const credit = finding('credit.limit', { lineRef: null, severity: 'warning' });
        expect(
            orderLevelProblem([finding('erp.organization-stock'), credit], new Map())?.findings,
        ).toEqual([credit]);
        expect(orderLevelProblem([finding('erp.organization-stock')], new Map())).toBeNull();
    });
});

describe('contract flag tone', () => {
    const CONTRACT = 'erp.contract-with-storage-organization';

    it('is the worst consequence of the contract findings, warn when there are none', () => {
        const a = finding(CONTRACT, { id: 'a' });
        const b = finding(CONTRACT, { id: 'b' });
        const info = (value: string): FindingConsequence => ({
            consequence: value,
            label: value,
            variant: 'info',
            holdsConfirmation: false,
        });
        expect(
            contractBlockedTone(
                [a, b],
                new Map([
                    ['a', info('warn')],
                    ['b', info('hold')],
                ]),
            ),
        ).toBe('danger');
        expect(contractBlockedTone([a], new Map([['a', info('warn')]]))).toBe('warning');
        expect(contractBlockedTone([], new Map())).toBe('warning');
    });
});

describe('contractMissingTone', () => {
    it('follows the consequence of the unresolved-contract finding and defaults to a warning', () => {
        const f = finding('order.contract-unresolved', { id: 'u', lineRef: null });
        const info = (consequence: string): FindingConsequence =>
            ({ consequence }) as unknown as FindingConsequence;
        expect(contractMissingTone([f], new Map([['u', info('hold')]]))).toBe('danger');
        expect(contractMissingTone([f], new Map([['u', info('warn')]]))).toBe('warning');
        expect(contractMissingTone([], new Map())).toBe('warning');
    });
});
