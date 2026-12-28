// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import DiscountGrantBelowFloor from '../../components/discounts/DiscountGrantBelowFloor.vue';

const mountWith = (props: { modelValue: boolean; customers: number; hasGroupValue: boolean }) =>
    mount(DiscountGrantBelowFloor, { props, global: { plugins: [i18n] } });
const box = (w: ReturnType<typeof mountWith>) => w.get('input[type=checkbox]');

describe('below the floor in the grant form', () => {
    beforeEach(() => setLocale('en'));

    it('is available for 1 to 200 customers and a group value', () => {
        for (const customers of [1, 20, 200]) {
            const w = mountWith({ modelValue: false, customers, hasGroupValue: true });
            expect(box(w).attributes('disabled')).toBeUndefined();
            expect(w.text()).toContain('one more approval');
        }
    });

    it('is off and says why with no customers, more than 200, or no group value', () => {
        for (const props of [
            { customers: 0, hasGroupValue: true },
            { customers: 201, hasGroupValue: true },
            { customers: 3, hasGroupValue: false },
        ]) {
            const w = mountWith({ modelValue: true, ...props });
            expect(box(w).attributes('disabled')).toBeDefined();
            expect((box(w).element as HTMLInputElement).checked).toBe(false);
            expect(w.text()).toContain('1 to 200 customers');
        }
    });

    it('reports a tick to the form', async () => {
        const w = mountWith({ modelValue: false, customers: 2, hasGroupValue: true });
        await box(w).setValue(true);
        expect(w.emitted('update:modelValue')?.[0]).toEqual([true]);
    });
});
