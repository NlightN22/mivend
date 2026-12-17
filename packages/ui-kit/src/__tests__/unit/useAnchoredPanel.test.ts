// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { useAnchoredPanel } from '../../composables/useAnchoredPanel';

describe('useAnchoredPanel', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
            setTimeout(() => cb(0), 16),
        );
        vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('re-places the panel when the anchor moves without a scroll or resize, and stops when closed', async () => {
        const rect = { left: 20, top: 100, bottom: 140 };
        const anchor = { getBoundingClientRect: () => rect } as unknown as HTMLElement;
        const open = ref(false);
        let panel!: ReturnType<typeof useAnchoredPanel>;
        mount(
            defineComponent({
                setup() {
                    panel = useAnchoredPanel({
                        open,
                        anchor: () => anchor,
                        width: 300,
                        sheet: ref(false),
                    });
                    return () => h('div');
                },
            }),
        );
        open.value = true;
        await nextTick();
        await nextTick();
        expect(panel.style.value.top).toBe('146px');

        rect.top = 400;
        rect.bottom = 440;
        await vi.advanceTimersByTimeAsync(40);
        expect(panel.style.value.top).toBe('446px');

        open.value = false;
        await nextTick();
        rect.top = 10;
        rect.bottom = 50;
        await vi.advanceTimersByTimeAsync(100);
        expect(panel.style.value.top).toBe('446px');
    });
});
