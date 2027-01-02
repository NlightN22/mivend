import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import {
    allocateLine,
    previewAllocation,
    type AllocationMethod,
    type AllocationPreview,
} from '../api/salesPlanAllocation';
import { fetchSalesPlanLines, type SalesPlanLine } from '../api/salesPlans';
import { parseMajorToMinor } from '../utils/salesPlanAmounts';
import { parseKilograms } from '../utils/salesPlanWeight';

export interface AllocationDialog {
    children: Ref<SalesPlanLine[]>;
    method: Ref<AllocationMethod>;
    reserve: Ref<string>;
    basis: Ref<string>;
    from: Ref<string>;
    to: Ref<string>;
    typed: Ref<Record<string, string>>;
    preview: Ref<AllocationPreview | null>;
    loading: Ref<boolean>;
    busy: Ref<boolean>;
    // The code of the last refusal ('' when none) and, for an unavailable history, its reason.
    errorCode: Ref<string>;
    errorReason: Ref<string | null>;
    needsFigures: ComputedRef<boolean>;
    needsPeriod: ComputedRef<boolean>;
    load: () => Promise<void>;
    run: () => Promise<void>;
    apply: () => Promise<boolean>;
    invalidate: () => void;
}

// One dry run, then one write of exactly what the dry run showed; any change of input drops the preview.
export function useAllocationDialog(
    versionId: string,
    parent: SalesPlanLine,
    weight = false,
): AllocationDialog {
    const parseAmount = weight ? parseKilograms : parseMajorToMinor;
    const children = ref<SalesPlanLine[]>([]);
    const method = ref<AllocationMethod>('weights');
    const reserve = ref('');
    const basis = ref('');
    const from = ref('');
    const to = ref('');
    const typed = ref<Record<string, string>>({});
    const preview = ref<AllocationPreview | null>(null);
    const loading = ref(false);
    const busy = ref(false);
    const errorCode = ref('');
    const errorReason = ref<string | null>(null);

    const needsFigures = computed(() => method.value === 'weights' || method.value === 'manual');
    const needsPeriod = computed(() => method.value === 'history');

    function input(): Parameters<typeof previewAllocation>[0] | null {
        const reserveText = reserve.value.trim();
        const reserveAmount = reserveText === '' ? 0 : parseAmount(reserveText);
        if (reserveAmount === null) return null;
        const figures = needsFigures.value
            ? children.value.map(child => {
                  const text = (typed.value[child.id] ?? '').trim();
                  const value =
                      text === ''
                          ? 0
                          : method.value === 'manual'
                            ? parseAmount(text)
                            : /^\d+$/.test(text)
                              ? Number(text)
                              : null;
                  return { lineId: child.id, value };
              })
            : [];
        if (figures.some(f => f.value === null)) return null;
        return {
            versionId,
            parentLineId: parent.id,
            method: method.value,
            reserveAmount,
            figures: figures as Array<{ lineId: string; value: number }>,
            historyBasis: basis.value ? (basis.value as 'orders' | 'sales') : null,
            historyFrom: needsPeriod.value ? from.value : null,
            historyTo: needsPeriod.value ? to.value : null,
        };
    }

    function fail(e: unknown): void {
        errorCode.value = e instanceof AdminApiError ? (e.code ?? 'UNKNOWN') : 'UNKNOWN';
        const reason = e instanceof AdminApiError ? e.extensions?.reason : null;
        errorReason.value = typeof reason === 'string' ? reason : null;
    }

    async function load(): Promise<void> {
        loading.value = true;
        try {
            children.value = await fetchSalesPlanLines(versionId, parent.metric, parent.id, 0);
        } catch (e) {
            console.warn('[sales-plans] could not load the children:', e);
            fail(e);
        } finally {
            loading.value = false;
        }
    }

    async function run(): Promise<void> {
        errorCode.value = '';
        const body = input();
        if (!body) {
            errorCode.value = 'INVALID_INPUT';
            return;
        }
        busy.value = true;
        try {
            preview.value = await previewAllocation(body);
        } catch (e) {
            preview.value = null;
            fail(e);
        } finally {
            busy.value = false;
        }
    }

    async function apply(): Promise<boolean> {
        const body = input();
        if (!body || !preview.value) return false;
        busy.value = true;
        errorCode.value = '';
        try {
            await allocateLine(body);
            return true;
        } catch (e) {
            fail(e);
            return false;
        } finally {
            busy.value = false;
        }
    }

    return {
        children,
        method,
        reserve,
        basis,
        from,
        to,
        typed,
        preview,
        loading,
        busy,
        errorCode,
        errorReason,
        needsFigures,
        needsPeriod,
        load,
        run,
        apply,
        invalidate: () => {
            preview.value = null;
        },
    };
}
