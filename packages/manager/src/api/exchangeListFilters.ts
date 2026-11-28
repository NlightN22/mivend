import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { listOperators } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterToVendure';
import type {
    ConsistencyReportListOptions,
    IntegrationInboxIssueListOptions,
    IntegrationOutboxProblemListOptions,
} from './generated/graphql';

export interface ListRequest {
    conditions: FilterCondition[];
    view: string;
    search: string;
    sort: { field: string; dir: 'ASC' | 'DESC' };
    skip: number;
    take: number;
}

type Filter = Record<string, unknown>;

// Builder conditions, the chip and the search term must all hold: the search fields are OR-ed with each other
// at the top level, everything else sits in `_and` groups, which the server ANDs with them.
function toServerFilter(
    conditions: FilterCondition[],
    columns: FilterColumn[],
    fixed: Filter,
    search: string,
    searchFields: string[],
): { filter: Filter; filterOperator: 'AND' | 'OR' } {
    const built = toVendureFilter(conditions, columns);
    const groups: Filter[] = [];
    for (const [field, operators] of Object.entries({ ...built, ...fixed })) {
        if (field === '_and') groups.push(...(operators as Filter[]));
        else groups.push({ [field]: operators });
    }
    const term = search.trim();
    const filter: Filter = groups.length ? { _and: groups } : {};
    if (term) for (const f of searchFields) filter[f] = { contains: term };
    return { filter, filterOperator: term ? 'OR' : 'AND' };
}

function paging(req: ListRequest): { skip: number; take: number } {
    return { skip: req.skip, take: req.take };
}

export function toInboxOptions(
    req: ListRequest,
    columns: FilterColumn[],
): IntegrationInboxIssueListOptions {
    const fixed = req.view === 'all' ? {} : { status: { eq: req.view } };
    return {
        ...paging(req),
        ...toServerFilter(req.conditions, columns, fixed, req.search, ['entityId']),
        sort: { [req.sort.field]: req.sort.dir },
    } as IntegrationInboxIssueListOptions;
}

export function toOutboxOptions(
    req: ListRequest,
    columns: FilterColumn[],
): IntegrationOutboxProblemListOptions {
    const fixed = req.view === 'all' ? {} : { status: { eq: req.view } };
    return {
        ...paging(req),
        ...toServerFilter(req.conditions, columns, fixed, req.search, ['eventId']),
        sort: { [req.sort.field]: req.sort.dir },
    } as IntegrationOutboxProblemListOptions;
}

const REPORT_LISTS = {
    source: ['sources', 'excludeSources'],
    type: ['types', 'excludeTypes'],
    severity: ['severities', 'excludeSeverities'],
    entityType: ['entityTypes', 'excludeEntityTypes'],
} as const;

// The reports query takes value lists per field, not the generic filter.
export function toReportOptions(req: ListRequest): ConsistencyReportListOptions {
    const options: ConsistencyReportListOptions = {
        ...paging(req),
        status: req.view === 'all' ? undefined : req.view,
    };
    for (const c of req.conditions) {
        const lists = REPORT_LISTS[c.columnKey as keyof typeof REPORT_LISTS];
        if (!lists || (c.operator !== 'in' && c.operator !== 'notIn')) continue;
        const picked = Array.isArray(c.value) ? c.value : [c.value];
        if (!picked.length) continue;
        Object.assign(options, {
            [lists[c.operator === 'in' ? 0 : 1]]: listOperators(c.operator, picked)[c.operator],
        });
    }
    return options;
}
