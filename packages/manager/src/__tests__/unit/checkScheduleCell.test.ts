// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { i18n, setLocale } from '../../i18n';
window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia;

import CheckScheduleCell from '../../components/settings/CheckScheduleCell.vue';
import { buildPolicyRows, isScheduleDirty, type PolicyRow } from '../../utils/checkPolicyRows';

const def = {
    code: 'contract.signed-copy-required',
    subjectType: 'order',
    stages: ['pre-reserve', 'checkout'],
    description: 'd',
    defaultConsequence: 'warn',
    allowedConsequences: ['info', 'warn', 'hold', 'block'],
    stageConsequences: null,
    stageDefaults: null,
    defaultEnabled: true,
    scheduleRefusals: { 'pre-reserve': 'hardControl' as const },
};
const policy = (over: object = {}): never =>
    ({
        id: '1',
        checkCode: def.code,
        stage: 'checkout',
        branchId: null,
        consequence: 'block',
        recipient: null,
        enabled: true,
        warnFrom: '2027-02-01',
        blockFrom: '2027-03-01',
        scheduleState: 'warnOnly',
        ...over,
    }) as never;

const cell = (stage: string, over: object = {}): ReturnType<typeof mount> => {
    const rows = buildPolicyRows([def], [policy(over)]);
    const row = rows.find(r => r.stage === stage)!;
    return mount(CheckScheduleCell, {
        props: { row, saving: false },
        global: { plugins: [i18n] },
    });
};

describe('policy row schedule', () => {
    it('carries the stored dates, the state and the refusal into the row', () => {
        const rows = buildPolicyRows([def], [policy()]);
        const checkout = rows.find(r => r.stage === 'checkout')!;
        expect(checkout).toMatchObject({
            warnFrom: '2027-02-01',
            blockFrom: '2027-03-01',
            scheduleState: 'warnOnly',
            scheduleRefusal: null,
        });
        expect(rows.find(r => r.stage === 'pre-reserve')).toMatchObject({
            scheduleRefusal: 'hardControl',
            warnFrom: '',
            scheduleState: 'none',
        });
        expect(isScheduleDirty(checkout)).toBe(false);
        checkout.blockFrom = '2027-04-01';
        expect(isScheduleDirty(checkout)).toBe(true);
    });
});

describe('CheckScheduleCell', () => {
    it.each([
        ['en', 'Warning only until'],
        ['ru', 'Только предупреждение до'],
    ])('shows the state in words in %s', async (locale, text) => {
        await setLocale(locale as 'en' | 'ru');
        const wrapper = cell('checkout');
        expect(wrapper.text()).toContain(text);
        expect(wrapper.find('[data-testid="schedule-refusal"]').exists()).toBe(false);
    });

    it('a hard control shows the reason in place of the date fields', async () => {
        await setLocale('en');
        const wrapper = cell('pre-reserve');
        expect(wrapper.get('[data-testid="schedule-refusal"]').text()).toContain('hard control');
        expect(wrapper.find('input').exists()).toBe(false);
        expect(wrapper.find('[data-testid="schedule-save"]').exists()).toBe(false);
    });

    it('saves only after an edit, reports all stages when ticked, and refuses reversed dates', async () => {
        await setLocale('en');
        const wrapper = cell('checkout');
        const save = wrapper.get('[data-testid="schedule-save"]');
        expect(save.attributes('disabled')).toBeDefined();
        const row = (wrapper.props() as { row: PolicyRow }).row;
        row.blockFrom = '2027-04-01';
        await wrapper.vm.$nextTick();
        expect(save.attributes('disabled')).toBeUndefined();
        await wrapper.get('[data-testid="schedule-all-stages"] input').setValue(true);
        await save.trigger('click');
        expect(wrapper.emitted('save')).toEqual([[true]]);
        row.blockFrom = '2027-01-01';
        await wrapper.vm.$nextTick();
        expect(wrapper.find('[data-testid="schedule-order-error"]').exists()).toBe(true);
        expect(save.attributes('disabled')).toBeDefined();
    });
});
