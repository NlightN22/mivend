// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import enReadiness from '../../i18n/en/orderReadiness';
import ruReadiness from '../../i18n/ru/orderReadiness';

const fetchOrderReadiness = vi.fn();
vi.mock('../../api/actingSession', () => ({
    fetchOrderReadiness: (...a: unknown[]) => fetchOrderReadiness(...a),
}));

import { i18n } from '../../i18n';
import OrderReadinessList from '../../components/acting/OrderReadinessList.vue';
import { actingErrorText } from '../../composables/useActAsCustomer';
import { useOrderReadiness } from '../../composables/useOrderReadiness';

const SERVER_CODES = [
    'counterparty-inactive',
    'counterparty-without-erp-id',
    'no-usable-contract',
    'contract-without-organization',
    'trading-point-invalid',
    'missing-inn',
    'missing-legal-name',
    'missing-legal-address',
    'contract-without-price-type',
    'price-type-inactive',
    'no-partner',
    'no-trading-point',
];
const item = (code: string, severity: 'error' | 'warning') => ({ code, severity, subject: null });
const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await nextTick();
};

beforeEach(() => {
    fetchOrderReadiness.mockReset();
    i18n.global.locale.value = 'en';
});

describe('order readiness catalogue', () => {
    it('translates every code the server can return, in both languages', () => {
        for (const catalogue of [enReadiness, ruReadiness]) {
            expect(Object.keys(catalogue.codes).sort()).toEqual([...SERVER_CODES].sort());
        }
    });
});

describe('useOrderReadiness', () => {
    it('does not ask without a counterparty', async () => {
        const r = useOrderReadiness(() => null);
        await settle();
        expect(fetchOrderReadiness).not.toHaveBeenCalled();
        expect(r.checked.value).toBe(false);
        expect(r.blocked.value).toBe(false);
    });

    it('blocks on an error and not on a warning', async () => {
        fetchOrderReadiness.mockResolvedValueOnce({
            ready: false,
            items: [item('no-usable-contract', 'error'), item('missing-inn', 'warning')],
        });
        const blocked = useOrderReadiness(
            () => '7',
            () => 'tp1',
        );
        await settle();
        expect(fetchOrderReadiness).toHaveBeenCalledWith('7', 'tp1');
        expect(blocked.blocked.value).toBe(true);
        expect(blocked.errors.value).toHaveLength(1);
        expect(blocked.warnings.value).toHaveLength(1);

        fetchOrderReadiness.mockResolvedValueOnce({
            ready: true,
            items: [item('missing-inn', 'warning')],
        });
        const warned = useOrderReadiness(() => '8');
        await settle();
        expect(warned.blocked.value).toBe(false);
    });

    it('does not block when the check itself fails; the server still refuses at the start', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        fetchOrderReadiness.mockRejectedValueOnce(new Error('down'));
        const r = useOrderReadiness(() => '7');
        await settle();
        expect(r.failed.value).toBe(true);
        expect(r.blocked.value).toBe(false);
    });

    it('drops a late answer for a counterparty that is no longer chosen', async () => {
        let resolveFirst: (v: unknown) => void = () => undefined;
        fetchOrderReadiness
            .mockReturnValueOnce(new Promise(r => (resolveFirst = r)))
            .mockResolvedValueOnce({ ready: true, items: [] });
        const id = ref('1');
        const r = useOrderReadiness(() => id.value);
        id.value = '2';
        await settle();
        resolveFirst({ ready: false, items: [item('counterparty-inactive', 'error')] });
        await settle();
        expect(r.blocked.value).toBe(false);
        expect(r.checked.value).toBe(true);
    });
});

describe('OrderReadinessList', () => {
    it('shows translated reasons and never a raw code', async () => {
        fetchOrderReadiness.mockResolvedValueOnce({
            ready: false,
            items: [item('no-usable-contract', 'error'), item('missing-inn', 'warning')],
        });
        const readiness = useOrderReadiness(() => '7');
        await settle();
        const wrapper = mount(OrderReadinessList, {
            props: { readiness },
            global: { plugins: [i18n] },
        });
        const text = wrapper.text();
        expect(text).toContain(enReadiness.codes['no-usable-contract']);
        expect(text).toContain(enReadiness.codes['missing-inn']);
        expect(text).toContain(enReadiness.notReady);
        expect(text).not.toContain('no-usable-contract');
    });
});

describe('actingErrorText', () => {
    it('turns ORDER_NOT_READY codes into translated text', () => {
        const text = actingErrorText(
            new Error('ORDER_NOT_READY: counterparty-inactive, no-partner'),
        );
        expect(text).toContain(enReadiness.codes['counterparty-inactive']);
        expect(text).toContain(enReadiness.codes['no-partner']);
        expect(text).not.toContain('ORDER_NOT_READY');
    });

    it('keeps another server refusal and uses the generic text for a non-error', () => {
        expect(actingErrorText(new Error('Customer has no portal access'))).toBe(
            'Customer has no portal access',
        );
        expect(actingErrorText('x')).toBe(i18n.global.t('orderDetail.actAsFailed'));
    });
});
