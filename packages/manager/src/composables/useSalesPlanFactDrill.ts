import { reactive, watch } from 'vue';
import { SALES_PLAN_LINES_PAGE, fetchSalesPlanLines, type SalesPlanLine } from '../api/salesPlans';
import { fetchLineFacts, type LineFact } from '../api/salesPlanFrozen';

export interface DrillLine {
    line: SalesPlanLine;
    fact: LineFact | null;
}

export interface DrillNode {
    open: boolean;
    loading: boolean;
    failed: boolean;
    hasMore: boolean;
    children: DrillLine[];
}

export type FactDrillRow =
    | { type: 'line'; depth: number; child: DrillLine }
    // The state of one parent's children: loading, failed or a further page.
    | { type: 'state'; depth: number; parentId: string; node: DrillNode };

export function drillRows(
    nodes: ReadonlyMap<string, DrillNode>,
    parentId: string,
    depth = 1,
): FactDrillRow[] {
    const node = nodes.get(parentId);
    if (!node?.open) return [];
    const rows = node.children.flatMap((child): FactDrillRow[] => [
        { type: 'line', depth, child },
        ...drillRows(nodes, child.line.id, depth + 1),
    ]);
    if (node.loading || node.failed || node.hasMore || node.children.length === 0)
        rows.push({ type: 'state', depth, parentId, node });
    return rows;
}

export interface SalesPlanFactDrill {
    nodes: Map<string, DrillNode>;
    toggle: (parentId: string) => Promise<void>;
    load: (parentId: string) => Promise<void>;
}

// The lines below a line of the fact table with their fact, a page at a time; a new version or metric forgets them.
export function useSalesPlanFactDrill(
    versionId: () => string,
    metric: () => string,
): SalesPlanFactDrill {
    const nodes = reactive(new Map<string, DrillNode>());
    watch([versionId, metric], () => nodes.clear());

    async function load(parentId: string): Promise<void> {
        const node = nodes.get(parentId);
        if (!node || node.loading) return;
        const version = versionId();
        node.loading = true;
        node.failed = false;
        try {
            const lines = await fetchSalesPlanLines(
                version,
                metric(),
                parentId,
                node.children.length,
            );
            const facts = lines.length
                ? await fetchLineFacts(
                      version,
                      lines.map(l => l.id),
                  )
                : [];
            // An answer for a forgotten node (the version or metric changed) is dropped.
            if (nodes.get(parentId) !== node) return;
            const byLine = new Map(facts.map(f => [f.lineId, f]));
            node.children.push(...lines.map(line => ({ line, fact: byLine.get(line.id) ?? null })));
            node.hasMore = lines.length === SALES_PLAN_LINES_PAGE;
        } catch (e) {
            console.warn('[sales-plans] could not load the fact of the lines below:', e);
            node.failed = true;
        } finally {
            node.loading = false;
        }
    }

    async function toggle(parentId: string): Promise<void> {
        const known = nodes.get(parentId);
        if (known) {
            known.open = !known.open;
            return;
        }
        nodes.set(parentId, {
            open: true,
            loading: false,
            failed: false,
            hasMore: false,
            children: [],
        });
        await load(parentId);
    }

    return { nodes, toggle, load };
}
