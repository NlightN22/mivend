<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import type { PolicyVersion } from '../../../api/commercialPolicies';
import { useCurrency } from '../../../composables/useCurrency';
import { formatDate } from '../../../i18n/format';
import { STATUS_VARIANT } from '../../../utils/commercialPolicyForm';

const props = defineProps<{ version: PolicyVersion }>();
const { t } = useI18n();
const { formatMinorExact } = useCurrency();

const scopeText = (part: 'customers' | 'products'): string => {
    const { kind, refs } = props.version.scope[part];
    const prefix = part === 'customers' ? 'customerKind' : 'productKind';
    const title = t(`commercialPolicies.${prefix}.${kind}`);
    return refs.length ? `${title}: ${refs.map(r => r.label).join(', ')}` : title;
};
const steps = (list: string[]): string =>
    list.map(s => t(`commercialPolicies.step.${s}`)).join(' → ');
const rows = computed(() => {
    const { rules } = props.version;
    const list: Array<[string, string]> = [
        ['period', `${formatDate(props.version.validFrom)} – ${formatDate(props.version.validTo)}`],
        ['customers', scopeText('customers')],
        ['products', scopeText('products')],
    ];
    if (rules.mode) list.push(['mode', t(`commercialPolicies.mode.${rules.mode}`)]);
    if (rules.type) list.push(['type', t(`commercialPolicies.limitType.${rules.type}`)]);
    if (rules.stepOrder) list.push(['stepOrder', steps(rules.stepOrder)]);
    if (rules.steps) list.push(['steps', steps(rules.steps)]);
    if (rules.capPercent != null) list.push(['capPercent', `${rules.capPercent}%`]);
    if (rules.percent != null) list.push(['percent', `${rules.percent}%`]);
    if (rules.amount != null) list.push(['amount', formatMinorExact(rules.amount)]);
    if (rules.count != null) list.push(['count', String(rules.count)]);
    if (rules.onExhaustion) {
        list.push(['onExhaustion', t(`commercialPolicies.exhaustion.${rules.onExhaustion}`)]);
    }
    if (props.version.kind === 'compatibility') {
        list.push(['precedence', String(props.version.precedence)]);
    }
    return list;
});
</script>

<template>
    <MvPanel
        :title="`${t('commercialPolicies.version', { n: version.version })} · ${version.name}`"
        :data-testid="`policy-version-${version.version}`"
    >
        <p class="policy-summary__badges">
            <MvStatusBadge :variant="STATUS_VARIANT[version.status] ?? 'neutral'">{{
                t(`commercialPolicies.status.${version.status}`)
            }}</MvStatusBadge>
            <MvStatusBadge :variant="version.enforcement === 'applied' ? 'success' : 'warning'">{{
                t(`commercialPolicies.enforcement.${version.enforcement}`)
            }}</MvStatusBadge>
        </p>
        <dl class="policy-summary">
            <template v-for="[key, value] in rows" :key="key">
                <dt>{{ t(`commercialPolicies.field.${key}`) }}</dt>
                <dd>{{ value }}</dd>
            </template>
        </dl>
        <slot />
    </MvPanel>
</template>

<style scoped>
.policy-summary__badges {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.policy-summary {
    display: grid;
    grid-template-columns: minmax(140px, max-content) 1fr;
    gap: 6px 16px;
    margin: 0;
}

.policy-summary dt {
    color: var(--app-text-grey);
}

.policy-summary dd {
    margin: 0;
    overflow-wrap: anywhere;
}
</style>
