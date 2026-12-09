<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvPanel, MvSelect } from '@mivend/ui-kit';
import { usePartnerForm } from '../../composables/usePartnerForm';
import CounterpartyPicker from './CounterpartyPicker.vue';
import type { PartnerCardData } from '../../api/partners';

const props = defineProps<{ partner: PartnerCardData | null; canEdit: boolean }>();
const emit = defineEmits<{ saved: [id: string]; cancel: [] }>();
const { t } = useI18n();
const form = usePartnerForm(props.partner);

const priceTypeOptions = computed(() => [
    { value: '', label: t('partners.form.noPriceType') },
    ...form.priceTypes.value,
]);

async function submit(): Promise<void> {
    const id = await form.submit();
    if (id) emit('saved', id);
}
</script>

<template>
    <MvPanel>
        <form class="partner-form" novalidate @submit.prevent="submit">
            <template v-if="!partner">
                <MvFormField
                    v-if="form.counterparty.value"
                    :label="t('partners.form.counterparty')"
                    required
                >
                    <p class="partner-form__picked">
                        <strong>{{ form.counterparty.value.shortName }}</strong>
                        <span>
                            {{ t('partners.counterparties.inn') }}
                            {{ form.counterparty.value.inn || '—' }}
                        </span>
                    </p>
                </MvFormField>
                <CounterpartyPicker
                    :label="
                        form.counterparty.value
                            ? t('partners.form.changeCounterparty')
                            : t('partners.form.counterparty')
                    "
                    :action-label="t('partners.form.choose')"
                    :error="
                        form.counterpartyMissing.value
                            ? t('partners.errors.counterpartyRequired')
                            : undefined
                    "
                    @pick="form.pickCounterparty"
                />
            </template>
            <MvFormField
                :label="t('partners.list.columns.name')"
                required
                :error="form.nameMissing.value ? t('partners.errors.nameRequired') : undefined"
            >
                <MvInput v-model="form.name.value" :disabled="!canEdit" />
            </MvFormField>
            <MvFormField :label="t('partners.list.columns.responsible')">
                <MvSelect
                    v-model="form.responsibleId.value"
                    :options="form.people.value"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <MvFormField :label="t('partners.list.columns.segment')">
                <MvInput v-model="form.segment.value" :disabled="!canEdit" />
            </MvFormField>
            <MvFormField :label="t('partners.list.columns.relationshipType')">
                <MvInput v-model="form.relationshipType.value" :disabled="!canEdit" />
            </MvFormField>
            <MvFormField :label="t('partners.form.defaultPriceType')">
                <MvSelect
                    v-model="form.defaultPriceType.value"
                    :options="priceTypeOptions"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <MvNotice v-if="partner" variant="info">{{
                t('partners.form.requisitesHint')
            }}</MvNotice>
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
