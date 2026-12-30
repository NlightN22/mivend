<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice } from '@mivend/ui-kit';

const props = defineProps<{
    title: string;
    initial: string | null;
    save: (edoId: string) => Promise<string | null>;
}>();
const emit = defineEmits<{ close: []; saved: [edoId: string | null] }>();
const { t } = useI18n();

const value = ref(props.initial ?? '');
const saving = ref(false);
const failed = ref(false);

async function submit(): Promise<void> {
    saving.value = true;
    failed.value = false;
    try {
        emit('saved', await props.save(value.value.trim()));
    } catch {
        failed.value = true;
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal :close-label="t('contracts.legal.edo.close')" :title="title" @close="emit('close')">
        <form class="edo-form" @submit.prevent="submit">
            <MvFormField :label="t('contracts.legal.edo.label')">
                <MvInput v-model="value" :maxlength="200" data-testid="edo-id-input" />
            </MvFormField>
            <MvNotice v-if="failed" variant="error" data-testid="edo-id-failed">{{
                t('contracts.legal.edo.failed')
            }}</MvNotice>
            <div class="edo-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('contracts.legal.edo.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="saving" data-testid="edo-id-save">{{
                    t('contracts.legal.edo.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.edo-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.edo-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
