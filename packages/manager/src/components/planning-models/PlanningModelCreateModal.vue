<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import { useCreatePlanningModel } from '../../composables/useCreatePlanningModel';
import { dimensionLabel, kindLabel } from '../../utils/planningModelLabels';

const emit = defineEmits<{ close: []; created: [id: string] }>();
const { t } = useI18n();
const form = useCreatePlanningModel();

const kindOptions = computed(() => [
    { value: '', label: t('planningModels.form.kindPlaceholder') },
    ...form.kinds.value.map(k => ({ value: k.code, label: kindLabel(k.code, k.name) })),
]);

async function submit(): Promise<void> {
    const model = await form.submit();
    if (model) emit('created', model.id);
}
</script>

<template>
    <MvModal :title="t('planningModels.form.title')" @close="emit('close')">
        <form class="model-form" novalidate @submit.prevent="submit">
            <MvNotice v-if="form.kindsFailed.value" variant="warning">{{
                t('planningModels.form.kindsFailed')
            }}</MvNotice>
            <MvFormField
                :label="t('planningModels.form.kind')"
                required
                :error="form.errors.value.kind ? t('planningModels.form.kindRequired') : undefined"
            >
                <MvSelect v-model="form.kindCode.value" :options="kindOptions" />
            </MvFormField>
            <MvFormField
                :label="t('planningModels.form.name')"
                required
                :error="form.errors.value.name ? t('planningModels.form.nameRequired') : undefined"
            >
                <MvInput v-model="form.name.value" :error="form.errors.value.name" />
            </MvFormField>
            <MvFormField v-if="form.allowed.value.length" :label="t('planningModels.form.keys')">
                <p class="model-form__hint">{{ t('planningModels.form.keysHint') }}</p>
                <ul class="model-form__keys">
                    <li v-for="d in form.allowed.value" :key="d.dimension">
                        <MvCheckbox
                            :model-value="form.isChosen(d)"
                            :disabled="form.isLocked(d)"
                            :label="
                                dimensionLabel(d.dimension, d.name) +
                                (d.isPeriod
                                    ? ` · ${t('planningModels.dimensionRole.period')}`
                                    : d.required
                                      ? ` · ${t('planningModels.dimensionRole.required')}`
                                      : '')
                            "
                            @update:model-value="form.toggle(d, $event)"
                        />
                    </li>
                </ul>
            </MvFormField>
            <MvNotice v-if="form.failed.value" variant="warning">{{
                t('planningModels.form.failed')
            }}</MvNotice>
            <div class="model-form__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="form.submitting.value">{{
                    t('planningModels.form.submit')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.model-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
}
.model-form__hint {
    margin: 0 0 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
.model-form__keys {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.model-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
