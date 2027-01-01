import { describe, it, expect } from 'vitest';
import { buildPolicyRows, isRowDirty, policyCaption } from '../../utils/checkPolicyRows';

const defs = [
    {
        code: 'erp.organization-stock',
        subjectType: 'order',
        stages: ['pre-reserve', 'pre-send-to-erp'],
        description: 'd',
        defaultConsequence: 'warn',
        allowedConsequences: ['info', 'warn', 'hold'],
        stageConsequences: null,
        stageDefaults: null,
        defaultEnabled: true,
        scheduleRefusals: {},
    },
];

describe('buildPolicyRows', () => {
    it('creates one row per check and stage, using defaults when no policy is stored', () => {
        const rows = buildPolicyRows(defs, []);
        expect(rows.map(r => r.key)).toEqual([
            'erp.organization-stock:pre-reserve',
            'erp.organization-stock:pre-send-to-erp',
        ]);
        expect(rows[0]).toMatchObject({ consequence: 'warn', enabled: true, recipient: '' });
        expect(rows[0].allowedConsequences).toEqual(['info', 'warn', 'hold']);
    });

    it('uses the stored policy and reports dirty only after an edit', () => {
        const [row] = buildPolicyRows(defs, [
            {
                id: '1',
                checkCode: 'erp.organization-stock',
                stage: 'pre-reserve',
                branchId: null,
                consequence: 'hold',
                recipient: 'head',
                enabled: false,
                warnFrom: null,
                blockFrom: null,
                scheduleState: 'none',
            },
        ]);
        expect(row).toMatchObject({ consequence: 'hold', recipient: 'head', enabled: false });
        expect(isRowDirty(row)).toBe(false);
        row.consequence = 'warn';
        expect(isRowDirty(row)).toBe(true);
    });

    it('takes the per-stage default consequence, enablement and the stage-only consequence', () => {
        const rows = buildPolicyRows(
            [
                {
                    ...defs[0],
                    code: 'order.multiplicity',
                    stages: ['cart', 'on-edit'],
                    stageConsequences: { cart: ['block'] },
                    stageDefaults: { cart: 'block', 'on-edit': 'warn' },
                    defaultEnabled: { cart: false },
                },
            ],
            [],
        );
        expect(rows.map(r => [r.stage, r.consequence, r.enabled])).toEqual([
            ['cart', 'block', false],
            ['on-edit', 'warn', true],
        ]);
        expect(rows[0].allowedConsequences).toEqual(['info', 'warn', 'hold', 'block']);
        expect(rows[1].allowedConsequences).toEqual(['info', 'warn', 'hold']);
    });

    it('shows a branch override over the global row, and marks a row without one as inherited', () => {
        interface PolicyResult {
            id: string;
            checkCode: string;
            stage: string;
            branchId: string | null;
            consequence: string;
            recipient: null;
            enabled: boolean;
        }

        const policy = (branchId: string | null, consequence: string): PolicyResult => ({
            id: `${branchId}`,
            checkCode: 'erp.organization-stock',
            stage: 'pre-reserve',
            branchId,
            consequence,
            recipient: null,
            enabled: true,
        });
        const policies = [policy(null, 'hold'), policy('b1', 'info')];
        const [own] = buildPolicyRows(defs, policies, 'b1');
        expect(own).toMatchObject({ branchId: 'b1', inherited: false, consequence: 'info' });
        const [other] = buildPolicyRows(defs, policies, 'b2');
        expect(other).toMatchObject({ branchId: 'b2', inherited: true, consequence: 'hold' });
        const [global] = buildPolicyRows(defs, policies, null);
        expect(global).toMatchObject({ branchId: null, inherited: false, consequence: 'hold' });
    });

    it('explains the credit limit checkout policy, which routes placement, and nothing else', () => {
        const row = { checkCode: 'credit.limit', stage: 'checkout', consequence: 'hold' };
        expect(policyCaption(row)).toContain('waits for manager confirmation');
        expect(policyCaption({ ...row, consequence: 'warn' })).toContain('acknowledges');
        expect(policyCaption({ ...row, stage: 'on-edit' })).toBeNull();
        expect(policyCaption({ ...row, checkCode: 'order.multiplicity' })).toBeNull();
    });

    it('captions a confirmation matrix row by its consequence', () => {
        const matrix = {
            checkCode: 'payment.confirmation.cash.pickup.deferred',
            stage: 'placement',
            consequence: 'hold' as const,
        };
        expect(policyCaption(matrix)).toContain('manager confirms');
        expect(policyCaption({ ...matrix, consequence: 'warn' })).toContain('goes on to the ERP');
    });

    it('captions a credit placement row by its consequence', () => {
        const credit = {
            checkCode: 'payment.credit.limit-exceeded',
            stage: 'placement',
            consequence: 'hold' as const,
        };
        expect(policyCaption(credit)).toContain('manager confirms');
        expect(policyCaption({ ...credit, consequence: 'warn' })).toContain(
            'confirmation matrix case',
        );
        expect(policyCaption({ ...credit, stage: 'checkout' })).toBeNull();
    });

    it('shows a manager control with its stage-only consequence and the subject type', () => {
        const manager = {
            ...defs[0],
            code: 'manager.credit-term-extension',
            subjectType: 'manager',
            stages: ['extend-credit-term'],
            defaultConsequence: 'require-approval',
            allowedConsequences: ['info', 'warn', 'block'],
            stageConsequences: { 'extend-credit-term': ['require-approval'] },
        };
        const [row] = buildPolicyRows([manager], []);
        expect(row).toMatchObject({
            subjectType: 'manager',
            stage: 'extend-credit-term',
            consequence: 'require-approval',
        });
        expect(row.allowedConsequences).toEqual(['info', 'warn', 'block', 'require-approval']);
    });
});
