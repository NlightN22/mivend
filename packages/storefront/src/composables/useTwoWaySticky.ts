import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

export interface StickyBounds {
    headerHeight: number;
    viewportHeight: number;
    panelHeight: number;
    gap: number;
}

// The sticky `top` after a scroll step: between "bottom stuck to the viewport" and "top stuck below the header".
export function nextStickyTop(top: number, scrollDelta: number, bounds: StickyBounds): number {
    const max = bounds.headerHeight + bounds.gap;
    const min = Math.min(max, bounds.viewportHeight - bounds.panelHeight - bounds.gap);
    return Math.min(max, Math.max(min, top - scrollDelta));
}

export function useTwoWaySticky(panel: Ref<HTMLElement | null>, gap = 16): Ref<number> {
    const top = ref(gap);
    let lastY = 0;
    let observer: ResizeObserver | null = null;

    const update = (): void => {
        const element = panel.value;
        const y = window.scrollY;
        const delta = y - lastY;
        lastY = y;
        if (!element) return;
        top.value = nextStickyTop(top.value, delta, {
            headerHeight:
                document.querySelector<HTMLElement>('.app-header-wrap')?.offsetHeight ?? 0,
            viewportHeight: window.innerHeight,
            panelHeight: element.offsetHeight,
            gap,
        });
    };

    onMounted(() => {
        lastY = window.scrollY;
        top.value = Number.MAX_SAFE_INTEGER;
        update();
        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        observer = new ResizeObserver(update);
        if (panel.value) observer.observe(panel.value);
    });
    onBeforeUnmount(() => {
        window.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
        observer?.disconnect();
    });

    return top;
}
