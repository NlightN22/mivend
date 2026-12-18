import type { ReportingGraph } from '@mivend/plugin-access-control';

import type { CustomerTotalsDto } from './customer-total.types';

export interface PersonTotals extends CustomerTotalsDto {
    // Null: no person of the caller's team is responsible for these customers.
    person: string | null;
}

export interface LevelTree {
    members: Set<string | null>;
    totals: CustomerTotalsDto;
    children: Array<{ erpId: string; totals: CustomerTotalsDto }>;
    // The persons whose customers belong to this level itself.
    direct: Array<string | null>;
    directCustomers: number;
    // From the top of what the caller sees down to the person.
    path: string[];
}

const SUMS = ['total', 'primaryAmount', 'productAmount'] as const;
const COUNTS = [
    'customers',
    'missingPrimary',
    'missingProduct',
    'draftOnly',
    'notAdded',
    'otherTerritory',
] as const;

export function addTotals(rows: readonly CustomerTotalsDto[]): CustomerTotalsDto {
    const result: CustomerTotalsDto = {
        customers: 0,
        total: null,
        primaryAmount: null,
        productAmount: null,
        missingPrimary: 0,
        missingProduct: 0,
        draftOnly: 0,
        notAdded: 0,
        otherTerritory: 0,
    };
    for (const row of rows) {
        for (const key of COUNTS) result[key] += Number(row[key]);
        for (const key of SUMS) {
            if (row[key] !== null) result[key] = (result[key] ?? 0) + Number(row[key]);
        }
    }
    return result;
}

// One level of the reporting hierarchy. Every customer sits on one person, so a subtree sum counts nobody twice,
// also when a person reports to several heads. root = the caller's ERP id, null for the whole company.
export function levelTree(
    persons: readonly PersonTotals[],
    graph: ReportingGraph,
    root: string | null,
    person: string | null,
): LevelTree {
    const at = person ?? root;
    const subtree = at === null ? null : graph.subtree(at);
    // The caller's own level holds everything the caller sees.
    const everything = at === root;
    const mine = persons.filter(p => everything || (p.person !== null && subtree?.has(p.person)));
    const totalsOf = (ids: ReadonlySet<string>): CustomerTotalsDto =>
        addTotals(persons.filter(p => p.person !== null && ids.has(p.person)));

    const childIds =
        at !== null
            ? graph.directs(at)
            : graph.tops(persons.flatMap(p => (p.person === null ? [] : [p.person])));
    const direct: Array<string | null> = at === root ? [null] : [];
    if (at !== null) direct.push(at);
    return {
        members: new Set(mine.map(p => p.person)),
        totals: addTotals(mine),
        children: childIds
            .map(erpId => ({ erpId, totals: totalsOf(graph.subtree(erpId)) }))
            .filter(child => child.totals.customers > 0),
        direct,
        directCustomers: addTotals(persons.filter(p => direct.includes(p.person))).customers,
        path: at === null ? [] : graph.path(root, at),
    };
}
