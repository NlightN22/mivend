import { computed, reactive, ref, type ComputedRef, type Ref } from 'vue';
import { SALES_PLAN_LINES_PAGE, fetchSalesPlanLines, type SalesPlanLine } from '../api/salesPlans';

const AUTO_OPEN_ROOTS = 3;

interface TreeNode {
    line: SalesPlanLine;
    depth: number;
    expanded: boolean;
    loading: boolean;
    hasMore: boolean;
    childIds: string[];
    childrenLoaded: boolean;
    // The last "load more" under this parent failed; the row offers a retry.
    moreFailed: boolean;
}

export interface TreeRow {
    node: TreeNode;
    // A "load more" row under a parent that has further pages.
    more: boolean;
}

export interface SalesPlanTree {
    rows: ComputedRef<TreeRow[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
    toggle: (lineId: string) => Promise<void>;
    loadMore: (lineId: string | null) => Promise<void>;
}

const newNode = (line: SalesPlanLine, depth: number): TreeNode => ({
    line,
    depth,
    expanded: false,
    loading: false,
    hasMore: false,
    childIds: [],
    childrenLoaded: false,
    moreFailed: false,
});

// Children load a page at a time on expand; a reload refetches only what the user has open.
// A generation counter drops answers that belong to an earlier version or metric.
export function useSalesPlanTree(
    versionId: () => string | null,
    metric: () => string | null,
): SalesPlanTree {
    const nodes = reactive(new Map<string, TreeNode>());
    const rootIds = ref<string[]>([]);
    const rootHasMore = ref(false);
    // Stands for the top of the tree on its own "load more" row; depth -1 so its children indent as level 0.
    const rootNode = reactive(newNode(rootPlaceholder, -1));
    const loading = ref(false);
    const failed = ref(false);
    let generation = 0;
    // The first load of a version and metric opens the top lines one level, so a person lands on their own part.
    let seeded = '';

    async function fetchPage(
        parentId: string | null,
        skip: number,
    ): Promise<SalesPlanLine[] | null> {
        const version = versionId();
        const code = metric();
        if (!version || !code) return null;
        return fetchSalesPlanLines(version, code, parentId, skip);
    }

    function attach(
        parentId: string | null,
        lines: SalesPlanLine[],
        depth: number,
        hasMore: boolean,
    ): void {
        const ids = lines.map(l => l.id);
        for (const line of lines) {
            const existing = nodes.get(line.id);
            if (existing) existing.line = line;
            else nodes.set(line.id, newNode(line, depth));
        }
        if (parentId === null) {
            rootIds.value = [...rootIds.value, ...ids.filter(id => !rootIds.value.includes(id))];
            rootHasMore.value = hasMore;
            return;
        }
        const parent = nodes.get(parentId);
        if (!parent) return;
        parent.childIds = [...parent.childIds, ...ids.filter(id => !parent.childIds.includes(id))];
        parent.hasMore = hasMore;
        parent.childrenLoaded = true;
    }

    async function loadChildren(
        parentId: string | null,
        skip: number,
        depth: number,
    ): Promise<void> {
        const mine = generation;
        const lines = await fetchPage(parentId, skip);
        if (lines === null || mine !== generation) return;
        attach(parentId, lines, depth, lines.length === SALES_PLAN_LINES_PAGE);
    }

    async function reload(): Promise<void> {
        generation += 1;
        const mine = generation;
        const open = [...nodes.values()].filter(n => n.expanded).map(n => n.line.id);
        loading.value = true;
        failed.value = false;
        try {
            const lines = await fetchPage(null, 0);
            if (mine !== generation) return;
            nodes.clear();
            rootIds.value = [];
            attach(null, lines ?? [], 0, (lines?.length ?? 0) === SALES_PLAN_LINES_PAGE);
            const seedKey = `${versionId()}:${metric()}`;
            const fresh = seeded !== seedKey;
            seeded = seedKey;
            const wanted = fresh
                ? rootIds.value
                      .filter(id => nodes.get(id)?.line.kind !== 'customer')
                      .slice(0, AUTO_OPEN_ROOTS)
                : open;
            for (const id of wanted) await reopen(id, mine);
        } catch (e) {
            console.warn('[sales-plans] could not load the lines:', e);
            if (mine === generation) failed.value = true;
        } finally {
            if (mine === generation) loading.value = false;
        }
    }

    async function reopen(id: string, mine: number): Promise<void> {
        const node = nodes.get(id);
        if (!node || mine !== generation) return;
        const lines = await fetchPage(id, 0);
        if (lines === null || mine !== generation) return;
        node.expanded = true;
        attach(id, lines, node.depth + 1, lines.length === SALES_PLAN_LINES_PAGE);
    }

    async function toggle(lineId: string): Promise<void> {
        const node = nodes.get(lineId);
        if (!node) return;
        if (node.expanded) {
            node.expanded = false;
            return;
        }
        node.expanded = true;
        if (node.childrenLoaded) return;
        node.loading = true;
        try {
            await loadChildren(lineId, 0, node.depth + 1);
        } catch (e) {
            console.warn('[sales-plans] could not load the child lines:', e);
            node.expanded = false;
        } finally {
            node.loading = false;
        }
    }

    async function loadMore(lineId: string | null): Promise<void> {
        const node = lineId === null ? rootNode : nodes.get(lineId);
        if (!node) return;
        const loaded = lineId === null ? rootIds.value.length : node.childIds.length;
        node.loading = true;
        node.moreFailed = false;
        try {
            await loadChildren(lineId, loaded, lineId === null ? 0 : node.depth + 1);
        } catch (e) {
            console.warn('[sales-plans] could not load more lines:', e);
            node.moreFailed = true;
        } finally {
            node.loading = false;
        }
    }

    const rows = computed<TreeRow[]>(() => {
        const out: TreeRow[] = [];
        const walk = (ids: string[], parent: TreeNode | null): void => {
            for (const id of ids) {
                const node = nodes.get(id);
                if (!node) continue;
                out.push({ node, more: false });
                if (node.expanded) walk(node.childIds, node);
            }
            if (parent?.hasMore) out.push({ node: parent, more: true });
        };
        walk(rootIds.value, null);
        if (rootHasMore.value) out.push({ node: rootNode, more: true });
        return out;
    });

    return { rows, loading, failed, reload, toggle, loadMore };
}

const rootPlaceholder = { id: '' } as SalesPlanLine;
