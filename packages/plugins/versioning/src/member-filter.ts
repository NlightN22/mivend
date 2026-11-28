import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

// The empty string is the "Not specified" member (NULL or empty); lists are bound, never inlined.
export function andMember<E extends ObjectLiteral>(
    qb: SelectQueryBuilder<E>,
    column: string,
    key: string,
    include?: string[],
    exclude?: string[],
): void {
    const empty = `(${column} IS NULL OR ${column} = '')`;
    const present = `(${column} IS NOT NULL AND ${column} <> '')`;
    if (include?.length) {
        const real = include.filter(v => v !== '');
        const hasEmpty = real.length !== include.length;
        const list = `${column} IN (:...${key}In)`;
        let sql = hasEmpty ? empty : list;
        if (hasEmpty && real.length) sql = `(${list} OR ${empty})`;
        qb.andWhere(sql, { [`${key}In`]: real });
    }
    if (exclude?.length) {
        const real = exclude.filter(v => v !== '');
        const hasEmpty = real.length !== exclude.length;
        const list = `${column} NOT IN (:...${key}NotIn)`;
        let sql = hasEmpty ? present : `(${column} IS NULL OR ${list})`;
        if (hasEmpty && real.length) sql = `(${list} AND ${present})`;
        qb.andWhere(sql, { [`${key}NotIn`]: real });
    }
}
