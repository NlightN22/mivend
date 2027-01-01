<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
    MvTextarea,
} from '@mivend/ui-kit';
import {
    fetchAnnexResidual,
    SETTLEMENT_OUTCOMES,
    type ContractDocumentRow,
    type SettlementOutcome,
} from '../../api/contractDocuments';
import { carryOverProblem, equipmentDescriptionProblem } from '../../api/contractEquipment';
import type { SettleInput } from '../../composables/useEquipmentAnnex';
import { formatDecimal } from './contractFormat';
import BrandPicker from './BrandPicker.vue';

const props = defineProps<{ annex: ContractDocumentRow; issuing: boolean; error: string }>();
const emit = defineEmits<{ close: []; submit: [input: SettleInput] }>();
const { t, locale } = useI18n();
const outcome = ref<SettlementOutcome>('write_off');
const returned = ref('');
const language = ref(locale.value === 'en' ? 'en' : 'ru');
const touched = ref(false);
const shortfall = ref<string | null>(null);
const currency = ref<string | null>(null);
const residualFailed = ref(false);
const carry = reactive({
    equipmentDescription: '',
    brandManufacturerId: '',
    writeOffPercent: '',
    termFrom: '',
    termTo: '',
});

onMounted(async () => {
    try {
        const r = await fetchAnnexResidual(props.annex.uuid);
        shortfall.value = r.shortfallMinor ?? null;
        currency.value = r.currency ?? null;
        carry.brandManufacturerId = r.brandManufacturerId ?? '';
        carry.writeOffPercent = r.writeOffPercent ?? '';
    } catch {
        residualFailed.value = true;
    }
});

const outcomes = computed(() =>
    SETTLEMENT_OUTCOMES.map(value => ({
        value,
        label: t(`contracts.equipment.annex.settlement.outcomes.${value}`),
    })),
);
const languages = computed(() => [
    { value: 'ru', label: t('printTemplates.languages.ru') },
    { value: 'en', label: t('printTemplates.languages.en') },
]);
const problem = computed(() => {
    if (outcome.value === 'return' && equipmentDescriptionProblem(returned.value))
        return t('contracts.equipment.annex.settlement.returnRequired');
    if (outcome.value !== 'carry_over') return '';
    const p = carryOverProblem(carry);
    return p ? t(`contracts.equipment.annex.settlement.carryProblem.${p}`) : '';
});
const amount = computed(() =>
    shortfall.value === null
        ? '—'
        : formatDecimal((Number(shortfall.value) / 100).toFixed(2), currency.value),
);
const blocked = computed(() => residualFailed.value || shortfall.value === null);

function submit(): void {
    touched.value = true;
    if (problem.value || blocked.value) return;
    emit('submit', {
        annexUuid: props.annex.uuid,
        outcome: outcome.value,
        language: language.value,
        returnedEquipment: outcome.value === 'return' ? returned.value.trim() : null,
        carryOver: outcome.value === 'carry_over' ? { ...carry } : null,
    });
}
</script>

<template>
    <MvModal
        :close-label="t('contracts.card.close')"
        :title="t('contracts.equipment.annex.settlement.actTitle')"
        @close="emit('close')"
    >
        <div class="settle">
            <p class="settle__hint">{{ t('contracts.equipment.annex.settlement.actHint') }}</p>
            <MvNotice v-if="residualFailed" variant="warning">{{
                t('contracts.equipment.annex.settlement.residualFailed')
            }}</MvNotice>
            <MvNotice v-else-if="shortfall === null" variant="info">{{
                t('contracts.equipment.annex.settlement.noShortfall')
            }}</MvNotice>
            <p v-else class="settle__figure" data-testid="settle-shortfall">
                {{ t('contracts.equipment.annex.settlement.shortfall') }}: {{ amount }}
            </p>
            <MvFormField :label="t('contracts.equipment.annex.settlement.outcome')">
                <MvSelect v-model="outcome" :options="outcomes" data-testid="settle-outcome" />
            </MvFormField>
            <MvFormField
                v-if="outcome === 'return'"
                :label="t('contracts.equipment.annex.settlement.returned')"
            >
                <MvTextarea v-model="returned" :rows="4" :maxlength="4000" />
            </MvFormField>
            <template v-if="outcome === 'carry_over'">
                <p class="settle__hint">
                    {{ t('contracts.equipment.annex.settlement.nextAnnex') }}
                </p>
                <MvFormField :label="t('contracts.equipment.annex.description')">
                    <MvTextarea v-model="carry.equipmentDescription" :rows="4" :maxlength="4000" />
                </MvFormField>
                <MvFormField :label="t('contracts.terms.brandManufacturerId')">
                    <BrandPicker v-model="carry.brandManufacturerId" />
                </MvFormField>
                <MvFormField :label="t('contracts.equipment.writeOffPercent')">
                    <MvInput v-model="carry.writeOffPercent" />
                </MvFormField>
                <MvFormField :label="t('contracts.equipment.annex.settlement.termFrom')">
                    <MvDateField v-model="carry.termFrom" />
                </MvFormField>
                <MvFormField :label="t('contracts.equipment.annex.settlement.termTo')">
                    <MvDateField v-model="carry.termTo" />
                </MvFormField>
            </template>
            <MvFormField :label="t('contracts.equipment.annex.language')">
                <MvSelect v-model="language" :options="languages" />
            </MvFormField>
            <MvNotice v-if="touched && problem" variant="warning" data-testid="settle-problem">{{
                problem
            }}</MvNotice>
            <MvNotice v-if="error" variant="error" data-testid="settle-error">{{ error }}</MvNotice>
            <div class="settle__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('contracts.renew.cancel')
                }}</MvButton>
                <MvButton
                    native-type="button"
                    :loading="issuing"
                    :disabled="blocked"
                    data-testid="settle-confirm"
                    @click="submit"
                    >{{ t('contracts.equipment.annex.settlement.settle') }}</MvButton
                >
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.settle {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}

.settle__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.settle__figure {
    margin: 0;
    font-size: 15px;
}

.settle__actions {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
}
</style>
