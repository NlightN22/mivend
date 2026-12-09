<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput } from '@mivend/ui-kit';
import { useCounterpartySearch } from '../../composables/useCounterpartySearch';
import type { CustomerListItem } from '../../api/customers';

defineProps<{ label: string; actionLabel: string; error?: string }>();
const emit = defineEmits<{ pick: [counterparty: CustomerListItem] }>();
const { t } = useI18n();
const state = useCounterpartySearch();

function pick(counterparty: CustomerListItem): void {
    emit('pick', counterparty);
    state.clear();
}
</script>

<template>
    <div class="cp-picker">
        <MvFormField :label="label" :error="error">
            <MvInput
                v-model="state.term.value"
                :placeholder="t('partners.counterparties.addPlaceholder')"
                @update:model-value="state.search"
            />
        </MvFormField>
        <ul class="cp-picker__list">
            <li v-for="c in state.candidates.value" :key="c.id" class="cp-picker__row">
                <span class="cp-picker__name">{{ c.shortName }}</span>
                <span class="cp-picker__meta">{{ c.inn || '—' }}</span>
                <MvButton native-type="button" @click="pick(c)">{{ actionLabel }}</MvButton>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.cp-picker__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.cp-picker__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.cp-picker__name {
    flex: 1 1 220px;
    font-weight: 600;
}

.cp-picker__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
