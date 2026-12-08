import { Brackets } from 'typeorm';
import type { ObjectLiteral, SelectQueryBuilder, WhereExpressionBuilder } from 'typeorm';

import { escapeLike, parseFilter, parseSort } from './list-options';
import type { FilterNode, ListOptionsInput } from './list-options';

function leaf(
    qb: WhereExpressionBuilder,
    node: Extract<FilterNode, { kind: 'cond' }>,
    param: string,
): void {
    const column = node.column;
    switch (node.op) {
        case 'eq':
            return void qb.where(`${column} = :${param}`, { [param]: node.value });
        case 'neq':
            return void qb.where(`${column} != :${param}`, { [param]: node.value });
        case 'like':
            return void qb.where(`${column} ILIKE :${param} ESCAPE '\\'`, {
                [param]: `%${escapeLike(String(node.value))}%`,
            });
        case 'nlike':
            return void qb.where(`${column} NOT ILIKE :${param} ESCAPE '\\'`, {
                [param]: `%${escapeLike(String(node.value))}%`,
            });
        case 'in':
            return void qb.where(`${column} IN (:...${param})`, { [param]: node.value });
        case 'nin':
            return void qb.where(`${column} NOT IN (:...${param})`, { [param]: node.value });
        case 'isnull':
            return void qb.where(node.value ? `${column} IS NULL` : `${column} IS NOT NULL`);
    }
}

function buildBrackets(node: FilterNode, counter: { n: number }): Brackets {
    return new Brackets(qb => {
        if (node.kind === 'cond') {
            leaf(qb, node, `p${counter.n++}`);
            return;
        }
        for (const child of node.children) {
            const inner = buildBrackets(child, counter);
            if (node.operator === 'OR') qb.orWhere(inner);
            else qb.andWhere(inner);
        }
    });
}

export function applyList(
    qb: SelectQueryBuilder<ObjectLiteral>,
    options: ListOptionsInput,
    filterFields: Record<string, string>,
    sortFields: Record<string, string>,
    fallbackSort: { column: string; direction: 'ASC' | 'DESC' },
): void {
    const node = parseFilter(options, filterFields);
    if (node) qb.andWhere(buildBrackets(node, { n: 0 }));
    const [first, ...rest] = parseSort(options, sortFields, fallbackSort);
    qb.orderBy(first.column, first.direction);
    for (const spec of rest) qb.addOrderBy(spec.column, spec.direction);
    qb.addOrderBy('e.id', 'DESC');
}
