<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import {
    fetchRebateTemplates,
    rebateErrorParts,
    transitionRebate,
    type RebateAgreement,
    type RebateTemplate,
    type RebateTransition,
} from '../../api/rebate';
import PartnerRebateDraftForm from './PartnerRebateDraftForm.vue';

const props = defineProps<{ partnerUuid: string; agreement: RebateAgreement | null }>();
const emit = defineEmits<{ changed: [] }>();
const { t, te } = useI18n();
const templates = ref<RebateTemplate[]>([]);
const formOpen = ref(false);
const editing = ref<RebateAgreement | null>(null);
const pending = ref<RebateTransition | null>(null);
const busy = ref(false);
const failure = ref('');

const status = computed(() => props.agreement?.status ?? null);
const canCreate = computed(() => status.value === null || status.value === 'ended');
const moves = computed<RebateTransition[]>(() => {
    if (status.value === 'draft') return ['submit'];
    if (status.value === 'active') return ['suspend', 'end'];
    if (status.value === 'suspended') return ['resume', 'end'];
    return [];
});

async function openForm(agreement: RebateAgreement | null): Promise<void> {
    failure.value = '';
    try {
        templates.value = await fetchRebateTemplates();
    } catch (e) {
        console.warn('[partners] could not load the rebate templates:', e);
        failure.value = t('partners.rebate.errors.FAILED');
        return;
    }
    editing.value = agreement;
    formOpen.value = true;
}

function onSaved(): void {
    formOpen.value = false;
    emit('changed');
}

async function confirmMove(): Promise<void> {
    if (!props.agreement || !pending.value) return;
    busy.value = true;
    failure.value = '';
    try {
        await transitionRebate(props.agreement.uuid, pending.value);
        pending.value = null;
        emit('changed');
    } catch (e) {
        const parts = rebateErrorParts(e);
        const key = parts ? `partners.rebate.errors.${parts.code}` : '';
        failure.value = te(key) ? t(key) : t('partners.rebate.errors.FAILED');
        if (!parts) console.warn('[partners] rebate transition failed:', e);
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <div class="rebate-actions" data-testid="partner-rebate-actions">
        <template v-if="!pending">
            <MvButton v-if="canCreate" native-type="button" @click="openForm(null)">{{
                t('partners.rebate.actions.create')
            }}</MvButton>
            <MvButton
                v-if="status === 'draft'"
                variant="secondary"
                native-type="button"
                @click="openForm(agreement)"
                >{{ t('partners.rebate.actions.edit') }}</MvButton
            >
            <MvButton
                v-for="move in moves"
                :key="move"
                :variant="move === 'submit' || move === 'resume' ? 'primary' : 'secondary'"
                native-type="button"
                @click="pending = move"
                >{{ t(`partners.rebate.actions.${move}`) }}</MvButton
            >
        </template>
        <div v-else class="rebate-actions__confirm" data-testid="rebate-confirm">
            <MvNotice variant="info">{{ t(`partners.rebate.confirm.${pending}`) }}</MvNotice>
            <MvButton
                variant="secondary"
                native-type="button"
                :disabled="busy"
                @click="pending = null"
                >{{ t('partners.rebate.form.close') }}</MvButton
            >
            <MvButton native-type="button" :loading="busy" @click="confirmMove">{{
                t('partners.rebate.actions.confirm')
            }}</MvButton>
        </div>
        <MvNotice v-if="failure" variant="warning" data-testid="rebate-action-error">{{
            failure
        }}</MvNotice>
        <PartnerRebateDraftForm
            v-if="formOpen"
            :partner-uuid="partnerUuid"
            :templates="templates"
            :editing="editing"
            @close="formOpen = false"
            @saved="onSaved"
        />
    </div>
</template>

<style scoped>
.rebate-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 12px 0;
}

.rebate-actions__confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}
</style>
