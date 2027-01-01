import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { categoryAt, lastIndexOf, type ChartBox } from './chartGeometry';

// The active category: under the pointer, moved by the keyboard, or the last drawn point.
export function useChartCursor(
    count: () => number,
    firstValues: () => Array<number | null>,
    box: () => ChartBox,
): {
    activeIndex: ComputedRef<number | null>;
    showTooltip: ComputedRef<boolean>;
    pointer: Ref<number | null>;
    focused: Ref<number | null>;
    hover: (event: PointerEvent) => void;
    onKey: (event: KeyboardEvent) => void;
} {
    const pointer = ref<number | null>(null);
    const focused = ref<number | null>(null);
    const activeIndex = computed(
        () => pointer.value ?? focused.value ?? lastIndexOf(firstValues()),
    );
    const showTooltip = computed(() => pointer.value !== null || focused.value !== null);
    function hover(event: PointerEvent): void {
        const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
        const b = box();
        pointer.value = categoryAt(
            (event.clientX - rect.left) * (b.width / (rect.width || b.width)),
            count(),
            b,
        );
    }
    function onKey(event: KeyboardEvent): void {
        const last = count() - 1;
        const now = focused.value ?? lastIndexOf(firstValues()) ?? 0;
        const next: Record<string, number> = {
            ArrowLeft: Math.max(0, now - 1),
            ArrowRight: Math.min(last, now + 1),
            Home: 0,
            End: last,
        };
        if (event.key === 'Escape') focused.value = null;
        else if (event.key in next) focused.value = next[event.key];
        else return;
        event.preventDefault();
    }
    return { activeIndex, showTooltip, pointer, focused, hover, onKey };
}
