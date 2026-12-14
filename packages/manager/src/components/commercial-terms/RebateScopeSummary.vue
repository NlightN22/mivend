<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { draftOfTree, fetchSavedScope } from '../../api/scopeSaved';
import { useAuthStore } from '../../stores/auth';
import { conditionLines, type ConditionLine } from '../../utils/scopeSummary';
import type { ScopeSubject } from '../../utils/scopeSlices';

const props = defineProps<{
    title: string;
    subjectType: ScopeSubject;
    ownerType: string;
    ownerUuid: string;
    purpose: string;
}>();
const { t } = useI18n();
const auth = useAuthStore();
const allowed = computed(() => auth.hasPermission('ManageCommercialScope'));
const lines = shallowRef<ConditionLine[] | null>(null);
const failed = ref(false);

watch(
    () => props.ownerUuid,
    async ownerUuid => {
        lines.value = null;
        failed.value = false;
        if (!allowed.value) return;
        try {
            const saved = await fetchSavedScope({
                ownerType: props.ownerType,
                ownerUuid,
                purpose: props.purpose,
            });
            lines.value = saved ? conditionLines(await draftOfTree(saved.tree)) : [];
        } catch {
            failed.value = true;
        }
    },
    { immediate: true },
);

const value = (line: ConditionLine): string => {
    if (line.flag) return t(`scopeBuilder.value.${line.flag === 'true' ? 'yes' : 'no'}`);
    return line.value;
};
const text = (line: ConditionLine): string =>
    [
        t(`settingsCommercial.slice.${line.sliceKey}`),
        t(`settingsCommercial.operator.${line.operator}`),
        value(line),
    ].join(' ');
</script>

<template>
    <section class="scope-summary" :data-testid="`scope-summary-${purpose}`">
        <h4 class="scope-summary__title">{{ title }}</h4>
        <MvNotice v-if="!allowed" variant="info">{{ t('rebateTerms.scope.noAccess') }}</MvNotice>
        <MvNotice v-else-if="failed" variant="error" role="alert">{{
            t('rebateTerms.scope.loadFailed')
        }}</MvNotice>
        <p v-else-if="lines && !lines.length" class="scope-summary__line">
            {{ t('rebateTerms.scope.notSet') }}
        </p>
        <ul v-else-if="lines" class="scope-summary__list">
            <li v-for="(line, index) in lines" :key="index" class="scope-summary__line">
                <template v-if="line.join"
                    >{{ t(`rebateTerms.scope.join.${line.join}`) }}
                </template>
                <template v-if="line.sliceKey">{{ text(line) }}</template>
                <template v-else>{{ t(`scopeBuilder.all.${subjectType}`) }}</template>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.scope-summary__title {
    margin: 0 0 4px;
    font-size: 13px;
}

.scope-summary__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.scope-summary__line {
    margin: 0 0 2px;
    font-size: 13px;
    color: var(--app-text-grey);
    overflow-wrap: anywhere;
}
</style>
