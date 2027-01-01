import { describe, expect, it } from 'vitest';
import { CONTRACT_DEFECT_RULES } from '../../../../plugins/partners/src/contract-defect-rules';
import en from '../../i18n/en/contractDefects';
import ru from '../../i18n/ru/contractDefects';
import { contractDefectRuleKey } from '../../api/contractDefects';
import { DEFECT_TABS, visibleDefectTabs } from '../../api/partnerDefects';
import { buildContractDefectColumns } from '../../components/partners/contractDefectColumns';
import {
    conditionsFromQuery,
    toVendureFilter,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('contract defects labels', () => {
    it('has the same keys in en and ru', () => {
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });

    it('labels every rule code of the server registry in both languages', () => {
        for (const rule of CONTRACT_DEFECT_RULES) {
            const key = contractDefectRuleKey(rule.code).replace('contractDefects.', '');
            expect(keys(en)).toContain(key);
            expect(keys(ru)).toContain(key);
            expect(rule.labelKey).toBe(contractDefectRuleKey(rule.code));
        }
        expect(Object.keys(en.rule)).toHaveLength(CONTRACT_DEFECT_RULES.length);
    });
});

describe('contracts defect tab', () => {
    it('is registered and needs ReadCounterparty', () => {
        expect(DEFECT_TABS).toContain('contracts');
        expect(visibleDefectTabs(p => p === 'ReadCounterparty')).toContain('contracts');
        expect(visibleDefectTabs(p => p !== 'ReadCounterparty')).not.toContain('contracts');
    });
});

describe('contract defect filters', () => {
    const columns = toFilterColumns(
        buildContractDefectColumns([{ code: 'no-term', labelKey: 'contractDefects.rule.no-term' }]),
    );

    it('offers rule options from the given registry rows only', () => {
        const rule = columns.find(c => c.key === 'rule');
        expect(rule?.options?.map(o => o.value)).toEqual(['no-term']);
    });

    it('reads a preset term range from the query into a validTo filter', () => {
        const conditions = conditionsFromQuery('termEnd:between:2027-01-01,2027-03-31', columns);
        expect(conditions).toHaveLength(1);
        const filter = toVendureFilter(conditions, columns) as {
            validTo: { between: { start: string; end: string } };
        };
        expect(new Date(filter.validTo.between.start).getDate()).toBe(1);
        expect(new Date(filter.validTo.between.start).getMonth()).toBe(0);
        expect(new Date(filter.validTo.between.end).getMonth()).toBe(3);
    });

    it('maps rule, organization and manager to the server fields', () => {
        const conditions = conditionsFromQuery(
            'rule:in:no-scan;organization:in:org-1;manager:in:7',
            columns,
        );
        const filter = toVendureFilter(conditions, columns) as Record<string, unknown>;
        expect(Object.keys(filter).sort()).toEqual(['managerId', 'organizationId', 'rule']);
    });
});
