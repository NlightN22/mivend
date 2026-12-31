import { computed, ref } from 'vue';
import { fetchCycleWindowProgress, type CycleWindowProgress } from '../api/cycleWindows';
import { windowProgress } from '../utils/cycleWindowSpread';

export function useCycleWindowProgress(windowId: string) {
    const data = ref<CycleWindowProgress | null>(null);
    const failed = ref(false);
    const rows = computed(() =>
        windowProgress(
            (data.value?.months ?? []).map(m => ({
                month: String(m.month).slice(0, 10),
                plan: Number(m.plan),
                fact: m.fact === null || m.fact === undefined ? null : Number(m.fact),
            })),
        ),
    );
    async function load(): Promise<void> {
        failed.value = false;
        try {
            data.value = await fetchCycleWindowProgress(windowId);
        } catch (e) {
            console.warn('[cycle-window] progress failed:', e);
            failed.value = true;
        }
    }
    return { data, rows, failed, load };
}
