<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';
import type { RuleDraft } from '../../api/territoryProductRules';
import type { RangeLabels } from '../../composables/useRangeLabels';
import TerritoryRuleCard from './TerritoryRuleCard.vue';

defineProps<{
    kind: 'include' | 'exclude';
    drafts: RuleDraft[];
    numbers: Record<string, number>;
    labels: RangeLabels;
    validFrom: string;
    monthly?: boolean;
}>();
const emit = defineEmits<{ update: [draft: RuleDraft]; remove: [key: string]; add: [] }>();
const { t } = useI18n();
</script>

<template>
    <section class="rule-block" :class="`rule-block--${kind}`">
        <header class="rule-block__head">
            <h3 class="rule-block__title">
                {{ t(`territoryProduct.range.${monthly ? 'setBlocks' : 'blocks'}.${kind}`) }}
            </h3>
            <span class="rule-block__count">{{
                t('territoryProduct.range.ruleCount', { n: drafts.length })
            }}</span>
        </header>
        <template v-for="(draft, at) in drafts" :key="draft.key">
            <span v-if="at > 0" class="rule-block__or">{{ t('territoryProduct.range.or') }}</span>
            <TerritoryRuleCard
                :draft="draft"
                :labels="labels"
                :valid-from="validFrom"
                :monthly="monthly"
                :index="numbers[draft.key] ?? at"
                @update:draft="emit('update', $event)"
                @remove="emit('remove', draft.key)"
            />
        </template>
        <p v-if="!drafts.length" class="rule-block__empty">
            {{ t(`territoryProduct.range.blocks.${kind}Empty`) }}
        </p>
        <MvButton variant="secondary" native-type="button" @click="emit('add')">{{
            t(
                kind === 'include'
                    ? 'territoryProduct.range.addInclude'
                    : 'territoryProduct.range.addExclude',
            )
        }}</MvButton>
    </section>
</template>

<style scoped>
.rule-block {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color);
    border-inline-start-width: 4px;
    border-radius: var(--app-radius-md, 12px);
    min-width: 0;
}

.rule-block > button {
    align-self: flex-start;
}

.rule-block--include {
    border-inline-start-color: var(--el-color-success);
}

.rule-block--exclude {
    border-inline-start-color: var(--el-color-danger);
}

.rule-block__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
}

.rule-block__title {
    margin: 0;
    font-size: 16px;
}

.rule-block__count,
.rule-block__empty {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.rule-block__or {
    align-self: center;
    color: var(--app-text-grey);
    font-size: 11px;
    font-weight: 600;
}
</style>
