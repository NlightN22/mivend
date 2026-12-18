export interface ReportingRow {
    erpId: string;
    managerErpIds: string[];
    active: boolean;
}

export interface ReportingEdge {
    erpId: string;
    headErpIds: string[];
}

// The links between active people: an inactive head is replaced by its own heads, to any depth.
export function effectiveEdges(rows: readonly ReportingRow[]): ReportingEdge[] {
    const heads = new Map(rows.map(row => [row.erpId, row.managerErpIds]));
    const inactive = new Set(rows.filter(row => !row.active).map(row => row.erpId));
    const resolve = (erpId: string, seen: Set<string>): string[] =>
        (heads.get(erpId) ?? []).flatMap(head => {
            if (seen.has(head)) return [];
            seen.add(head);
            return inactive.has(head) ? resolve(head, seen) : [head];
        });
    return rows
        .filter(row => row.active)
        .map(row => ({ erpId: row.erpId, headErpIds: resolve(row.erpId, new Set([row.erpId])) }));
}

function reach(start: string, next: ReadonlyMap<string, string[]>): Set<string> {
    const seen = new Set([start]);
    for (const id of seen) for (const other of next.get(id) ?? []) seen.add(other);
    return seen;
}

// Who is under whom, built from effective edges; every walk is cycle-safe.
export class ReportingGraph {
    private readonly down = new Map<string, string[]>();
    private readonly up = new Map<string, string[]>();

    constructor(edges: readonly ReportingEdge[]) {
        for (const edge of edges) {
            this.up.set(edge.erpId, edge.headErpIds);
            for (const head of edge.headErpIds) {
                this.down.set(head, [...(this.down.get(head) ?? []), edge.erpId]);
            }
        }
    }

    // The person and everybody below, at any depth.
    subtree(erpId: string): Set<string> {
        return reach(erpId, this.down);
    }

    directs(erpId: string): string[] {
        return [...new Set(this.down.get(erpId) ?? [])].filter(id => id !== erpId);
    }

    // The highest people over `among`; a cycle without a top stands on each uncovered person.
    tops(among: Iterable<string>): string[] {
        const known = new Set<string>();
        for (const id of among) for (const above of reach(id, this.up)) known.add(above);
        const tops = [...known].filter(id => !(this.up.get(id) ?? []).some(h => known.has(h)));
        const covered = new Set(tops.flatMap(id => [...this.subtree(id)]));
        for (const id of known) {
            if (covered.has(id)) continue;
            tops.push(id);
            for (const below of this.subtree(id)) covered.add(below);
        }
        return tops;
    }

    // From `root` (or as high as it goes) down to the person.
    path(root: string | null, erpId: string): string[] {
        const queue: string[][] = [[erpId]];
        const seen = new Set([erpId]);
        let longest = queue[0];
        for (const path of queue) {
            longest = path;
            if (path[0] === root) return path;
            for (const head of this.up.get(path[0]) ?? []) {
                if (seen.has(head)) continue;
                seen.add(head);
                queue.push([head, ...path]);
            }
        }
        return longest;
    }
}
