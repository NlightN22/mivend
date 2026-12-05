import type { CustomerTotalsDto } from './customer-total.types';

export interface PersonTotals extends CustomerTotalsDto {
    // Null: no person of the caller's team is responsible for these customers.
    person: string | null;
}

export interface ReportingEdge {
    erpId: string;
    managerErpIds: string[];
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

function reach(start: string, next: ReadonlyMap<string, string[]>): Set<string> {
    const seen = new Set([start]);
    for (const id of seen) for (const other of next.get(id) ?? []) seen.add(other);
    return seen;
}

// One level of the reporting hierarchy. Every customer sits on one person, so a subtree sum counts nobody twice,
// also when a person reports to several heads. root = the caller's ERP id, null for the whole company.
export function levelTree(
    persons: readonly PersonTotals[],
    edges: readonly ReportingEdge[],
    root: string | null,
    person: string | null,
): LevelTree {
    const down = new Map<string, string[]>();
    const up = new Map<string, string[]>();
    for (const edge of edges) {
        up.set(edge.erpId, edge.managerErpIds);
        for (const head of edge.managerErpIds) {
            down.set(head, [...(down.get(head) ?? []), edge.erpId]);
        }
    }
    const at = person ?? root;
    const subtree = at === null ? null : reach(at, down);
    // The caller's own level holds everything the caller sees.
    const everything = at === root;
    const mine = persons.filter(p => everything || (p.person !== null && subtree?.has(p.person)));
    const totalsOf = (ids: ReadonlySet<string>): CustomerTotalsDto =>
        addTotals(persons.filter(p => p.person !== null && ids.has(p.person)));

    let childIds: string[];
    if (at !== null) {
        childIds = [...new Set(down.get(at) ?? [])].filter(id => id !== at);
    } else {
        const known = new Set<string>();
        for (const p of persons)
            if (p.person !== null) for (const id of reach(p.person, up)) known.add(id);
        childIds = [...known].filter(id => !(up.get(id) ?? []).some(head => known.has(head)));
        const covered = new Set(childIds.flatMap(id => [...reach(id, down)]));
        // A cycle without a top: each uncovered person stands on its own.
        for (const id of known) {
            if (covered.has(id)) continue;
            childIds.push(id);
            for (const below of reach(id, down)) covered.add(below);
        }
    }
    const direct: Array<string | null> = at === root ? [null] : [];
    if (at !== null) direct.push(at);
    return {
        members: new Set(mine.map(p => p.person)),
        totals: addTotals(mine),
        children: childIds
            .map(erpId => ({ erpId, totals: totalsOf(reach(erpId, down)) }))
            .filter(child => child.totals.customers > 0),
        direct,
        directCustomers: addTotals(persons.filter(p => direct.includes(p.person))).customers,
        path: pathTo(at, root, up),
    };
}

function pathTo(
    at: string | null,
    root: string | null,
    up: ReadonlyMap<string, string[]>,
): string[] {
    if (at === null) return [];
    const queue: string[][] = [[at]];
    const seen = new Set([at]);
    let longest = queue[0];
    for (const path of queue) {
        longest = path;
        if (path[0] === root) return path;
        for (const head of up.get(path[0]) ?? []) {
            if (seen.has(head)) continue;
            seen.add(head);
            queue.push([head, ...path]);
        }
    }
    return longest;
}
