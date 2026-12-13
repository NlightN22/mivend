<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import { lifecycleErrorKey, lifecycleReasonKey, recordLifecycle } from '../../api/partnerLifecycle';

const props = defineProps<{ transitionId: string; reasons: string[] }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const { t } = useI18n();
const reason = ref('');
const action = ref('');
const comment = ref('');
const followUp = ref('');
const saving = ref(false);
const error = ref('');

async function submit(): Promise<void> {
    saving.value = true;
    error.value = '';
    try {
        await recordLifecycle({
            transitionId: props.transitionId,
            reasonCode: reason.value,
            actionText: action.value.trim() || null,
            comment: comment.value.trim() || null,
            followUpOn: followUp.value || null,
        });
        emit('saved');
    } catch (e) {
        error.value = lifecycleErrorKey(e);
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :title="t('partners.lifecycle.dialog.title')"
        :close-label="t('partners.structure.close')"
        @close="emit('close')"
    >
        <form class="lifecycle-dialog" novalidate @submit.prevent="submit">
            <MvFormField :label="t('partners.lifecycle.dialog.reason')">
                <MvSelect
                    v-model="reason"
                    :options="[
                        { value: '', label: t('partners.lifecycle.dialog.chooseReason') },
                        ...reasons.map(code => ({
                            value: code,
                            label: t(lifecycleReasonKey(code)),
                        })),
                    ]"
                />
            </MvFormField>
            <MvFormField :label="t('partners.lifecycle.dialog.action')">
                <MvInput v-model="action" />
            </MvFormField>
            <MvFormField :label="t('partners.lifecycle.dialog.comment')">
                <MvInput v-model="comment" />
            </MvFormField>
            <MvFormField :label="t('partners.lifecycle.dialog.followUp')">
                <MvDateField v-model="followUp" />
            </MvFormField>
            <MvNotice v-if="error" variant="warning">{{ t(error) }}</MvNotice>
            <div class="lifecycle-dialog__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :disabled="!reason" :loading="saving">{{
                    t('partners.lifecycle.dialog.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.lifecycle-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.lifecycle-dialog__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
