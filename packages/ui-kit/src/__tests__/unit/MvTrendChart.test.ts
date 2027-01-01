// @vitest-environment jsdom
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
});
