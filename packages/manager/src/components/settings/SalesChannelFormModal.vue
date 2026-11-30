<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice } from '@mivend/ui-kit';
import type { SalesChannel } from '../../api/salesChannels';
import { CHANNEL_NAME_MAX, useSalesChannelForm } from '../../composables/useSalesChannelForm';

const props = defineProps<{ channel: SalesChannel | null }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const { t } = useI18n();
const form = useSalesChannelForm(props.channel);

async function submit(): Promise<void> {
    if (await form.submit()) emit('saved');
}
</script>

<template>
    <MvModal
        :title="t(channel ? 'salesChannels.form.renameTitle' : 'salesChannels.form.createTitle')"
        @close="emit('close')"
    >
        <form class="channel-form" novalidate @submit.prevent="submit">
            <MvFormField
                :label="t('salesChannels.columns.name')"
                required
                :error="form.error.value ? t('salesChannels.form.nameRequired') : undefined"
            >
                <MvInput
                    v-model="form.name.value"
                    :error="!!form.error.value"
                    :maxlength="CHANNEL_NAME_MAX"
                />
            </MvFormField>
            <MvNotice v-if="form.failed.value" variant="warning">{{
                t('salesChannels.form.failed')
            }}</MvNotice>
            <div class="channel-form__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="form.submitting.value">{{
                    t('salesChannels.form.submit')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.channel-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
}
.channel-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
