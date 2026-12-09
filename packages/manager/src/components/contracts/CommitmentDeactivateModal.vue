<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice } from '@mivend/ui-kit';
import { AdminApiError } from '../../api/client';
import { deactivateCommitment, type CommitmentView } from '../../api/contractCommitments';

const props = defineProps<{ commitment: CommitmentView }>();
const emit = defineEmits<{ close: []; done: [] }>();
const { t } = useI18n();
const reason = ref('');
const saving = ref(false);
const failure = ref('');
const missing = ref(false);

async function confirm(): Promise<void> {
    missing.value = !reason.value.trim();
    if (missing.value) return;
    saving.value = true;
    try {
        await deactivateCommitment(props.commitment.id, reason.value.trim());
        emit('done');
    } catch (e) {
        failure.value =
            e instanceof AdminApiError ? e.message : t('contracts.commitments.form.saveFailed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :close-label="t('contracts.card.close')"
        :title="t('contracts.commitments.deactivateTitle', { number: commitment.number })"
        @close="emit('close')"
    >
        <div class="deactivate">
            <MvFormField
                :label="t('contracts.commitments.form.reason')"
                :error="missing ? t('contracts.commitments.form.reasonRequired') : undefined"
                required
            >
                <MvInput v-model="reason" />
            </MvFormField>
            <MvNotice v-if="failure" variant="error">{{ failure }}</MvNotice>
            <div class="deactivate__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('contracts.commitments.form.cancel')
                }}</MvButton>
                <MvButton :loading="saving" @click="confirm">{{
                    t('contracts.commitments.deactivateConfirm')
                }}</MvButton>
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.deactivate {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.deactivate__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
