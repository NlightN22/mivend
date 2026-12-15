<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { useLadderText } from '../../composables/useLadderText';
import { ladderToValue } from '../../utils/ladderForm';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import type { FieldDef, TemplateForm } from '../../utils/mechanismTemplate';

const props = defineProps<{ form: TemplateForm; fields: FieldDef[] }>();
const { t } = useI18n();
const { code, list, roleName } = useMechanismTemplateLabels();

const ladderText = useLadderText();

const line = (key: string, value: string): { term: string; value: string } => ({
    term: t(`mechanismTemplate.summary.${key}`),
    value,
});

const ruleText = (def: FieldDef): string => {
    const rule = props.form.rules[def.code];
    const parts = [code('presence', rule.presence)];
    if (rule.value) parts.push(t('mechanismTemplate.summary.default', { value: rule.value }));
    if (rule.min) parts.push(t('mechanismTemplate.summary.from', { value: rule.min }));
    if (rule.max) parts.push(t('mechanismTemplate.summary.to', { value: rule.max }));
    return parts.join(', ');
};

const lines = computed(() => {
    const form = props.form;
    const result = [
        line('documents', list('documentKind', form.documentKinds)),
        line('mechanics', list('mechanic', form.mechanics)),
    ];
    if (form.mechanics.includes('rebate')) {
        result.push(line('metrics', list('metric', form.metrics)));
        result.push(line('intervals', list('interval', form.intervals)));
    }
    if (form.documentKinds.includes('rebate-program')) {
        result.push(line('goalKinds', list('goalKind', form.goalKinds)));
        result.push(line('budgetPolicies', list('budgetPolicy', form.budgetPolicies)));
        result.push(line('joiningModes', list('joiningMode', form.joiningModes)));
    }
    const ladder = form.withLadder ? ladderToValue(form.ladder) : null;
    if (ladder && form.mechanics.includes('volume-threshold')) {
        const locked = form.ladderLocked ? ` ${t('mechanismTemplate.summary.ladderLocked')}` : '';
        result.push(line('ladder', `${ladderText(ladder)}${locked}`));
    }
    for (const def of props.fields) {
        if (!form.rules[def.code]?.presence) continue;
        result.push({ term: code('field', def.code), value: ruleText(def) });
    }
    result.push(
        line(
            'roles',
            form.allowedRoles.map(roleName).join(', ') || t('mechanismTemplate.summary.anyRole'),
        ),
        line('controlLevel', code('controlLevel', form.controlLevel)),
        line('compatibility', code('compatibility', form.compatibility)),
    );
    return result;
});
</script>

<template>
    <MvPanel :title="t('mechanismTemplate.summary.title')">
        <dl class="template-summary" data-testid="template-summary">
            <template v-for="row in lines" :key="row.term">
                <dt>{{ row.term }}</dt>
                <dd>{{ row.value }}</dd>
            </template>
        </dl>
    </MvPanel>
</template>

<style scoped>
.template-summary {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 16px;
    margin: 0;
    font-size: 14px;
}
.template-summary dt {
    color: var(--app-text-body2);
}
.template-summary dd {
    margin: 0;
    overflow-wrap: anywhere;
}
@media (max-width: 800px) {
    .template-summary {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
