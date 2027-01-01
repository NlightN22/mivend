// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import MvTrendChart from '../../components/MvTrendChart/MvTrendChart.vue';
import { chartRange, linePath, niceMax } from '../../components/MvTrendChart/chartGeometry';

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
        expect(many.findAll('.mv-trend-chart__swatch--hatch-0')).toHaveLength(1);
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

    it('keeps the accessible table inside a clipped block wrapper that takes no layout space', () => {
        const wrapper = mount(MvTrendChart, { props });
        const table = wrapper.get('table');
        expect(table.element.parentElement?.className).toBe('mv-trend-chart__sr');
        const css = readFileSync(
            resolve(__dirname, '../../components/MvTrendChart/MvTrendChart.vue'),
            'utf8',
        );
        const rule = css.slice(css.indexOf('.mv-trend-chart__sr {'));
        for (const d of [
            'position: absolute',
            'width: 1px',
            'height: 1px',
            'overflow: hidden',
            'clip-path: inset(50%)',
        ])
            expect(rule).toContain(d);
    });
});
