import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { contractDefectRuleKey, type ContractDefectRuleItem } from '../../api/contractDefects';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`contractDefects.columns.${field}`);

export const CONTRACT_DEFECT_URL_PREFIX = 'cd';

export function buildContractDefectColumns(
    rules: readonly ContractDefectRuleItem[],
): AdvancedDataTableColumn[] {
    return [
        {
            field: 'number',
            header: col('number'),
            sortField: 'number',
            width: 160,
            minWidth: 120,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: ['contains', 'eq'],
            mobile: { primary: true },
        },
        {
            field: 'rule',
            header: col('rule'),
            width: 320,
            minWidth: 200,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: rules.map(rule => ({
                value: rule.code,
                get label() {
                    return tr(contractDefectRuleKey(rule.code));
                },
            })),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'partner',
            header: col('partner'),
            width: 240,
            minWidth: 160,
            priority: 8,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'organization',
            header: col('organization'),
            width: 220,
            minWidth: 150,
            priority: 6,
            filterConfig: NOT_FILTERED,
            ...entityFilter('organizationByErpId', { serverField: 'organizationId' }),
        },
        {
            field: 'termEnd',
            header: col('termEnd'),
            sortField: 'termEnd',
            width: 150,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
            filterField: 'validTo',
            filterOperators: ['between', 'before', 'after'],
        },
        {
            field: 'manager',
            header: col('manager'),
            width: 180,
            minWidth: 130,
            priority: 5,
            filterConfig: NOT_FILTERED,
            ...entityFilter('administrator', { serverField: 'managerId' }),
        },
    ];
}
