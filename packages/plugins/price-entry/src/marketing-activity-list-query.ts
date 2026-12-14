import type { SelectQueryBuilder } from 'typeorm';
import {
    applyListFilter as applyFilter,
    applyListSort as applySort,
    normalizeDocumentNumber,
    type FieldSpec,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import { REGISTRY_STATUS_SQL } from './discount-registry-list-query';
import type { MarketingActivity } from './marketing-activity.entity';
import { CURRENT_PARTNER_IDS_SQL } from './partner-link-sql';

export type MarketingActivityFilter = ListFilter;
export type MarketingActivitySort = ListSort;

const A = '"activity"';
const E = '"entry"';

// The only fields a client may filter or sort by; the key is the GraphQL field name.
const FIELDS: Record<string, FieldSpec> = {
    number: { kind: 'string', sql: `${A}."number"`, normalize: normalizeDocumentNumber },
    createdAt: { kind: 'date', sql: `${A}."createdAt"` },
    title: { kind: 'string', sql: `${A}."title"` },
    goal: { kind: 'string', sql: `${A}."goal"` },
    budget: { kind: 'number', sql: `${A}."budget"` },
    kind: { kind: 'string', sql: `${A}."kind"` },
    status: { kind: 'string', sql: REGISTRY_STATUS_SQL },
    periodFrom: { kind: 'date', sql: `${A}."periodFrom"` },
    periodTo: { kind: 'date', sql: `${A}."periodTo"` },
    scope: { kind: 'string', sql: `${A}."scope"` },
    percent: { kind: 'number', sql: `${E}."percent"` },
    productGroup: { kind: 'string', sql: `${E}."facetValueCode"` },
    partner: {
        kind: 'string',
        sql: CURRENT_PARTNER_IDS_SQL,
        array: true,
        operators: ['in', 'notIn'],
    },
};

export const CONFIG: ListQueryConfig = {
    fields: FIELDS,
    sortable: Object.keys(FIELDS).filter(field => field !== 'partner'),
    paramPrefix: 'mktFilter',
    defaultSql: `${A}."createdAt"`,
    tiebreakerSql: `${A}."id"`,
    allowOr: false,
    limits: { maxConditions: 20, maxValues: 100, maxTextLength: 200 },
};

export function applyListFilter(
    qb: SelectQueryBuilder<MarketingActivity>,
    filter: MarketingActivityFilter | undefined,
): void {
    applyFilter(CONFIG, qb, filter);
}

export function applyListSort(
    qb: SelectQueryBuilder<MarketingActivity>,
    sort: MarketingActivitySort | undefined,
): void {
    applySort(CONFIG, qb, sort);
}
