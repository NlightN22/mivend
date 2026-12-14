import { computed, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RebateTemplate } from '../api/rebate';

export function useRebateTemplateOptions(
    templates: Ref<RebateTemplate[]>,
    template: Ref<RebateTemplate | null>,
    chosenUuid: () => string,
) {
    const { t, te } = useI18n();
    const templateName = (tpl: RebateTemplate, index: number): string => {
        if (tpl.name) return tpl.name;
        return te(`partners.rebate.templateNames.${tpl.key}`)
            ? t(`partners.rebate.templateNames.${tpl.key}`)
            : t('partners.rebate.form.templateN', { n: index + 1 });
    };
    const choose = { value: '', label: t('partners.rebate.form.choose') };
    const templateOptions = computed(() => [
        choose,
        ...templates.value
            .filter(x => x.current && (x.usable || x.uuid === chosenUuid()))
            .map((x, i) => ({ value: x.uuid, label: templateName(x, i) })),
    ]);
    const options = (prefix: string, codes: string[]): { value: string; label: string }[] => [
        choose,
        ...codes.map(code => ({ value: code, label: t(`${prefix}.${code}`) })),
    ];
    const metricOptions = computed(() =>
        options('partners.rebate.metric', template.value?.metrics ?? []),
    );
    const intervalOptions = computed(() =>
        options('partners.rebate.interval', template.value?.intervals ?? []),
    );
    return { templateName, templateOptions, metricOptions, intervalOptions };
}
