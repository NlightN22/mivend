export interface PopulationCounterparty {
    id: number;
    erpId: string;
    name: string;
    taxId: string | null;
    registrationCode: string | null;
    holdingErpId: string | null;
    managerId: string | null;
    isActive: boolean;
    createdAt: Date;
}

export type PopulationFlag =
    | 'head-missing'
    | 'head-other-tax-id'
    | 'same-tax-id-other-registration'
    | 'oversized';

export interface PopulationReview {
    flag: PopulationFlag;
    counterpartyId: number | null;
}

export interface PopulationComponent {
    key: number;
    memberIds: number[];
    name: string;
    status: 'active' | 'inactive';
    responsibleManagerId: string | null;
    reviews: PopulationReview[];
}

export const DEFAULT_SIZE_LIMIT = 50;

const clean = (value: string | null): string => (value ?? '').trim();

function find(parent: number[], i: number): number {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    for (let node = i; parent[node] !== root; ) {
        const next = parent[node];
        parent[node] = root;
        node = next;
    }
    return root;
}

function compareManagers(a: string, b: string): number {
    const numeric = /^\d+$/.test(a) && /^\d+$/.test(b);
    if (numeric) return Number(a) - Number(b);
    return a < b ? -1 : a > b ? 1 : 0;
}

function mostFrequent<T>(values: T[], tieBreak: (a: T, b: T) => number): T | null {
    const counts = new Map<T, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    let best: T | null = null;
    for (const [value, count] of counts) {
        if (best === null) best = value;
        else {
            const bestCount = counts.get(best)!;
            if (count > bestCount || (count === bestCount && tieBreak(value, best) < 0))
                best = value;
        }
    }
    return best;
}

export function buildPopulation(
    input: readonly PopulationCounterparty[],
    sizeLimit: number = DEFAULT_SIZE_LIMIT,
): PopulationComponent[] {
    const rows = [...input].sort((a, b) => a.id - b.id);
    const byErp = new Map<string, number>();
    for (const [i, row] of rows.entries()) if (!byErp.has(row.erpId)) byErp.set(row.erpId, i);
    const parent = rows.map((_, i) => i);
    const union = (a: number, b: number): void => {
        const ra = find(parent, a);
        const rb = find(parent, b);
        if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
    };

    const reviews = new Map<number, PopulationReview[]>();
    const addReview = (i: number, flag: PopulationFlag, counterpartyId: number | null): void => {
        const list = reviews.get(i) ?? [];
        list.push({ flag, counterpartyId });
        reviews.set(i, list);
    };
    const headVotes = new Map<number, number>();
    const byTax = new Map<string, number[]>();

    for (const [i, row] of rows.entries()) {
        const head = clean(row.holdingErpId);
        if (head && head !== row.erpId) {
            const h = byErp.get(head);
            if (h === undefined) addReview(i, 'head-missing', row.id);
            else {
                union(i, h);
                headVotes.set(h, (headVotes.get(h) ?? 0) + 1);
                const own = clean(row.taxId);
                const theirs = clean(rows[h].taxId);
                if (own && theirs && own !== theirs) addReview(i, 'head-other-tax-id', row.id);
            }
        }
        const tax = clean(row.taxId);
        if (tax) byTax.set(tax, [...(byTax.get(tax) ?? []), i]);
    }
    for (const group of byTax.values()) {
        for (const other of group.slice(1)) union(group[0], other);
        const codes = new Set(group.map(i => clean(rows[i].registrationCode)));
        if (codes.size > 1)
            for (const i of group) addReview(i, 'same-tax-id-other-registration', rows[i].id);
    }

    const members = new Map<number, number[]>();
    for (let i = 0; i < rows.length; i++) {
        const root = find(parent, i);
        members.set(root, [...(members.get(root) ?? []), i]);
    }
    return [...members.values()]
        .map(list => {
            const heads = list.filter(i => headVotes.has(i));
            const head = [...heads].sort(
                (a, b) => headVotes.get(b)! - headVotes.get(a)! || rows[a].id - rows[b].id,
            )[0];
            const oldest = [...list].sort(
                (a, b) =>
                    rows[a].createdAt.getTime() - rows[b].createdAt.getTime() ||
                    rows[a].id - rows[b].id,
            )[0];
            const found = list.flatMap(i => reviews.get(i) ?? []);
            if (list.length > sizeLimit) found.push({ flag: 'oversized', counterpartyId: null });
            return {
                key: rows[list[0]].id,
                memberIds: list.map(i => rows[i].id),
                name: rows[head ?? oldest].name,
                status: list.some(i => rows[i].isActive) ? 'active' : 'inactive',
                responsibleManagerId: mostFrequent(
                    list.map(i => rows[i].managerId).filter((m): m is string => !!m),
                    compareManagers,
                ),
                reviews: found,
            } satisfies PopulationComponent;
        })
        .sort((a, b) => a.key - b.key);
}
