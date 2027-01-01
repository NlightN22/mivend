// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import MvTrendChart from '../../components/MvTrendChart/MvTrendChart.vue';
import {
    categoryAt,
    chartRange,
    linePath,
    niceMax,
} from '../../components/MvTrendChart/chartGeometry';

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

describe('MvTrendChart', () => {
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
        categories: ['Jan', 'Feb', 'Mar'],
        series: [
            { key: 'rub', label: 'RUB', values: [10, null, 30] },
            { key: 'eur', label: 'EUR', values: [1, 2, 3] },
        ],
        label: 'Sales by month',
        emptyLabel: 'No sales',
    };

    it('draws a bar per value, skips gaps and labels the image', () => {
        const wrapper = mount(MvTrendChart, { props });
        expect(wrapper.get('svg').attributes('aria-label')).toBe('Sales by month');
        expect(wrapper.findAll('rect')).toHaveLength(5);
        expect(wrapper.text()).toContain('EUR');
    });

    it('hatches bars from the third series on, so colour is not the only cue, and keeps two series solid', () => {
        const two = mount(MvTrendChart, { props });
        expect(two.findAll('pattern')).toHaveLength(0);
        const many = mount(MvTrendChart, {
            props: {
                ...props,
                series: [
                    ...props.series,
                    { key: 'usd', label: 'USD', values: [4, 5, 6] },
                    { key: 'cny', label: 'CNY', values: [7, 8, 9] },
                ],
            },
        });
        expect(many.findAll('pattern')).toHaveLength(2);
        const fills = many.findAll('svg g[fill]').map(g => g.attributes('fill'));
        expect(fills[0]).toMatch(/^var\(--app-chart-1\)$/);
        expect(fills[2]).toMatch(/^url\(#mv-hatch-/);
        expect(many.findAll('.mv-trend-legend__swatch--hatch-0')).toHaveLength(1);
        const line = mount(MvTrendChart, { props: { ...props, kind: 'line' } });
        expect(line.findAll('pattern')).toHaveLength(0);
    });

    it('offers the same numbers as a table for screen readers', () => {
        const wrapper = mount(MvTrendChart, { props, attrs: {} });
        expect(wrapper.findAll('tbody tr')).toHaveLength(3);
        expect(wrapper.get('tbody tr:nth-child(2) td').text()).toBe('');
    });

    it('draws one path per series in line mode', () => {
        const wrapper = mount(MvTrendChart, { props: { ...props, kind: 'line' } });
        expect(wrapper.findAll('path')).toHaveLength(2);
        expect(wrapper.findAll('rect')).toHaveLength(0);
        expect(wrapper.findAll('circle')).toHaveLength(5);
    });

    it('shows the empty label when nothing has a value', () => {
        const wrapper = mount(MvTrendChart, {
            props: { ...props, series: [{ key: 'a', label: 'A', values: [null, null, null] }] },
        });
        expect(wrapper.find('svg').exists()).toBe(false);
        expect(wrapper.text()).toBe('No sales');
    });

    describe('comparison, trend, tooltip and hidden label', () => {
        const one = {
            categories: ['Jan', 'Feb', 'Mar'],
            series: [{ key: 'total', label: 'Current', values: [10, 20, 30] }],
            comparison: { label: 'Year ago', values: [8, 16, null] },
            trend: { label: 'Trend', values: [null, null, 20] },
            label: 'Sales by month',
            emptyLabel: 'No sales',
            height: 170,
            formatValue: (v: number) => `${v} u`,
        };

        it('draws thin comparison and dashed trend lines and a short legend', () => {
            const wrapper = mount(MvTrendChart, { props: one });
            expect(wrapper.findAll('rect')).toHaveLength(3);
            expect(wrapper.find('.mv-trend-chart__overlay--comparison').exists()).toBe(true);
            expect(wrapper.find('.mv-trend-chart__overlay--trend').exists()).toBe(true);
            expect(wrapper.findAll('.mv-trend-legend li').map(li => li.text())).toEqual([
                'Current',
                'Year ago',
                'Trend',
            ]);
            expect(wrapper.get('svg').attributes('height')).toBe('170');
        });

        it('has no legend for one plain series and no overlays without data', () => {
            const wrapper = mount(MvTrendChart, {
                props: { ...one, comparison: undefined, trend: undefined },
            });
            expect(wrapper.find('.mv-trend-legend').exists()).toBe(false);
            expect(wrapper.find('.mv-trend-chart__overlay').exists()).toBe(false);
        });

        it('shows the current and the year-ago value in the tooltip on hover', async () => {
            const wrapper = mount(MvTrendChart, { props: one });
            const svg = wrapper.get('svg');
            svg.element.getBoundingClientRect = () =>
                ({ left: 0, width: 600, top: 0, height: 170 }) as DOMRect;
            svg.element.dispatchEvent(new MouseEvent('pointermove', { clientX: 300 }));
            await nextTick();
            const tip = wrapper.get('.mv-trend-tooltip').text();
            expect(tip).toContain('Feb');
            expect(tip).toContain('Current');
            expect(tip).toContain('20 u');
            expect(tip).toContain('Year ago');
            expect(tip).toContain('16 u');
            await svg.trigger('pointerleave');
            expect(wrapper.find('.mv-trend-tooltip').exists()).toBe(false);
        });

        it('keeps the accessible table inside a clipped block wrapper that takes no layout space', () => {
            const wrapper = mount(MvTrendChart, { props: one });
            const table = wrapper.get('table');
            expect(table.element.parentElement?.className).toBe('mv-trend-chart__sr');
            expect(table.element.parentElement?.parentElement).toBe(wrapper.element);
            const css = readFileSync(
                resolve(__dirname, '../../components/MvTrendChart/MvTrendChartTable.vue'),
                'utf8',
            );
            const rule = css.slice(css.indexOf('.mv-trend-chart__sr {'));
            for (const declaration of [
                'position: absolute',
                'width: 1px',
                'height: 1px',
                'overflow: hidden',
                'clip-path: inset(50%)',
            ])
                expect(rule).toContain(declaration);
        });
    });
});
