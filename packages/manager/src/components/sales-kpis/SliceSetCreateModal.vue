<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { useCreateSliceSet } from '../../composables/useCreateSliceSet';
import { SLICE_DIMENSIONS } from '../../api/salesSlices';

const emit = defineEmits<{ close: []; created: [code: string] }>();
const { t } = useI18n();
const form = useCreateSliceSet();

const dimensionOptions = computed(() => [
    { value: '', label: t('salesKpis.sets.form.dimensionPlaceholder') },
    ...SLICE_DIMENSIONS.map(value => ({ value, label: t(`salesKpis.dimension.${value}`) })),
]);
const message = (key: string | null): string | undefined =>
    key ? t(`salesKpis.sets.form.errors.${key}`) : undefined;

async function submit(): Promise<void> {
    const code = await form.submit();
    if (code) emit('created', code);
}
</script>

<template>
    <MvModal :title="t('salesKpis.sets.form.title')" @close="emit('close')">
        <form class="slice-set-form" novalidate @submit.prevent="submit">
            <MvFormField
                :label="t('salesKpis.sets.form.code')"
                required
                :error="message(form.errors.value.code)"
            >
                <MvInput
                    v-model="form.code.value"
                    :error="!!form.errors.value.code"
                    :maxlength="40"
                    :placeholder="t('salesKpis.sets.form.codePlaceholder')"
                />
            </MvFormField>
            <MvFormField
                :label="t('salesKpis.sets.form.name')"
                required
                :error="message(form.errors.value.name)"
            >
                <MvInput v-model="form.name.value" :error="!!form.errors.value.name" />
            </MvFormField>
            <MvFormField
                :label="t('salesKpis.sets.form.dimension')"
                required
                :error="message(form.errors.value.dimension)"
            >
                <MvSelect v-model="form.dimension.value" :options="dimensionOptions" />
            </MvFormField>
            <MvNotice v-if="form.failed.value" variant="warning">{{
                t('salesKpis.sets.form.failed')
            }}</MvNotice>
            <div class="slice-set-form__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="form.submitting.value">{{
                    t('salesKpis.sets.form.submit')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.slice-set-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
}
.slice-set-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
