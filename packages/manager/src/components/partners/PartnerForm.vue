<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvPanel, MvSelect } from '@mivend/ui-kit';
import { usePartnerForm } from '../../composables/usePartnerForm';
import { PARTNER_STATUSES, type PartnerCardData } from '../../api/partners';

const props = defineProps<{ partner: PartnerCardData; canEdit: boolean }>();
const emit = defineEmits<{ saved: [id: string]; cancel: [] }>();
const { t } = useI18n();
const form = usePartnerForm(props.partner);

const statusOptions = computed(() =>
    PARTNER_STATUSES.map(value => ({ value, label: t(`partners.status.${value}`) })),
);

async function submit(): Promise<void> {
    const id = await form.submit();
    if (id) emit('saved', id);
}
</script>

<template>
    <MvPanel>
        <form class="partner-form" novalidate @submit.prevent="submit">
            <MvFormField
                :label="t('partners.list.columns.name')"
                required
                :error="form.nameMissing.value ? t('partners.errors.nameRequired') : undefined"
            >
                <MvInput v-model="form.name.value" :disabled="!canEdit" />
            </MvFormField>
            <MvFormField :label="t('partners.list.columns.status')">
                <MvSelect
                    v-model="form.status.value"
                    :options="statusOptions"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <MvNotice variant="info">{{ t('partners.form.requisitesHint') }}</MvNotice>
            <MvNotice v-if="form.submitError.value" variant="warning">{{
                t(form.submitError.value)
            }}</MvNotice>
            <div v-if="canEdit" class="partner-form__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('cancel')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="form.submitting.value">{{
                    t('partners.form.save')
                }}</MvButton>
            </div>
        </form>
    </MvPanel>
</template>

<style scoped>
.partner-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 640px;
}

.partner-form__picked {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0;
    color: var(--app-text-grey);
}

.partner-form__picked strong {
    color: inherit;
}

.partner-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
