<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvFormField, MvInput, MvModal, MvNotice } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useAddTerritoryMembers } from '../../composables/useAddTerritoryMembers';

const props = defineProps<{ territoryId: string; territoryType: string }>();
const emit = defineEmits<{ close: []; added: [] }>();
const { t } = useI18n();
const form = useAddTerritoryMembers(toRef(props, 'territoryId'), props.territoryType === 'product');

async function submit(): Promise<void> {
    if (await form.submit()) emit('added');
}
</script>

<template>
    <MvModal
        :title="t('territories.add.title')"
        :close-label="t('territories.closeDialog')"
        @close="emit('close')"
    >
        <form class="territory-add" novalidate @submit.prevent="submit">
            <MvFormField :label="t('territories.add.search')">
                <MvInput
                    v-model="form.search.term.value"
                    :placeholder="t('territories.add.searchPlaceholder')"
                />
            </MvFormField>
            <ul class="territory-add__list">
                <li v-for="customer in form.search.results.value" :key="customer.id">
                    <MvCheckbox
                        :model-value="form.picked.value.has(customer.id)"
                        :label="customer.shortName"
                        @update:model-value="form.toggle(customer)"
                    />
                </li>
                <li
                    v-if="
                        form.search.term.value.trim() &&
                        !form.search.loading.value &&
                        !form.search.results.value.length
                    "
                    class="territory-add__empty"
                >
                    {{ t('territories.add.noResults') }}
                </li>
            </ul>
            <p class="territory-add__count">
                {{ t('territories.add.picked', { n: form.picked.value.size }) }}
            </p>
            <MvNotice v-if="territoryType !== 'product'" variant="info">{{
                t('territories.effective.membersToday')
            }}</MvNotice>
            <MvNotice v-else-if="form.startsOn.value" variant="info">{{
                t('territories.effective.nextPeriod', { date: formatDate(form.startsOn.value) })
            }}</MvNotice>
            <MvNotice v-if="form.saveFailed.value" variant="warning">
                {{ t('territories.add.failed') }}
                <span v-if="form.saveMessage.value" class="territory-add__detail">{{
                    form.saveMessage.value
                }}</span>
            </MvNotice>
            <div class="territory-add__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :loading="form.saving.value"
                    :disabled="form.picked.value.size === 0"
                    >{{ t('territories.add.submit') }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.territory-add {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.territory-add__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 240px;
    overflow-y: auto;
}

.territory-add__empty,
.territory-add__count {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.territory-add__detail {
    display: block;
    font-size: 12px;
}

.territory-add__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
