<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput } from '@mivend/ui-kit';
import { usePartnerSearch } from '../../composables/usePartnerSearch';
import type { PartnerRef } from '../../composables/usePartnerStructureDialog';

const props = defineProps<{ label: string; excludeId: string; modelValue: PartnerRef | null }>();
const emit = defineEmits<{ 'update:modelValue': [partner: PartnerRef | null] }>();
const { t } = useI18n();
const state = usePartnerSearch(props.excludeId);

function pick(partner: PartnerRef): void {
    emit('update:modelValue', partner);
    state.clear();
}
</script>

<template>
    <div class="partner-picker">
        <MvFormField :label="label">
            <p v-if="modelValue" class="partner-picker__chosen">
                {{ modelValue.name }}
                <MvButton
                    variant="secondary"
                    native-type="button"
                    @click="emit('update:modelValue', null)"
                    >{{ t('partners.structure.changeTarget') }}</MvButton
                >
            </p>
            <MvInput
                v-else
                v-model="state.term.value"
                :placeholder="t('partners.structure.targetPlaceholder')"
                @update:model-value="state.search"
            />
        </MvFormField>
        <ul v-if="!modelValue" class="partner-picker__list">
            <li v-for="p in state.candidates.value" :key="p.id" class="partner-picker__row">
                <span class="partner-picker__name">{{ p.name }}</span>
                <span class="partner-picker__meta">{{ p.number }}</span>
                <MvButton native-type="button" @click="pick({ id: p.id, name: p.name })">{{
                    t('partners.structure.choose')
                }}</MvButton>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.partner-picker__chosen {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0;
    font-weight: 600;
}

.partner-picker__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.partner-picker__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.partner-picker__name {
    flex: 1 1 200px;
    font-weight: 600;
}

.partner-picker__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
