// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { ref } from 'vue';
import { describe, expect, it } from 'vitest';
import { i18n } from '../../i18n';
import TemplateForm from '../../components/mechanism-templates/TemplateForm.vue';
import { emptyTemplateForm } from '../../utils/mechanismTemplate';

const options = {
    fields: [],
    mechanics: ['volume-threshold'],
    roles: [],
    documentKinds: ['marketing-activity'],
    metrics: [],
    goalKinds: [],
    budgetPolicies: [],
    joiningModes: [],
    presences: [],
    intervals: [],
    controlLevels: [],
    compatibilities: [],
    documentMechanics: [],
} as never;

const render = (withLadder: boolean) => {
    const form = ref({
        ...emptyTemplateForm(),
        mechanics: ['volume-threshold'],
        documentKinds: ['marketing-activity'],
        withLadder,
    });
    return mount(TemplateForm, {
        props: { options, namePlaceholder: 'Name', form: form.value },
        global: { plugins: [i18n] },
    });
};

describe('mechanism template ladder panel', () => {
    it('renders the steps toggle as a real checkbox, not an unresolved element', () => {
        const html = render(false).html();
        expect(html).not.toContain('<mvcheckbox');
        expect(html).toContain(i18n.global.t('mechanismTemplate.form.withLadder'));
    });

    it('offers the lock toggle and the step fields once the steps are set in the template', () => {
        const wrapper = render(true);
        expect(wrapper.text()).toContain(i18n.global.t('mechanismTemplate.form.ladderLocked'));
        expect(wrapper.find('#template-ladder-0-threshold, [id^="template-ladder"]').exists()).toBe(
            true,
        );
    });
});
