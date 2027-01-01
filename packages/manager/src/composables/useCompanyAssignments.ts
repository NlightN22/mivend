import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { fetchCompanyAssignments, saveCompanyAssignments } from '../api/salesPlanAssignments';
import { fetchSalesPlanLines, SALES_PLAN_LINES_PAGE } from '../api/salesPlans';
import { fetchTerritories, type TerritoryListItem } from '../api/territoriesList';
import { useLineAmounts } from './useLineAmounts';
import {
    rootsTotal,
    amountsByCell,
    assignmentKey,
    buildAssignmentItems,
    sumAssigned,
} from '../utils/companyAssignments';

export const TERRITORY_ROWS = 200;

export interface AssignmentMetric {
    code: string;
    unit: string;
    count?: { countingUnit: string } | null;
}

export interface CompanyAssignments {
    territories: Ref<TerritoryListItem[]>;
    truncated: Ref<boolean>;
    typed: Ref<Record<string, string>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    saving: Ref<boolean>;
    saveFailed: Ref<boolean>;
    badAmount: Ref<boolean>;
    assigned: (metric: string) => number;
    // Null while the company amount is unknown (more roots than one page).
    notAssigned: (metric: string) => number | null;
    show: (metric: string, value: number) => string;
    save: () => Promise<void>;
}

export function useCompanyAssignments(
    versionId: () => string,
    month: () => string,
    metrics: ComputedRef<AssignmentMetric[]>,
): CompanyAssignments {
    const money = useLineAmounts(() => false);
    const weight = useLineAmounts(
        () => false,
        () => true,
    );
    const counts = useLineAmounts(() => true);
    const unitOf = (metric: string): typeof money => {
        const unit = metrics.value.find(m => m.code === metric)?.unit;
        return unit === 'weight_kg' ? weight : unit === 'count' ? counts : money;
    };
    const territories = ref<TerritoryListItem[]>([]);
    const truncated = ref(false);
    const cells = ref<Record<string, number>>({});
    const typed = ref<Record<string, string>>({});
    const companyAmounts = ref<Record<string, number | null>>({});
    const loading = ref(true);
    const failed = ref(false);
    const saving = ref(false);
    const saveFailed = ref(false);
    const badAmount = ref(false);
    const ids = computed(() => territories.value.map(row => row.id));

    function fill(): void {
        const next: Record<string, string> = {};
        for (const [key, value] of Object.entries(cells.value)) {
            const metric = key.slice(key.indexOf('|') + 1);
            next[key] = unitOf(metric).toInput(value);
        }
        typed.value = next;
    }

    async function companyAmount(metric: string): Promise<number | null> {
        return rootsTotal(
            await fetchSalesPlanLines(versionId(), metric, null, 0),
            SALES_PLAN_LINES_PAGE,
        );
    }

    async function load(): Promise<void> {
        if (metrics.value.length === 0) return;
        loading.value = true;
        failed.value = false;
        try {
            const [page, rows, amounts] = await Promise.all([
                fetchTerritories({
                    take: TERRITORY_ROWS,
                    sort: { name: 'ASC' },
                    filter: { status: { eq: 'active' } },
                }),
                fetchCompanyAssignments(month(), versionId()),
                Promise.all(
                    metrics.value.map(
                        async m =>
                            [
                                m.code,
                                m.unit === 'count' ? null : await companyAmount(m.code),
                            ] as const,
                    ),
                ),
            ]);
            territories.value = page.items;
            truncated.value = page.totalItems > page.items.length;
            cells.value = amountsByCell(rows);
            companyAmounts.value = Object.fromEntries(amounts);
            fill();
        } catch (e) {
            console.warn('[sales-plans] could not load the assignments:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    async function save(): Promise<void> {
        badAmount.value = false;
        saveFailed.value = false;
        const items = buildAssignmentItems(
            ids.value,
            metrics.value.map(m => m.code),
            typed.value,
            (metric, text) => unitOf(metric).parse(text),
        );
        if (items === null) {
            badAmount.value = true;
            return;
        }
        saving.value = true;
        try {
            cells.value = amountsByCell(await saveCompanyAssignments(versionId(), items));
            fill();
        } catch (e) {
            console.warn('[sales-plans] could not save the assignments:', e);
            saveFailed.value = true;
        } finally {
            saving.value = false;
        }
    }

    // The sum follows what is typed, so the not assigned figure moves before the save.
    function typedCells(): Record<string, number> {
        const out: Record<string, number> = {};
        for (const [key, text] of Object.entries(typed.value)) {
            const metric = key.slice(key.indexOf('|') + 1);
            const value = text.trim() === '' ? null : unitOf(metric).parse(text);
            if (value !== null) out[key] = value;
        }
        return out;
    }
    const assigned = (metric: string): number => sumAssigned(typedCells(), ids.value, metric);
    const notAssigned = (metric: string): number | null => {
        const total = companyAmounts.value[metric];
        return total === null || total === undefined ? null : total - assigned(metric);
    };

    // The KPIs of the version arrive after the card; the table is read once they are known.
    watch(() => metrics.value.map(m => m.code).join(','), load, { immediate: true });
    return {
        territories,
        truncated,
        typed,
        loading,
        failed,
        saving,
        saveFailed,
        badAmount,
        assigned,
        notAssigned,
        show: (metric, value) => unitOf(metric).show(value),
        save,
    };
}

export { assignmentKey };
