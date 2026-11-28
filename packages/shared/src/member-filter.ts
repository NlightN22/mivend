import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

export interface MemberFilterInput {
    in?: readonly string[] | null;
    notIn?: readonly string[] | null;
}

// The empty string is the "Not specified" member and stands for NULL or empty.
function clause(column: string, key: string, values: readonly string[], negate: boolean): string {
    const real = values.filter(v => v !== '');
    const hasEmpty = values.length !== real.length;
    const empty = `(${column} IS NULL OR CAST(${column} AS TEXT) = '')`;
    const notEmpty = `(${column} IS NOT NULL AND CAST(${column} AS TEXT) <> '')`;
    const list = `CAST(${column} AS TEXT) IN (:...${key})`;
    const notList = `CAST(${column} AS TEXT) NOT IN (:...${key})`;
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
): void {
    const include = filter.in ?? [];
    const exclude = filter.notIn ?? [];
    if (include.length) {
        qb.andWhere(clause(column, `${key}In`, include, false), {
            [`${key}In`]: include.filter(v => v !== ''),
        });
    }
    if (exclude.length) {
        qb.andWhere(clause(column, `${key}NotIn`, exclude, true), {
            [`${key}NotIn`]: exclude.filter(v => v !== ''),
        });
    }
}
