import { UserInputError } from '@vendure/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

export interface MemberFilterInput {
    in?: readonly string[] | null;
    notIn?: readonly string[] | null;
}

export const MAX_FILTER_VALUES = 200;

export function assertFilterValues(...lists: (readonly string[] | null | undefined)[]): void {
    for (const list of lists) {
        if (list && list.length > MAX_FILTER_VALUES) {
            throw new UserInputError(`At most ${MAX_FILTER_VALUES} values per filter`);
        }
    }
}

// Rejects a value outside a fixed set, so a client string never selects an SQL fragment by accident.
export function assertKnownMembers(
    list: readonly string[] | null | undefined,
    known: Record<string, unknown>,
): void {
    for (const value of list ?? []) {
        if (!Object.prototype.hasOwnProperty.call(known, value)) {
            throw new UserInputError(`Unknown filter value: ${value}`);
        }
    }
}

// The empty string is the "Not specified" member and stands for NULL or empty.
function clause(
    column: string,
    key: string,
    values: readonly string[],
    negate: boolean,
    expand?: (arrayExpr: string) => string,
): string {
    const real = values.filter(v => v !== '');
    const hasEmpty = values.length !== real.length;
    const empty = `(${column} IS NULL OR CAST(${column} AS TEXT) = '')`;
    const notEmpty = `(${column} IS NOT NULL AND CAST(${column} AS TEXT) <> '')`;
    const set = expand ? expand(`ARRAY[:...${key}]::text[]`) : `(:...${key})`;
    const list = `CAST(${column} AS TEXT) IN ${set}`;
    const notList = `CAST(${column} AS TEXT) NOT IN ${set}`;
    if (!negate) {
        if (!real.length) return empty;
        return hasEmpty ? `(${list} OR ${empty})` : list;
    }
    if (!real.length) return notEmpty;
    return hasEmpty ? `(${notList} AND ${notEmpty})` : `(${column} IS NULL OR ${notList})`;
}

// An empty or missing list adds no condition.
export function applyMemberFilter<E extends ObjectLiteral>(
    qb: SelectQueryBuilder<E>,
    column: string,
    key: string,
    filter: MemberFilterInput,
    expand?: (arrayExpr: string) => string,
): void {
    assertFilterValues(filter.in, filter.notIn);
    const include = filter.in ?? [];
    const exclude = filter.notIn ?? [];
    if (include.length) {
        qb.andWhere(clause(column, `${key}In`, include, false, expand), {
            [`${key}In`]: include.filter(v => v !== ''),
        });
    }
    if (exclude.length) {
        qb.andWhere(clause(column, `${key}NotIn`, exclude, true, expand), {
            [`${key}NotIn`]: exclude.filter(v => v !== ''),
        });
    }
}
