<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useTerritoryTransferDialog } from '../../composables/useTerritoryTransferDialog';

const props = defineProps<{ territoryId: string; channelId: string; counterpartyIds: string[] }>();
const emit = defineEmits<{ close: []; done: [] }>();
const { t } = useI18n();
const form = useTerritoryTransferDialog(
    { id: props.territoryId, channelId: props.channelId },
    props.counterpartyIds,
);
const targetOptions = computed(() => [
    { value: '', label: t('territories.transfer.targetPlaceholder') },
    ...form.targets.value,
]);
const headName = computed(() => {
    const preview = form.preview.value;
    return preview?.receivingHeadName || `#${preview?.receivingHeadAdministratorId}`;
});

async function submit(): Promise<void> {
    if (await form.submit()) emit('done');
}
</script>

<template>
    <MvModal
        :title="t('territories.transfer.title')"
        :close-label="t('territories.closeDialog')"
        @close="emit('close')"
    >
        <form class="territory-transfer" novalidate @submit.prevent="submit">
            <p>{{ t('territories.transfer.hint', { n: counterpartyIds.length }) }}</p>
            <MvFormField :label="t('territories.transfer.target')">
                <MvSelect v-model="form.targetId.value" :options="targetOptions" />
            </MvFormField>
            <MvFormField :label="t('territories.transfer.reason')">
                <MvInput v-model="form.reason.value" />
            </MvFormField>
            <MvNotice v-if="form.preview.value" variant="info">
                <p class="territory-transfer__line">
                    {{
                        t('territories.effective.nextPeriod', {
                            date: formatDate(form.preview.value.effectiveDate),
                        })
                    }}
                </p>
                <p class="territory-transfer__line">
                    {{ t('territories.transfer.approval', { head: headName }) }}
                </p>
            </MvNotice>
            <MvNotice v-if="form.failed.value" variant="warning">{{
                t('territories.transfer.failed')
            }}</MvNotice>
            <div class="territory-transfer__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :loading="form.saving.value"
                    :disabled="!form.canSubmit.value"
                    >{{ t('territories.transfer.confirm') }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.territory-transfer {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.territory-transfer__line {
    margin: 0;
}

.territory-transfer__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
