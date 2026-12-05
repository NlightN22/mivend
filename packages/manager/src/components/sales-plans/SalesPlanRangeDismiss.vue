<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice } from '@mivend/ui-kit';
import { useRangeDismissal } from '../../composables/useRangeDismissal';

const MAX_COMMENT = 2000;

const props = defineProps<{ planId: string; changeId: string; text: string }>();
const emit = defineEmits<{ dismissed: [] }>();

const { t } = useI18n();
const { sending, errorKey, dismiss, reset } = useRangeDismissal();
const open = ref(false);
const comment = ref('');
const missing = computed(() => comment.value.trim() === '');

function close(): void {
    open.value = false;
    // A change answered by someone else meanwhile leaves the list once the message is read.
    if (errorKey.value === 'notPending') emit('dismissed');
    reset();
}

async function confirm(): Promise<void> {
    if (missing.value) return;
    if (!(await dismiss(props.planId, props.changeId, comment.value.trim()))) return;
    open.value = false;
    comment.value = '';
    emit('dismissed');
}
</script>

<template>
    <div>
        <MvButton variant="secondary" @click="open = true">{{
            t('salesPlans.rangeChanges.dismiss.action')
        }}</MvButton>
        <MvModal v-if="open" :title="t('salesPlans.rangeChanges.dismiss.title')" @close="close">
            <p>{{ text }}</p>
            <p>{{ t('salesPlans.rangeChanges.dismiss.note') }}</p>
            <MvFormField :label="t('salesPlans.rangeChanges.dismiss.comment')" required>
                <textarea
                    v-model="comment"
                    class="range-dismiss__comment"
                    rows="4"
                    :maxlength="MAX_COMMENT"
                    :aria-label="t('salesPlans.rangeChanges.dismiss.comment')"
                />
            </MvFormField>
            <p v-if="missing">{{ t('salesPlans.rangeChanges.dismiss.commentRequired') }}</p>
            <MvNotice v-if="errorKey" variant="warning">{{
                t(`salesPlans.rangeChanges.dismiss.${errorKey}`)
            }}</MvNotice>
            <div class="range-dismiss__actions">
                <MvButton variant="secondary" @click="close">{{ t('common.cancel') }}</MvButton>
                <MvButton
                    :disabled="missing || errorKey === 'notPending'"
                    :loading="sending"
                    @click="confirm"
                    >{{ t('salesPlans.rangeChanges.dismiss.confirm') }}</MvButton
                >
            </div>
        </MvModal>
    </div>
</template>

<style scoped>
.range-dismiss__comment {
    width: 100%;
    box-sizing: border-box;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 10px 12px;
    font-family: inherit;
    font-size: 14px;
    color: var(--el-text-color-primary);
    background: var(--el-bg-color);
}
.range-dismiss__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
}
</style>
