<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice } from '@mivend/ui-kit';
import { fetchRebateTemplates, type RebateTemplate } from '../../api/rebate';
import PartnerRebateDraftForm from '../partners/PartnerRebateDraftForm.vue';
import RebatePartnerPicker, { type PickedPartner } from './RebatePartnerPicker.vue';

const emit = defineEmits<{ created: [] }>();
const { t } = useI18n();
const picking = ref(false);
const partner = ref<PickedPartner | null>(null);
const templates = ref<RebateTemplate[]>([]);
const failure = ref('');

async function onPick(picked: PickedPartner | null): Promise<void> {
    partner.value = picked;
    if (!picked) return;
    failure.value = '';
    try {
        templates.value = await fetchRebateTemplates();
        picking.value = false;
    } catch (e) {
        console.warn('[commercial-terms] could not load the rebate templates:', e);
        failure.value = t('partners.rebate.errors.FAILED');
        partner.value = null;
    }
}

function close(): void {
    picking.value = false;
    partner.value = null;
}

function onSaved(): void {
    close();
    emit('created');
}
</script>

<template>
    <MvButton native-type="button" data-testid="rebate-create" @click="picking = true">{{
        t('commercialTerms.rebates.create.button')
    }}</MvButton>
    <MvModal
        v-if="picking"
        :title="t('commercialTerms.rebates.create.title')"
        :close-label="t('partners.rebate.form.close')"
        @close="close"
    >
        <MvNotice v-if="failure" variant="warning">{{ failure }}</MvNotice>
        <RebatePartnerPicker :model-value="partner" @update:model-value="onPick" />
    </MvModal>
    <PartnerRebateDraftForm
        v-if="partner && !picking"
        :partner-uuid="partner.uuid"
        :templates="templates"
        :editing="null"
        @close="close"
        @saved="onSaved"
    />
</template>
