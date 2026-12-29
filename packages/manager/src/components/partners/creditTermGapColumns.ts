import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { CREDIT_TERM_GAP_CODES, creditTermGapKey } from '../../api/creditTermGaps';
import { tr } from '../../utils/lazyLabels';

const PLAIN = { filterConfig: { type: 'none' } } as const;
const col = (field: string): string => tr(`partners.defects.creditTerms.columns.${field}`);

export function buildCreditTermGapColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'partner',
            header: col('partner'),
            width: 240,
            minWidth: 180,
            priority: 10,
            required: true,
            ...PLAIN,
            ...entityFilter('partner', { serverField: 'partnerId' }),
            mobile: { primary: true },
        },
        {
            field: 'number',
            header: col('number'),
            width: 120,
            minWidth: 100,
            priority: 6,
            ...PLAIN,
            filterType: 'string',
            filterField: 'partnerNumber',
            filterOperators: ['contains'],
        },
        {
            field: 'gap',
            header: col('gap'),
            width: 260,
            minWidth: 180,
            priority: 9,
            ...PLAIN,
            filterType: 'select',
            filterField: 'gapCode',
            filterOptions: CREDIT_TERM_GAP_CODES.map(value => ({
                value,
                get label() {
                    return tr(creditTermGapKey(value));
                },
            })),
            filterOperators: ['in'],
        },
        {
            field: 'counterparty',
            header: col('counterparty'),
            width: 200,
            minWidth: 140,
            priority: 8,
            ...PLAIN,
        },
        {
            field: 'contract',
            header: col('contract'),
            width: 140,
            minWidth: 110,
            priority: 7,
            ...PLAIN,
        },
        {
            field: 'contractDays',
            header: col('contractDays'),
            width: 150,
            minWidth: 100,
            priority: 5,
            ...PLAIN,
            filterType: 'number',
            filterOperators: ['gte', 'lte', 'eq'],
        },
        {
            field: 'counterpartyDays',
            header: col('counterpartyDays'),
            width: 130,
            minWidth: 100,
            priority: 4,
            ...PLAIN,
        },
        {
            field: 'partnerDays',
            header: col('partnerDays'),
            width: 120,
            minWidth: 100,
            priority: 3,
            ...PLAIN,
        },
        {
            field: 'manager',
            header: col('manager'),
            width: 180,
            minWidth: 130,
            priority: 2,
            ...PLAIN,
            ...entityFilter('administrator', { serverField: 'responsibleId' }),
        },
    ];
}
