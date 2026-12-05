<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvActionMenu, MvNotice } from '@mivend/ui-kit';
import { CONDITION_KINDS, draftIssue, type RuleDraft } from '../../api/territoryProductRules';
import {
    addCondition,
    availableKinds,
    removeCondition,
    ruleSummary,
    shownKinds,
    toggleCollapsed,
} from '../../api/territoryRuleModel';
import type { RangeLabels } from '../../composables/useRangeLabels';
import RuleValidity from './RuleValidity.vue';
import TerritoryRuleCondition from './TerritoryRuleCondition.vue';

const props = defineProps<{
    draft: RuleDraft;
    labels: RangeLabels;
    validFrom: string;
    index: number;
    // A transfer selection has no end day.
    noValidity?: boolean;
    // Rules of a product set start and end by whole months.
    monthly?: boolean;
}>();
const emit = defineEmits<{ 'update:draft': [value: RuleDraft]; remove: [] }>();
const { t } = useI18n();

const shown = computed(() => shownKinds(props.draft));
const addItems = computed(() =>
    availableKinds(props.draft).map(kind => ({
        key: kind,
        label: t(`territoryProduct.range.kinds.${kind}`),
    })),
);
const summary = computed(
    () =>
        ruleSummary(
            props.draft,
            {
                ...props.labels.names,
                valueName: props.labels.valueName,
                yes: t('territoryProduct.range.characteristic.yes'),
                no: t('territoryProduct.range.characteristic.no'),
            },
            Object.fromEntries(
                CONDITION_KINDS.map(k => [k, t(`territoryProduct.range.kinds.${k}`)]),
            ) as Record<(typeof CONDITION_KINDS)[number], string>,
            n => t('territoryProduct.range.moreNames', { n }),
        ) || t('territoryProduct.range.noConditions'),
);
const issue = computed(() => draftIssue(props.draft, props.validFrom));
const patch = (change: Partial<RuleDraft>): void =>
    emit('update:draft', { ...props.draft, ...change });
const pickAction = (key: string): void => {
    if (key === 'remove') emit('remove');
};
</script>

<template>
    <article class="rule-card" :class="{ 'rule-card--collapsed': draft.collapsed }">
        <header class="rule-card__head">
            <button
                type="button"
                class="rule-card__toggle"
                :aria-expanded="!draft.collapsed"
                :aria-label="
                    t(
                        draft.collapsed
                            ? 'territoryProduct.range.expand'
                            : 'territoryProduct.range.collapse',
                    )
                "
                @click="emit('update:draft', toggleCollapsed(draft))"
            >
                {{ draft.collapsed ? '▸' : '▾' }}
            </button>
            <span class="rule-card__title">{{
                t('territoryProduct.range.ruleTitle', { n: index + 1 })
            }}</span>
            <span v-if="draft.collapsed" class="rule-card__summary" :title="summary">{{
                summary
            }}</span>
            <RuleValidity
                v-if="!noValidity"
                class="rule-card__validity"
                :model-value="draft.validTo"
                :monthly="monthly"
                @update:model-value="patch({ validTo: $event })"
            />
            <MvActionMenu
                :class="{ 'rule-card__menu--end': noValidity }"
                :items="[
                    { key: 'remove', label: t('territoryProduct.range.removeRule'), danger: true },
                ]"
                :label="t('territoryProduct.range.ruleActions')"
                @select="pickAction"
            />
        </header>
        <div v-if="!draft.collapsed" class="rule-card__body">
            <template v-for="(kind, at) in shown" :key="kind">
                <span v-if="at > 0" class="rule-card__and">{{
                    t('territoryProduct.range.and')
                }}</span>
                <TerritoryRuleCondition
                    :kind="kind"
                    :draft="draft"
                    :labels="labels"
                    @patch="patch"
                    @remove="emit('update:draft', removeCondition(draft, kind))"
                />
            </template>
            <MvNotice v-if="issue === 'tooManyProducts'" variant="warning">{{
                t('territoryProduct.range.tooManyProducts', { n: 500 })
            }}</MvNotice>
            <p v-if="issue === 'periodInvalid'" class="rule-card__error">
                {{ t('territoryProduct.range.periodInvalid') }}
            </p>
            <p v-if="issue === 'empty' && !shown.length" class="rule-card__hint">
                {{ t('territoryProduct.range.empty') }}
            </p>
            <MvActionMenu
                v-if="addItems.length"
                :items="addItems"
                :label="t('territoryProduct.range.addCondition')"
                @select="
                    emit(
                        'update:draft',
                        addCondition(draft, $event as (typeof CONDITION_KINDS)[number]),
                    )
                "
            >
                <span class="rule-card__add">+ {{ t('territoryProduct.range.addCondition') }}</span>
            </MvActionMenu>
        </div>
    </article>
</template>

<style scoped>
.rule-card {
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--app-surface);
    min-width: 0;
}

.rule-card__head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
}

.rule-card__toggle {
    border: none;
    background: transparent;
    cursor: pointer;
    color: var(--app-text-grey);
    font-size: 14px;
}

.rule-card__title {
    font-weight: 600;
    font-size: 14px;
}

.rule-card__summary {
    flex: 1 1 200px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--app-text-body2);
    font-size: 13px;
}

.rule-card__menu--end,
.rule-card__validity {
    margin-inline-start: auto;
}

.rule-card__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 4px 14px 14px;
    min-width: 0;
}

.rule-card__and {
    align-self: flex-start;
    padding: 0 8px;
    border-radius: 999px;
    background: var(--el-fill-color-light);
    color: var(--app-text-grey);
    font-size: 11px;
    font-weight: 600;
}

.rule-card__add {
    padding: 0 4px;
    color: var(--app-text-body2);
    font-size: 13px;
}

.rule-card__hint,
.rule-card__error {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rule-card__error {
    color: var(--el-color-danger);
}
</style>
