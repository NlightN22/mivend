<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvHelpHint, MvStatusBadge } from '@mivend/ui-kit';
import type { PolicyKind } from '../../../utils/commercialPolicyForm';
import { appliedKeys, i18nGroup, knownKeys } from '../../../utils/policyApplied';

const props = defineProps<{ kind: PolicyKind }>();
const { t } = useI18n();
const group = i18nGroup(props.kind);
const applied = appliedKeys(props.kind);
</script>

<template>
    <MvHelpHint
        :label="t('commercialPolicies.help.ask', { name: t(`commercialPolicies.title.${kind}`) })"
        :title="t(`commercialPolicies.title.${kind}`)"
        :text="t(`commercialPolicies.hint.${kind}`)"
    >
        <ul class="policy-help" data-testid="policy-help-list">
            <li v-for="key in knownKeys(kind)" :key="key">
                <strong>{{ t(`commercialPolicies.${group}.${key}`) }}</strong>
                <MvStatusBadge :variant="applied.includes(key) ? 'success' : 'warning'">{{
                    t(
                        `commercialPolicies.enforcement.${applied.includes(key) ? 'applied' : 'not-applied'}`,
                    )
                }}</MvStatusBadge>
            </li>
        </ul>
    </MvHelpHint>
</template>

<style scoped>
.policy-help {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 4px;
    font-size: 13px;
}

.policy-help li {
    display: flex;
    justify-content: space-between;
    gap: 8px;
}
</style>
