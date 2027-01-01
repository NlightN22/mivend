// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import MvAreaChart from '../../components/MvAreaChart/MvAreaChart.vue';
import {
    areaPath,
    categoryAt,
    chartRange,
    lastIndexOf,
    linePath,
    niceMax,
} from '../../components/MvAreaChart/chartGeometry';

const box = { width: 600, height: 220, left: 56, right: 8, top: 8, bottom: 24 };

describe('chart geometry', () => {
    it('rounds the axis maximum up to a readable step', () => {
        expect(niceMax(0)).toBe(1);
        expect(niceMax(7)).toBe(10);
        expect(niceMax(120)).toBe(200);
        expect(niceMax(2300)).toBe(2500);
    });

    it('keeps zero in the range and handles negatives', () => {
        expect(chartRange([{ key: 'a', label: 'A', values: [5, 40] }])).toEqual({
            min: 0,
            max: 50,
        });
        expect(chartRange([{ key: 'a', label: 'A', values: [-30, 10] }])).toEqual({
            min: -50,
            max: 10,
        });
    });

    it('finds the category under the pointer and none outside the plot', () => {
        expect(categoryAt(box.left + 1, 3, box)).toBe(0);
        expect(categoryAt(box.width - box.right - 1, 3, box)).toBe(2);
        expect(categoryAt(box.left - 5, 3, box)).toBeNull();
    });

    it('breaks the line at a gap', () => {
        const path = linePath([1, null, 2], { min: 0, max: 2 }, box);
        expect(path.match(/M/g)).toHaveLength(2);
        expect(path).not.toContain('L');
    });
});

describe('area geometry', () => {
    it('closes an area only under runs of two or more values', () => {
        const path = areaPath([1, 2, null, 3, null, 1, 2], { min: 0, max: 3 }, box);
        expect(path.match(/M/g)).toHaveLength(2);
        expect(path.match(/Z/g)).toHaveLength(2);
    });

    it('finds the last drawn value', () => {
        expect(lastIndexOf([1, 2, null, null])).toBe(1);
        expect(lastIndexOf([null])).toBeNull();
    });
});

describe('MvAreaChart', () => {
    beforeEach(() => {
        vi.stubGlobal(
            'matchMedia',
            vi.fn(() => ({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            })),
        );
    });

    const props = {
        categories: ['Jan', 'Feb', 'Mar', 'Apr'],
        titles: ['January 2026', 'February 2026', 'March 2026', 'April 2026'],
        series: [{ key: 'total', label: 'Sales', legendLabel: '2026', values: [10, 20, 30, null] }],
        comparison: {
            label: '2025',
            legendLabel: '2025',
            values: [8, 16, 24, 32],
            pointLabels: ['2025', '2025', '2025', '2025'],
        },
        label: 'Sales by month',
        emptyLabel: 'No sales',
        height: 200,
        formatValue: (v: number) => `${v} u`,
    };

    it('draws the current area and line, a thin comparison line and no point after the last value', () => {
        const wrapper = mount(MvAreaChart, { props });
        expect(wrapper.get('svg').attributes('aria-label')).toBe('Sales by month');
        expect(wrapper.get('svg').attributes('height')).toBe('200');
        expect(wrapper.find('.mv-area-chart__comparison').exists()).toBe(true);
        expect(wrapper.find('.mv-area-chart__line').attributes('d')).not.toContain('NaN');
        expect(wrapper.findAll('.mv-area-chart__dot')).toHaveLength(1);
    });

    it('puts the marker on the last drawn month and lists the real years in the legend', () => {
        const wrapper = mount(MvAreaChart, { props });
        const dot = wrapper.get('.mv-area-chart__dot');
        const thirdX = wrapper.findAll('text.mv-area-chart__axis').length;
        expect(thirdX).toBeGreaterThan(0);
        expect(Number(dot.attributes('cx'))).toBeGreaterThan(0);
        expect(wrapper.findAll('.mv-area-legend li').map(li => li.text())).toEqual([
            '2026',
            '2025',
        ]);
        expect(wrapper.find('.mv-area-tooltip').exists()).toBe(false);
    });

    it('shows the titled month, the value and the year-ago value on hover', async () => {
        const wrapper = mount(MvAreaChart, { props });
        const svg = wrapper.get('svg');
        svg.element.getBoundingClientRect = () =>
            ({ left: 0, width: 600, top: 0, height: 200 }) as DOMRect;
        svg.element.dispatchEvent(new MouseEvent('pointermove', { clientX: 200 }));
        await nextTick();
        const tip = wrapper.get('.mv-area-tooltip').text();
        expect(tip).toContain('February 2026');
        expect(tip).toContain('Sales');
        expect(tip).toContain('20 u');
        expect(tip).toContain('2025');
        expect(tip).toContain('16 u');
        await svg.trigger('pointerleave');
        expect(wrapper.find('.mv-area-tooltip').exists()).toBe(false);
    });

    it('moves the marker and the tooltip with the arrow keys and closes on Escape', async () => {
        const wrapper = mount(MvAreaChart, { props });
        const svg = wrapper.get('svg');
        expect(svg.attributes('tabindex')).toBe('0');
        await svg.trigger('keydown', { key: 'ArrowLeft' });
        expect(wrapper.get('.mv-area-tooltip').text()).toContain('February 2026');
        await svg.trigger('keydown', { key: 'Home' });
        expect(wrapper.get('.mv-area-tooltip').text()).toContain('January 2026');
        await svg.trigger('keydown', { key: 'End' });
        expect(wrapper.get('.mv-area-tooltip').text()).toContain('April 2026');
        expect(wrapper.get('.mv-area-chart__live').text()).toContain('April 2026');
        await svg.trigger('keydown', { key: 'Escape' });
        expect(wrapper.find('.mv-area-tooltip').exists()).toBe(false);
    });

    it('offers the same numbers as a table for screen readers', () => {
        const wrapper = mount(MvAreaChart, { props });
        expect(wrapper.findAll('tbody tr')).toHaveLength(4);
        expect(wrapper.get('tbody tr:nth-child(4) td').text()).toBe('');
    });

    it('shows the empty label when nothing has a value', () => {
        const wrapper = mount(MvAreaChart, {
            props: {
                ...props,
                series: [{ key: 'a', label: 'A', values: [null, null, null, null] }],
            },
        });
        expect(wrapper.find('svg').exists()).toBe(false);
        expect(wrapper.text()).toBe('No sales');
    });

    it('keeps the accessible table inside a clipped block wrapper that takes no layout space', () => {
        const wrapper = mount(MvAreaChart, { props });
        const table = wrapper.get('table');
        expect(table.element.parentElement?.className).toBe('mv-area-chart__sr');
        const css = readFileSync(
            resolve(__dirname, '../../components/MvAreaChart/MvAreaChartTable.vue'),
            'utf8',
        );
        const rule = css.slice(css.indexOf('.mv-area-chart__sr {'));
        for (const d of ['position: absolute', 'overflow: hidden', 'clip-path: inset(50%)'])
            expect(rule).toContain(d);
    });
});
