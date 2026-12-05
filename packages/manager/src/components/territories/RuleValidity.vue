<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvDateField, MvInput } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { formatMonth, isMonth, lastMonthOfRule, ruleEndAfterMonth } from '../../utils/salesMonths';

// `monthly`: the rule is picked by its last month, the value stays the first day after it.
defineProps<{ modelValue: string; monthly?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const { t } = useI18n();
const editing = ref(false);

function pickMonth(month: string): void {
    if (!isMonth(month)) return;
    emit('update:modelValue', ruleEndAfterMonth(month));
    editing.value = false;
}
</script>

<template>
    <span class="rule-validity">
        <span v-if="editing" class="rule-validity__caption">{{
            t(`territoryProduct.range.${monthly ? 'lastMonthOptional' : 'endDateOptional'}`)
        }}</span>
        <MvInput
            v-if="editing && monthly"
            type="month"
            size="sm"
            :aria-label="t('territoryProduct.range.lastMonthOptional')"
            :model-value="modelValue ? lastMonthOfRule(modelValue) : ''"
            @update:model-value="pickMonth(String($event))"
        />
        <MvDateField
            v-else-if="editing"
            :model-value="modelValue"
            @update:model-value="
                emit('update:modelValue', $event);
                editing = false;
            "
        />
        <button v-else type="button" class="rule-validity__label" @click="editing = true">
            {{
                !modelValue
                    ? t('territoryProduct.range.noEnd')
                    : monthly
                      ? t('territoryProduct.range.throughMonth', {
                            month: formatMonth(lastMonthOfRule(modelValue)),
                        })
                      : t('territoryProduct.range.endsOn', { day: formatDate(modelValue) })
            }}
        </button>
        <button
            v-if="modelValue && !editing"
            type="button"
            class="rule-validity__clear"
            :aria-label="t('territoryProduct.range.clearEnd')"
            :title="t('territoryProduct.range.clearEnd')"
            @click="emit('update:modelValue', '')"
        >
            ×
        </button>
    </span>
</template>

<style scoped>
.rule-validity {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 4px 8px;
}

.rule-validity__caption {
    color: var(--app-text-grey);
    font-size: 12px;
}

.rule-validity__label,
.rule-validity__clear {
    border: none;
    background: transparent;
    cursor: pointer;
    color: var(--app-text-grey);
    font: inherit;
    font-size: 13px;
}

.rule-validity__label {
    text-decoration: underline dotted;
}
</style>
