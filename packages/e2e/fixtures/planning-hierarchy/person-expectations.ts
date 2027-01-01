import type { KpiCase, KpiDef } from './kpi-cases';
import type { Hierarchy } from './seed';
import { flatten } from './tree';
import { readTree } from './territory-read';

// The manager reads the own manager line and the partners below it through the same API as the portal, with the director's figures.
export async function personProblems(
    kpi: KpiDef,
    row: KpiCase,
    seed: Hierarchy,
    versions: ReadonlyMap<number, string>,
): Promise<string[]> {
    const found: string[] = [];
    for (const [i, territory] of seed.territories.entries()) {
        if (!territory.withManager) continue;
        const versionId = versions.get(i) as string;
        const own = flatten(await readTree('manager', versionId, kpi.code)).find(
            n => n.kind === 'manager',
        );
        const seen = flatten(await readTree('director', versionId, kpi.code)).find(
            n => n.kind === 'manager',
        );
        const name = `${kpi.code}: ${territory.name} manager`;
        if (!own || !seen) {
            found.push(`${name} line is not readable by both`);
            continue;
        }
        if (own.amount !== row.heads[i])
            found.push(`${name} reads ${own.amount}, want ${row.heads[i]}`);
        if (own.fact !== seen.fact || own.reason !== seen.reason)
            found.push(`${name} fact differs between the manager and the director`);
        const partners = own.children.reduce((a, c) => a + c.amount, 0);
        if (row.additive && own.children.length > 0 && partners !== own.amount)
            found.push(`${name} partners hold ${partners} of ${own.amount}`);
    }
    return found;
}
