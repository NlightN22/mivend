import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import type { RebateTemplate } from '../../api/rebate';
import { useRebateDraftForm } from '../../composables/useRebateDraftForm';

const template = (over: Partial<RebateTemplate> = {}): RebateTemplate => ({
    uuid: 't1',
    key: 'rebate-turnover',
    version: 1,
    nameKey: 'k',
    name: null,
    current: true,
    metrics: ['turnover'],
    scaleMethod: 'whole-turnover',
    intervals: ['month', 'quarter'],
    usable: true,
    fieldRules: [],
    ...over,
});

describe('useRebateDraftForm', () => {
    it('chooses the only template and its only metric for the person, and leaves the interval to them', () => {
        const { form } = useRebateDraftForm(ref('p1'), ref('RUB'), ref([template()]), null);
        expect(form.value.templateUuid).toBe('t1');
        expect(form.value.metric).toBe('turnover');
        expect(form.value.settlementInterval).toBe('');
    });

    it('chooses nothing while there are several templates', () => {
        const { form } = useRebateDraftForm(
            ref('p1'),
            ref('RUB'),
            ref([template(), template({ uuid: 't2', metrics: ['turnover', 'volume'] })]),
            null,
        );
        expect(form.value.templateUuid).toBe('');
        expect(form.value.metric).toBe('');
    });

    it('does not send without a currency or with an unreadable number', async () => {
        const noCurrency = useRebateDraftForm(ref('p1'), ref(null), ref([template()]), null);
        expect(await noCurrency.submit()).toBeNull();
        expect(noCurrency.error.value?.key).toBe('CURRENCY_UNKNOWN');
        const bad = useRebateDraftForm(ref('p1'), ref('RUB'), ref([template()]), null);
        bad.form.value.steps = [{ threshold: 'x', rate: '1' }];
        expect(await bad.submit()).toBeNull();
        expect(bad.error.value?.key).toBe('NUMBER_UNREADABLE');
    });

    it('reports an empty required field as a fill error, not as an unreadable number', async () => {
        const empty = useRebateDraftForm(ref('p1'), ref('RUB'), ref([template()]), null);
        expect(await empty.submit()).toBeNull();
        expect(empty.error.value?.key).toBe('INVALID');
    });
});
