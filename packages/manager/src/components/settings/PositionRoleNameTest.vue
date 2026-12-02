<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvInput, MvNotice, MvPanel } from '@mivend/ui-kit';
import { fetchSuggestionForName, type PositionRoleSuggestion } from '../../api/positionRoleRules';
import { useRoleLabels } from '../../composables/useRoleLabels';

const { t } = useI18n();
const { roleName } = useRoleLabels();
const name = ref('');
const result = ref<PositionRoleSuggestion | null>(null);
const error = ref('');

async function run(): Promise<void> {
    error.value = '';
    try {
        result.value = await fetchSuggestionForName(name.value);
    } catch (e) {
        error.value = e instanceof Error ? e.message : t('positionRoles.loadFailed');
    }
}
const ruleText = (r: {
    kind: string;
    keyword?: string | null;
    roleCode: string;
    priority: number;
}): string =>
    r.kind === 'keyword'
        ? `«${r.keyword}» → ${roleName(r.roleCode)} (${r.priority})`
        : `${t('positionRoles.kind.position')} → ${roleName(r.roleCode)}`;
</script>

<template>
    <MvPanel :title="t('positionRoles.test.title')">
        <form class="name-test__row" @submit.prevent="run">
            <MvInput v-model="name" :placeholder="t('positionRoles.test.placeholder')" />
            <MvButton native-type="submit" :disabled="!name.trim()">{{
                t('positionRoles.test.run')
            }}</MvButton>
        </form>
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
        <div v-if="result" class="name-test__result">
            <MvNotice :variant="result.status === 'suggested' ? 'success' : 'warning'">
                <template v-if="result.status === 'suggested'">{{
                    t('positionRoles.test.suggested', { role: roleName(result.roleCode ?? '') })
                }}</template>
                <template v-else-if="result.status === 'ambiguous'">{{
                    t('positionRoles.test.ambiguous')
                }}</template>
                <template v-else>{{ t('positionRoles.test.none') }}</template>
            </MvNotice>
            <ul v-if="result.rules.length" class="name-test__rules">
                <li v-for="r in result.rules" :key="r.id">{{ ruleText(r) }}</li>
            </ul>
        </div>
    </MvPanel>
</template>

<style scoped>
.name-test__row {
    display: flex;
    gap: 8px;
    align-items: center;
}
.name-test__result {
    margin-top: 12px;
}
.name-test__rules {
    margin: 8px 0 0;
    padding-left: 18px;
    font-size: 13px;
    color: var(--app-text-body2);
}
</style>
