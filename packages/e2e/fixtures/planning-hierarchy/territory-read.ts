import { readFacts, readLines, type Who } from './api';
import { assemble, flatten, type Node } from './tree';

// The tree of one KPI in one plan version, with plan and fact of every line, read as the given person reads it.
export async function readTree(who: Who, versionId: string, metric: string): Promise<Node[]> {
    const lines = await readLines(who, versionId, metric);
    const facts = await readFacts(who, versionId, lines);
    return assemble(lines, facts);
}

export interface Shape {
    department: Node;
    head: Node;
    manager: Node | null;
    partners: Node[];
}

// The chain of a territory plan: department, head, the manager line, and the partner lines below it.
export function shapeOf(roots: readonly Node[]): Shape | { problem: string } {
    const all = flatten(roots);
    const department = all.find(n => n.kind === 'department' && n.parentLineId === null);
    const head = all.find(n => n.kind === 'head');
    if (!department || !head) return { problem: 'no department or head line' };
    return {
        department,
        head,
        manager: all.find(n => n.kind === 'manager') ?? null,
        partners: all.filter(n => n.kind === 'partner'),
    };
}
