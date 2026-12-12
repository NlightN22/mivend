import type { FieldSpec, ListQueryConfig } from 'shared';

import type { SubjectType } from '../types';
import { COUNTERPARTY_SLICES } from './counterparty-slices';
import { ORDER_SLICES, PARTNER_SLICES, PRODUCT_SLICES } from './other-slices';
import type { SliceDefinition } from './slice-definition';

export const SLICES: readonly SliceDefinition[] = [
    ...COUNTERPARTY_SLICES,
    ...PARTNER_SLICES,
    ...PRODUCT_SLICES,
    ...ORDER_SLICES,
];

const BY_KEY = new Map(SLICES.map(def => [def.key, def]));

export const sliceByKey = (key: string): SliceDefinition | undefined => BY_KEY.get(key);

// A constant pseudo field: `eq: true` is always false and `eq: false` always true, so the tree can say "none" and "all".
export const NEVER_FIELD = '__never';

const configs = new Map<SubjectType, ListQueryConfig>();

// One engine config per subject: every slice is a field with its operators fixed by the catalog.
export function scopeFilterConfig(subject: SubjectType): ListQueryConfig {
    const cached = configs.get(subject);
    if (cached) return cached;
    const fields: Record<string, FieldSpec> = {
        [NEVER_FIELD]: { kind: 'boolean', sql: 'false', operators: ['eq'] },
    };
    for (const def of SLICES.filter(s => s.subject === subject)) {
        fields[def.key] = { ...def.field, operators: def.operators };
    }
    const config: ListQueryConfig = {
        fields,
        sortable: [],
        paramPrefix: 'scope',
        defaultSql: 'false',
        tiebreakerSql: 'false',
        allowOr: true,
        limits: { maxConditions: 60, maxValues: 200, maxTextLength: 200 },
    };
    configs.set(subject, config);
    return config;
}
