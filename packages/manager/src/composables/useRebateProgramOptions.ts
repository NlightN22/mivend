import { computed, type ComputedRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RebateProgramTemplate } from '../api/rebateProgram';
import { VOLUME_METRIC } from '../utils/rebateVolume';
import { codeLabel } from '../utils/rebateProgramView';
import type { RebateProgramForm } from '../utils/rebateProgramDraft';

interface Option {
    value: string;
    label: string;
}
type Options = ComputedRef<Option[]>;

// The choices of the programme form: what the chosen template allows, with a blank first.
export function useRebateProgramOptions(
    templates: Ref<RebateProgramTemplate[]>,
    form: Ref<RebateProgramForm>,
    template: Ref<RebateProgramTemplate | null | undefined>,
): {
    templateOptions: Options;
    metricOptions: Options;
    intervalOptions: Options;
    goalKindOptions: Options;
    budgetOptions: Options;
} {
    const { t, te } = useI18n();
    const options = (prefix: string, codes: string[]): { value: string; label: string }[] => [
        { value: '', label: t('partners.rebate.form.choose') },
        ...codes.map(code => ({ value: code, label: codeLabel(t, te, prefix, code) })),
    ];
    const templateOptions = computed(() => [
        { value: '', label: t('partners.rebate.form.choose') },
        ...templates.value
            .filter(x => x.current && (x.usable || x.uuid === form.value.templateUuid))
            .map(x => ({
                value: x.uuid,
                label: x.name ?? codeLabel(t, te, 'commercialTerms.programs.templateNames', x.key),
            })),
    ]);
    const metricOptions = computed(() =>
        options('partners.rebate.metric', template.value?.metrics ?? []),
    );
    const intervalOptions = computed(() =>
        options('partners.rebate.interval', template.value?.intervals ?? []),
    );
    const goalKindOptions = computed(() =>
        options(
            'commercialTerms.programs.goalKind',
            // Participant goals are money, which a kilogram scale does not take.
            (template.value?.goalKinds ?? []).filter(
                k => form.value.metric !== VOLUME_METRIC || k === 'threshold',
            ),
        ),
    );
    const budgetOptions = computed(() =>
        options('commercialTerms.programs.budgetPolicy', template.value?.budgetPolicies ?? []),
    );
    return { templateOptions, metricOptions, intervalOptions, goalKindOptions, budgetOptions };
}
