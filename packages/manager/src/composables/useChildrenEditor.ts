import { ref, type Ref } from 'vue';
import { useDebouncedSearch } from './useDebouncedSearch';
import {
    fetchSalesPlanSubtree,
    replaceLinesUnder,
    searchSubjects,
    type SubjectOption,
} from '../api/salesPlanSubtree';
import type { SalesPlanLine } from '../api/salesPlans';
import { childRows, replacementLines, type ChildRow } from '../utils/salesPlanSubtree';

export interface ChildrenEditor {
    rows: Ref<ChildRow[]>;
    loading: Ref<boolean>;
    loadFailed: Ref<boolean>;
    saving: Ref<boolean>;
    saveFailed: Ref<boolean>;
    term: Ref<string>;
    matches: Ref<SubjectOption[]>;
    load: () => Promise<void>;
    add: (option: SubjectOption) => void;
    remove: (key: string) => void;
    setAmount: (key: string, minor: number) => void;
    save: () => Promise<boolean>;
}

// Edits the customers under a manager line or the brands under a customer line in one step; the
// subtree below the children is read first and sent back unchanged, so nothing under a kept child is lost.
export function useChildrenEditor(
    versionId: string,
    metric: string,
    parent: SalesPlanLine,
    childKind: 'customer' | 'brand',
): ChildrenEditor {
    const rows = ref<ChildRow[]>([]);
    const loading = ref(false);
    const loadFailed = ref(false);
    const saving = ref(false);
    const saveFailed = ref(false);
    let subtree: SalesPlanLine[] = [];
    const { term, results: matches } = useDebouncedSearch(
        (value: string) => searchSubjects(childKind, value),
        [] as SubjectOption[],
    );

    async function load(): Promise<void> {
        loading.value = true;
        loadFailed.value = false;
        try {
            subtree = await fetchSalesPlanSubtree(versionId, metric, parent.id);
            rows.value = childRows(subtree, parent.id);
        } catch (e) {
            console.warn('[sales-plans] could not load the lines to edit:', e);
            loadFailed.value = true;
        } finally {
            loading.value = false;
        }
    }

    function add(option: SubjectOption): void {
        if (rows.value.some(row => row.subjectId === option.subjectId)) return;
        rows.value = [
            ...rows.value,
            {
                key: `new:${option.subjectId}`,
                stored: false,
                subjectId: option.subjectId,
                name: option.name,
                amount: 0,
            },
        ];
        term.value = '';
    }

    function remove(key: string): void {
        rows.value = rows.value.filter(row => row.key !== key);
    }

    function setAmount(key: string, minor: number): void {
        rows.value = rows.value.map(row => (row.key === key ? { ...row, amount: minor } : row));
    }

    async function save(): Promise<boolean> {
        saving.value = true;
        saveFailed.value = false;
        try {
            await replaceLinesUnder(
                versionId,
                parent.id,
                replacementLines(subtree, parent.id, rows.value, childKind, metric),
            );
            return true;
        } catch (e) {
            console.warn('[sales-plans] could not save the lines:', e);
            saveFailed.value = true;
            return false;
        } finally {
            saving.value = false;
        }
    }

    return {
        rows,
        loading,
        loadFailed,
        saving,
        saveFailed,
        term,
        matches,
        load,
        add,
        remove,
        setAmount,
        save,
    };
}
