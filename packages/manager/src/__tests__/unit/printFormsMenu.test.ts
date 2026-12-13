// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MvActionMenu } from '@mivend/ui-kit';

import PrintFormsMenu from '../../components/proforma-detail/PrintFormsMenu.vue';
import enPrintForms from '../../i18n/en/printForms';
import ruPrintForms from '../../i18n/ru/printForms';
import { i18n, setLocale } from '../../i18n';

const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ready = [
    { code: 'invoice', pdfUrl: `/document-pdf/${UUID}` },
    { code: 'offer', pdfUrl: `/document-pdf/${UUID}?form=offer` },
];
const preparing = ready.map(form => ({ ...form, pdfUrl: null }));

const menu = async (forms: typeof ready | typeof preparing, locale: 'en' | 'ru' = 'en') => {
    await setLocale(locale);
    return mount(PrintFormsMenu, { props: { forms }, global: { plugins: [i18n] } });
};
const items = (wrapper: Awaited<ReturnType<typeof menu>>) =>
    wrapper.findComponent(MvActionMenu).props('items');

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

beforeAll(async () => {
    await setLocale('ru');
    await setLocale('en');
}, 30_000);

afterEach(async () => {
    await setLocale('en');
    vi.restoreAllMocks();
});

describe('print forms menu', () => {
    it('lists the forms the server returned, translated by code', async () => {
        expect(items(await menu(ready)).map(i => [i.key, i.label, i.disabled])).toEqual([
            ['invoice', 'Proforma invoice', false],
            ['offer', 'Commercial offer', false],
        ]);
        expect(items(await menu(ready, 'ru')).map(i => i.label)).toEqual([
            'Счёт на оплату',
            'Коммерческое предложение',
        ]);
    });

    it('lists only what the server returned: no offer for a cancelled proforma invoice', async () => {
        expect(items(await menu([ready[0]])).map(i => i.key)).toEqual(['invoice']);
    });

    it('shows the one action with its label and disables forms still being prepared', async () => {
        const wrapper = await menu(preparing);
        expect(wrapper.text()).toContain('Print forms');
        expect(items(wrapper).map(i => [i.label, i.disabled])).toEqual([
            ['Proforma invoice (PDF is being prepared)', true],
            ['Commercial offer (PDF is being prepared)', true],
        ]);
        expect((await menu(preparing, 'ru')).text()).toContain('Печатные формы');
    });

    it('opens the chosen form url in a new tab without an opener', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        (await menu(ready)).findComponent(MvActionMenu).vm.$emit('select', 'offer');
        expect(open).toHaveBeenCalledWith(`/document-pdf/${UUID}?form=offer`, '_blank', 'noopener');
    });

    it('opens nothing for a form without a url', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        (await menu(preparing)).findComponent(MvActionMenu).vm.$emit('select', 'offer');
        expect(open).not.toHaveBeenCalled();
    });

    it('has the same keys in en and ru', () => {
        expect(keys(ruPrintForms).sort()).toEqual(keys(enPrintForms).sort());
    });
});
