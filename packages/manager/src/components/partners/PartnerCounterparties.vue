<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvPanel } from '@mivend/ui-kit';
import { usePartnerCounterparties } from '../../composables/usePartnerCounterparties';

const props = defineProps<{ partnerId: string; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const state = usePartnerCounterparties(toRef(props, 'partnerId'));

async function add(id: string): Promise<void> {
    if (await state.link(id)) {
        state.term.value = '';
        state.candidates.value = [];
        emit('changed');
    }
}
async function remove(id: string): Promise<void> {
    if (await state.unlink(id)) emit('changed');
}
</script>

<template>
    <MvPanel>
        <h2 class="partner-cp__title">
            {{ t('partners.counterparties.title', { n: state.totalItems.value }) }}
        </h2>
        <MvNotice v-if="state.error.value" variant="warning">{{ t(state.error.value) }}</MvNotice>
        <p v-if="!state.loading.value && !state.items.value.length" class="partner-cp__empty">
            {{ t('partners.counterparties.empty') }}
        </p>
        <ul class="partner-cp__list">
            <li v-for="c in state.items.value" :key="c.counterpartyId" class="partner-cp__row">
                <RouterLink :to="`/customers/${c.counterpartyId}`" class="partner-cp__name">{{
                    c.name
                }}</RouterLink>
                <span class="partner-cp__meta">
                    {{ t('partners.counterparties.inn') }} {{ c.inn || '—' }} ·
                    {{ t('partners.counterparties.kpp') }} {{ c.kpp || '—' }} ·
                    {{ t('partners.counterparties.since', { date: c.validFrom }) }}
                </span>
                <MvButton v-if="canEdit" variant="secondary" @click="remove(c.counterpartyId)">{{
                    t('partners.counterparties.remove')
                }}</MvButton>
            </li>
        </ul>
        <div v-if="canEdit" class="partner-cp__add">
            <MvFormField :label="t('partners.counterparties.addLabel')">
                <MvInput
                    v-model="state.term.value"
                    :placeholder="t('partners.counterparties.addPlaceholder')"
                    @update:model-value="state.search"
                />
            </MvFormField>
            <ul class="partner-cp__list">
                <li v-for="c in state.candidates.value" :key="c.id" class="partner-cp__row">
                    <span class="partner-cp__name">{{ c.shortName }}</span>
                    <span class="partner-cp__meta">{{ c.inn || '—' }}</span>
                    <MvButton @click="add(c.id)">{{ t('partners.counterparties.add') }}</MvButton>
                </li>
            </ul>
        </div>
    </MvPanel>
</template>

<style scoped>
.partner-cp__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-cp__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.partner-cp__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.partner-cp__name {
    flex: 1 1 220px;
    font-weight: 600;
}

a.partner-cp__name {
    color: var(--el-color-primary);
    text-decoration: none;
}

a.partner-cp__name:hover,
a.partner-cp__name:focus-visible {
    text-decoration: underline;
}

.partner-cp__meta,
.partner-cp__empty {
    color: var(--app-text-grey);
    font-size: 13px;
}

.partner-cp__add {
    margin-top: 16px;
}
</style>
