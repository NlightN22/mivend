import { UserInputError } from '@vendure/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { MatchRank, foldKey, rankMatch, searchVariants } from './lang-search';
import { langSearchSql } from './lang-search-query';
import type { ListQueryConfig, SuggestSpec } from './list-filter-engine';

export const SUGGEST_DEFAULT_LIMIT = 10;
export const SUGGEST_MAX_LIMIT = 20;
export const SUGGEST_MAX_PREFIX = 64;

export function clampSuggestLimit(limit: number | undefined | null): number {
    const n = Math.trunc(limit ?? SUGGEST_DEFAULT_LIMIT);
    return Math.min(Math.max(n, 1), SUGGEST_MAX_LIMIT);
}

export function suggestSpecFor(config: ListQueryConfig, field: string): SuggestSpec {
    const spec = Object.prototype.hasOwnProperty.call(config.fields, field)
        ? config.fields[field].suggest
        : undefined;
    if (!spec) throw new UserInputError(`No suggestions for "${field}"`);
    return spec;
}

export function groupSuggestSpecFor(config: ListQueryConfig, field: string): SuggestSpec {
    const spec = Object.prototype.hasOwnProperty.call(config.fields, field)
        ? config.fields[field].group?.suggest
        : undefined;
    if (!spec) throw new UserInputError(`No group suggestions for "${field}"`);
    return spec;
}

// An empty prefix is valid: the picker shows the first values on open.
export function normalizeSuggestPrefix(config: ListQueryConfig, prefix: string): string {
    const max = Math.min(config.limits?.maxTextLength ?? SUGGEST_MAX_PREFIX, SUGGEST_MAX_PREFIX);
    const text = prefix.trim();
    if (text.length > max) throw new UserInputError('Invalid suggestion prefix');
    return text;
}

// Empty prefix lists the first values by name; a search key matches the folded key and ranks best hits first,
// otherwise a prefix on lower(value) COLLATE "C" (btree range and order). Callers set the limit and dedupe.
export function applySuggest<E extends ObjectLiteral>(
    qb: SelectQueryBuilder<E>,
    spec: SuggestSpec,
    prefix: string,
): void {
    const key = `lower(${spec.valueSql}) COLLATE "C"`;
    qb.select(spec.valueSql, 'value');
    const search = prefix && spec.searchKeySql ? langSearchSql(spec.searchKeySql, prefix) : null;
    if (prefix && spec.searchKeySql) {
        if (search) qb.andWhere(search.where, search.params);
        else qb.andWhere('1 = 0');
    } else if (prefix) {
        qb.andWhere(`${key} LIKE lower(:suggestPrefix) || '%'`, {
            suggestPrefix: prefix.replace(/[\\%_]/g, '\\$&'),
        });
    }
    if (spec.whereSql) qb.andWhere(spec.whereSql);
    if (spec.distinct) qb.groupBy(spec.valueSql);
    if (search) {
        qb.orderBy(spec.distinct ? `MIN(${search.rank})` : search.rank).addOrderBy(key);
    } else {
        qb.orderBy(key);
    }
    qb.addOrderBy(spec.valueSql);
}

// A small fixed list (a code registry): language-forgiving, best match first, then by name.
export function suggestFromValues(
    values: readonly string[],
    prefix: string,
    limit: number,
): string[] {
    const variants = searchVariants(prefix);
    if (prefix.trim() && variants.length === 0) return [];
    return values
        .map(value => ({ value, rank: variants.length ? rankMatch(foldKey(value), variants) : 0 }))
        .filter(r => r.rank !== MatchRank.None)
        .sort((a, b) => a.rank - b.rank || a.value.localeCompare(b.value))
        .slice(0, limit)
        .map(r => r.value);
}

// Values that repeat are fetched twice over so that dedupe still fills the page.
export function suggestFetchLimit(spec: SuggestSpec, limit: number): number {
    return spec.repeats && !spec.distinct ? limit * 2 : limit;
}

export function dedupeSuggestions(rows: { value: string | null }[], limit: number): string[] {
    const seen = new Set<string>();
    for (const { value } of rows) {
        if (value !== null) seen.add(value);
        if (seen.size >= limit) break;
    }
    return [...seen];
}
