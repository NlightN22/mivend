<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice } from '@mivend/ui-kit';
import type { OrganizationContractFacts } from '../../api/organizationFacts';

const props = defineProps<{
    title: string;
    initial: OrganizationContractFacts;
    save: (facts: { signerBasis: string; email: string }) => Promise<OrganizationContractFacts>;
}>();
const emit = defineEmits<{ close: []; saved: [facts: OrganizationContractFacts] }>();
const { t } = useI18n();

const basis = ref(props.initial.signerBasis ?? '');
const email = ref(props.initial.email ?? '');
const saving = ref(false);
const failed = ref(false);

async function submit(): Promise<void> {
    saving.value = true;
    failed.value = false;
    try {
        emit(
            'saved',
            await props.save({ signerBasis: basis.value.trim(), email: email.value.trim() }),
        );
    } catch {
        failed.value = true;
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :close-label="t('settingsAccess.organizations.facts.close')"
        :title="title"
        @close="emit('close')"
    >
        <form class="facts-form" @submit.prevent="submit">
            <MvNotice variant="info">{{ t('settingsAccess.organizations.facts.hint') }}</MvNotice>
            <MvFormField :label="t('settingsAccess.organizations.facts.basis')">
                <MvInput v-model="basis" :maxlength="500" data-testid="facts-basis-input" />
            </MvFormField>
            <MvFormField :label="t('settingsAccess.organizations.facts.email')">
                <MvInput v-model="email" :maxlength="200" data-testid="facts-email-input" />
            </MvFormField>
            <MvNotice v-if="failed" variant="error" data-testid="facts-failed">{{
                t('settingsAccess.organizations.facts.failed')
            }}</MvNotice>
            <div class="facts-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('settingsAccess.organizations.facts.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="saving" data-testid="facts-save">{{
                    t('settingsAccess.organizations.facts.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.facts-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.facts-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
