import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

export function useElementWidth(
    element: Ref<HTMLElement | null>,
    initial = 600,
): { width: Ref<number> } {
    const width = ref(initial);
    let observer: ResizeObserver | undefined;
    onMounted(() => {
        if (!element.value || typeof ResizeObserver === 'undefined') return;
        observer = new ResizeObserver(([entry]) => {
            if (entry && entry.contentRect.width > 0)
                width.value = Math.round(entry.contentRect.width);
        });
        observer.observe(element.value);
    });
    onBeforeUnmount(() => observer?.disconnect());
    return { width };
}
