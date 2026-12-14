<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput } from '@mivend/ui-kit';
import { usePartnerSearch } from '../../composables/usePartnerSearch';

export interface PickedPartner {
    id: string;
    uuid: string;
    name: string;
}

defineProps<{ modelValue: PickedPartner | null }>();
const emit = defineEmits<{ 'update:modelValue': [partner: PickedPartner | null] }>();
const { t } = useI18n();
const state = usePartnerSearch('');

function pick(partner: PickedPartner): void {
    emit('update:modelValue', partner);
    state.clear();
}
</script>

<template>
    <div class="rebate-partner-picker" data-testid="rebate-partner-picker">
        <MvFormField :label="t('commercialTerms.rebates.create.partner')">
            <p v-if="modelValue" class="rebate-partner-picker__chosen">
                {{ modelValue.name }}
                <MvButton
                    variant="secondary"
                    native-type="button"
                    @click="emit('update:modelValue', null)"
                    >{{ t('commercialTerms.rebates.create.change') }}</MvButton
                >
            </p>
            <MvInput
                v-else
                v-model="state.term.value"
                :placeholder="t('commercialTerms.rebates.create.placeholder')"
                @update:model-value="state.search"
            />
        </MvFormField>
        <ul v-if="!modelValue" class="rebate-partner-picker__list">
            <li v-for="p in state.candidates.value" :key="p.id" class="rebate-partner-picker__row">
                <span class="rebate-partner-picker__name">{{ p.name }}</span>
                <span class="rebate-partner-picker__meta">{{ p.number }}</span>
                <MvButton
                    native-type="button"
                    @click="pick({ id: p.id, uuid: p.uuid, name: p.name })"
                    >{{ t('commercialTerms.rebates.create.choose') }}</MvButton
                >
            </li>
        </ul>
    </div>
</template>

<style scoped>
.rebate-partner-picker__chosen {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0;
    font-weight: 600;
}

.rebate-partner-picker__list {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
}

.rebate-partner-picker__row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 0;
}

.rebate-partner-picker__name {
    flex: 1;
}

.rebate-partner-picker__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
