import { subjectLabel } from '../utils/salesPlanSubjectLabel';
import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import { useDebouncedSearch } from './useDebouncedSearch';
import { changeLinesUnder, searchSubjects, type SubjectOption } from '../api/salesPlanChildren';
import { fetchSalesPlanLines, SALES_PLAN_LINES_PAGE, type SalesPlanLine } from '../api/salesPlans';

export interface ChildRow {
    // The line id of a stored child, a generated key for one added in the editor.
    key: string;
    stored: boolean;
    subjectId: string;
    name: string;
    amount: number;
}

export interface ChildrenEditor {
    rows: ComputedRef<ChildRow[]>;
    loading: Ref<boolean>;
    loadFailed: Ref<boolean>;
    hasMore: Ref<boolean>;
    saving: Ref<boolean>;
    saveFailed: Ref<boolean>;
    // The refused partner is not part of the frozen composition of the territory plan.
    outsideComposition: Ref<boolean>;
    // The refused partner already has a line of this KPI in the territory plan.
    repeatedPartner: Ref<boolean>;
    dirty: ComputedRef<boolean>;
    term: Ref<string>;
    matches: Ref<SubjectOption[]>;
    searching: Ref<boolean>;
    load: () => Promise<void>;
    loadMore: () => Promise<void>;
    add: (option: SubjectOption) => void;
    remove: (key: string) => void;
    setAmount: (key: string, minor: number) => void;
    save: () => Promise<boolean>;
}

const num = (value: unknown): number => Number(value);

// Edits the partners under a manager line. Only what changed is
// sent: added and re-priced rows as upserts, removed ones by id, so lines never shown stay untouched.
export function useChildrenEditor(
    versionId: string,
    metric: string,
    parent: SalesPlanLine,
    childKind: 'partner',
): ChildrenEditor {
    const stored = ref<SalesPlanLine[]>([]);
    const added = ref<ChildRow[]>([]);
    const edited = ref(new Map<string, number>());
    const removed = ref(new Set<string>());
    const loading = ref(false);
    const loadFailed = ref(false);
    const hasMore = ref(false);
    const saving = ref(false);
    const saveFailed = ref(false);
    const outsideComposition = ref(false);
    const repeatedPartner = ref(false);
    const {
        term,
        results: matches,
        loading: searching,
    } = useDebouncedSearch(
        (value: string) => searchSubjects(childKind, value),
        [] as SubjectOption[],
    );

    const rows = computed<ChildRow[]>(() => [
        ...stored.value
            .filter(line => !removed.value.has(line.id))
            .map(line => ({
                key: line.id,
                stored: true,
                subjectId: line.subjectId,
                name: subjectLabel(line),
                amount: edited.value.get(line.id) ?? num(line.amount),
            })),
        ...added.value,
    ]);
    const dirty = computed(
        () => added.value.length > 0 || edited.value.size > 0 || removed.value.size > 0,
    );

    async function loadPage(skip: number): Promise<void> {
        const page = await fetchSalesPlanLines(versionId, metric, parent.id, skip);
        stored.value = [...stored.value, ...page];
        hasMore.value = page.length === SALES_PLAN_LINES_PAGE;
    }

    async function load(): Promise<void> {
        loading.value = true;
        loadFailed.value = false;
        try {
            stored.value = [];
            await loadPage(0);
        } catch (e) {
            console.warn('[sales-plans] could not load the lines to edit:', e);
            loadFailed.value = true;
        } finally {
            loading.value = false;
        }
    }

    async function loadMore(): Promise<void> {
        loading.value = true;
        try {
            await loadPage(stored.value.length);
        } catch (e) {
            console.warn('[sales-plans] could not load more lines:', e);
            loadFailed.value = true;
        } finally {
            loading.value = false;
        }
    }

    function add(option: SubjectOption): void {
        const known = rows.value.some(row => row.subjectId === option.subjectId);
        if (!known) {
            added.value = [
                ...added.value,
                {
                    key: `new:${option.subjectId}`,
                    stored: false,
                    subjectId: option.subjectId,
                    name: option.name,
                    amount: 0,
                },
            ];
        }
        term.value = '';
    }

    function remove(key: string): void {
        if (key.startsWith('new:')) {
            added.value = added.value.filter(row => row.key !== key);
            return;
        }
        edited.value.delete(key);
        removed.value = new Set([...removed.value, key]);
    }

    function setAmount(key: string, minor: number): void {
        if (key.startsWith('new:')) {
            added.value = added.value.map(row =>
                row.key === key ? { ...row, amount: minor } : row,
            );
            return;
        }
        edited.value = new Map(edited.value).set(key, minor);
    }

    async function save(): Promise<boolean> {
        saving.value = true;
        saveFailed.value = false;
        outsideComposition.value = false;
        repeatedPartner.value = false;
        const upserts = [
            ...stored.value
                .filter(line => edited.value.has(line.id) && !removed.value.has(line.id))
                .map(line => ({
                    lineId: line.id,
                    kind: line.kind,
                    subjectId: line.subjectId,
                    metric: line.metric,
                    amount: edited.value.get(line.id) as number,
                })),
            ...added.value.map(row => ({
                key: row.key,
                parentLineId: parent.id,
                kind: childKind,
                subjectId: row.subjectId,
                metric,
                targetAmount: row.amount,
                amount: row.amount,
            })),
        ];
        try {
            await changeLinesUnder(versionId, parent.id, upserts, [...removed.value]);
            return true;
        } catch (e) {
            console.warn('[sales-plans] could not save the lines:', e);
            const code = e instanceof AdminApiError ? e.code : null;
            outsideComposition.value = code === 'PARTNER_OUTSIDE_COMPOSITION';
            repeatedPartner.value = code === 'PARTNER_REPEATED';
            saveFailed.value = !outsideComposition.value && !repeatedPartner.value;
            return false;
        } finally {
            saving.value = false;
        }
    }

    return {
        rows,
        loading,
        loadFailed,
        hasMore,
        saving,
        saveFailed,
        outsideComposition,
        repeatedPartner,
        dirty,
        term,
        matches,
        searching,
        load,
        loadMore,
        add,
        remove,
        setAmount,
        save,
    };
}
