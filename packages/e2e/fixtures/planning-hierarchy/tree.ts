export interface RawLine {
    id: string;
    parentLineId: string | null;
    kind: string;
    subjectId: string;
    metric: string;
    amount: number;
    allocated: number;
    reserve: number;
}

export interface RawFact {
    lineId: string;
    fact: number | null;
    unavailableReason: string | null;
}

export interface Node extends RawLine {
    fact: number | null;
    reason: string | null;
    children: Node[];
}

export function assemble(lines: readonly RawLine[], facts: readonly RawFact[]): Node[] {
    const byId = new Map<string, Node>();
    for (const line of lines) {
        const fact = facts.find(f => f.lineId === line.id);
        byId.set(line.id, {
            ...line,
            fact: fact?.fact ?? null,
            reason: fact?.unavailableReason ?? null,
            children: [],
        });
    }
    const roots: Node[] = [];
    for (const node of byId.values()) {
        const parent = node.parentLineId ? byId.get(node.parentLineId) : undefined;
        if (parent) parent.children.push(node);
        else roots.push(node);
    }
    return roots;
}

export function flatten(roots: readonly Node[]): Node[] {
    return roots.flatMap(root => [root, ...flatten(root.children)]);
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

// Additive KPI: what a line holds is what its children hold plus the stored reserve, at every level.
export function sumViolations(node: Node): string[] {
    if (node.children.length === 0) return [];
    const below = sum(node.children.map(c => c.amount));
    const found: string[] = [];
    if (node.amount !== below + node.reserve)
        found.push(
            `${node.kind} ${node.subjectId}: ${node.amount} is not ${below} of its children`,
        );
    if (node.allocated !== below)
        found.push(`${node.kind} ${node.subjectId}: allocated ${node.allocated} is not ${below}`);
    return [...found, ...node.children.flatMap(sumViolations)];
}

// A fact is a figure or a reason, never a blank; an additive parent is the sum of children that all have a figure;
// a count is one figure shared by the composed chain, never a sum.
export function factViolations(node: Node, additive: boolean): string[] {
    const found: string[] = [];
    const name = `${node.kind} ${node.subjectId}`;
    if (node.fact === null && !node.reason) found.push(`${name}: no fact and no reason`);
    const figures = node.children.map(c => c.fact);
    if (node.fact !== null && node.children.length > 0 && figures.every(f => f !== null)) {
        if (additive && node.fact !== sum(figures as number[]))
            found.push(`${name}: fact ${node.fact} is not the sum ${sum(figures as number[])}`);
        if (!additive && node.children.length === 1 && figures[0] !== node.fact)
            found.push(`${name}: count ${node.fact} differs from the chain figure ${figures[0]}`);
    }
    return [...found, ...node.children.flatMap(c => factViolations(c, additive))];
}

// The company figure of a KPI summed over territories: a figure only when every territory has one, else a reason.
export function companyFactViolations(
    company: RawFact,
    territoryTops: readonly (number | null)[],
): string[] {
    if (territoryTops.every(t => t !== null)) {
        const expected = sum(territoryTops as number[]);
        return company.fact === expected
            ? []
            : [`company fact ${company.fact} is not the territory sum ${expected}`];
    }
    return company.fact === null && company.unavailableReason
        ? []
        : [
              `company fact ${company.fact} with a territory without a figure: want null and a reason`,
          ];
}
