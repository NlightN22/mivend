import { describe, expect, it } from 'vitest';
import { nextStickyTop } from '../../composables/useTwoWaySticky';

const tall = { headerHeight: 100, viewportHeight: 800, panelHeight: 1500, gap: 16 };

describe('nextStickyTop', () => {
    it('moves up with the page until the panel bottom reaches the viewport bottom', () => {
        expect(nextStickyTop(116, 300, tall)).toBe(-184);
        expect(nextStickyTop(116, 5000, tall)).toBe(800 - 1500 - 16);
    });

    it('moves back down on scroll up until the top sits below the header', () => {
        expect(nextStickyTop(-716, -200, tall)).toBe(-516);
        expect(nextStickyTop(-716, -5000, tall)).toBe(116);
    });

    it('keeps a panel shorter than the viewport at the top', () => {
        const short = { ...tall, panelHeight: 300 };
        expect(nextStickyTop(116, 900, short)).toBe(116);
        expect(nextStickyTop(116, -900, short)).toBe(116);
    });
});
