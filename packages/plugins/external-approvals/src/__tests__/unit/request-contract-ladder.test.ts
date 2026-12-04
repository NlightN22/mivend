import { describe, expect, it } from 'vitest';

import { approvalBodyViolations } from '../../request-contract/request-contract';

const base = {
    source: 'mivend',
    documentId: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    documentVersion: 1,
    initiator: { system: 'erp', id: 'staff-1' },
};
const term = {
    customer: { id: 'cp-1', name: 'Customer 1' },
    requestedDays: 5,
    totalDays: 19,
    prepaid: false,
};
const reservation = (patch: object) => ({
    ...base,
    approvalType: 'reservation.extension',
    reservationExtension: { ...term, ...patch },
});
const plan = {
    number: 'PLAN-2026-01',
    period: { from: '2026-01-01', to: '2026-03-31' },
    department: { id: 'dep-1', name: 'Department 1' },
    scope: { kind: 'department', subjectName: 'Department 1' },
    reason: 'The territory changed',
};
const cancellation = (patch: object, top: object = {}) => ({
    ...base,
    approvalType: 'sales-plan.cancellation',
    salesPlanCancellation: { ...plan, ...patch },
    ...top,
});
const totals = [{ metric: 'turnover', amount: '10.00' }];

describe('contract 3.0.0 reservation.extension', () => {
    it('accepts a first reservation and an extension', () => {
        expect(approvalBodyViolations(reservation({}))).toEqual([]);
        expect(approvalBodyViolations(reservation({ currentExpiry: '2026-12-20' }))).toEqual([]);
    });

    it.each([
        ['without totalDays', { totalDays: undefined }],
        ['total below requested', { totalDays: 4 }],
        ['total above 365', { totalDays: 366 }],
        ['expiry year out of range', { currentExpiry: '2300-01-01' }],
    ])('refuses a request %s', (_name, patch) => {
        const body: unknown = JSON.parse(JSON.stringify(reservation(patch)));
        expect(approvalBodyViolations(body)).not.toEqual([]);
    });
});

describe('contract 3.0.0 sales-plan.cancellation', () => {
    it('accepts the minimal and the full body', () => {
        expect(approvalBodyViolations(cancellation({}))).toEqual([]);
        const full = cancellation(
            {
                totals,
                composition: { customerCount: 3, productTerritoryCount: 0 },
                planUrl: 'https://manager.example.com/sales-plans/1',
            },
            { currency: 'RUB' },
        );
        expect(approvalBodyViolations(full)).toEqual([]);
    });

    it.each([
        ['a blank reason', cancellation({ reason: '  ' })],
        ['a long reason', cancellation({ reason: 'x'.repeat(2001) })],
        ['totals without currency', cancellation({ totals })],
        [
            'a repeated metric',
            cancellation({ totals: [...totals, ...totals] }, { currency: 'RUB' }),
        ],
        ['a reversed period', cancellation({ period: { from: '2026-03-01', to: '2026-01-01' } })],
        ['a non-uuid document', cancellation({}, { documentId: 'plan-1' })],
        ['another kind block', cancellation({}, { salesPlan: {} })],
    ])('refuses %s', (_name, body) => {
        expect(approvalBodyViolations(body)).not.toEqual([]);
    });
});
