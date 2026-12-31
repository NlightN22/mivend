import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import { removeCycleWindow, saveCycleWindow, type CycleWindow } from '../api/cycleWindows';
import { monthsBetween, spreadPreview, type CycleMethod } from '../utils/cycleWindowSpread';
import { parseMajorToMinor, minorToInputText } from '../utils/salesPlanAmounts';

export interface CycleWindowScope {
    territoryId: string;
    partnerId: string;
    metric: string;
    planMonth: string;
    existing: CycleWindow | null;
}

export interface CycleWindowDialog {
    start: Ref<string>;
    count: Ref<string>;
    target: Ref<string>;
    method: Ref<CycleMethod>;
    expectedMonth: Ref<string>;
    months: ComputedRef<string[]>;
    preview: ComputedRef<Map<string, number> | null>;
    targetMinor: ComputedRef<number | null>;
    errorCode: Ref<string>;
    busy: Ref<boolean>;
    save: () => Promise<boolean>;
    remove: () => Promise<boolean>;
}

const monthCount = (a: string, b: string): number =>
    (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 +
    Number(b.slice(5, 7)) -
    Number(a.slice(5, 7)) +
    1;

export function useCycleWindowDialog(scope: CycleWindowScope): CycleWindowDialog {
    const w = scope.existing;
    const start = ref(w ? w.startMonth.slice(0, 10) : scope.planMonth);
    const count = ref(String(w ? monthCount(w.startMonth, w.endMonth) : 3));
    const target = ref(w ? minorToInputText(Number(w.target)) : '');
    const method = ref<CycleMethod>(w?.method ?? 'even');
    const expectedMonth = ref(w?.expectedMonth?.slice(0, 10) ?? '');
    const errorCode = ref('');
    const busy = ref(false);

    const months = computed(() => {
        const first = monthsBetween(start.value, start.value);
        if (!first) return [];
        const [year, mon] = start.value.split('-').map(Number);
        const end = new Date(Date.UTC(year, mon - 1 + Number(count.value) - 1, 1))
            .toISOString()
            .slice(0, 10);
        return monthsBetween(start.value, end) ?? [];
    });
    const targetMinor = computed(() => parseMajorToMinor(target.value.trim()));
    const preview = computed(() =>
        targetMinor.value === null
            ? null
            : spreadPreview(
                  months.value,
                  targetMinor.value,
                  method.value,
                  expectedMonth.value || null,
              ),
    );

    async function guarded(run: () => Promise<unknown>): Promise<boolean> {
        busy.value = true;
        errorCode.value = '';
        try {
            await run();
            return true;
        } catch (e) {
            errorCode.value = e instanceof AdminApiError && e.code ? e.code : 'UNKNOWN';
            return false;
        } finally {
            busy.value = false;
        }
    }

    const save = (): Promise<boolean> =>
        guarded(() => {
            const list = months.value;
            return saveCycleWindow({
                id: w?.id,
                territoryId: scope.territoryId,
                partnerId: scope.partnerId,
                metric: scope.metric,
                startMonth: list[0],
                endMonth: list[list.length - 1],
                target: targetMinor.value ?? 0,
                method: method.value,
                expectedMonth: method.value === 'expected' ? expectedMonth.value : null,
            });
        });
    const remove = (): Promise<boolean> => guarded(() => removeCycleWindow(w!.id));

    return {
        start,
        count,
        target,
        method,
        expectedMonth,
        months,
        preview,
        targetMinor,
        errorCode,
        busy,
        save,
        remove,
    };
}
