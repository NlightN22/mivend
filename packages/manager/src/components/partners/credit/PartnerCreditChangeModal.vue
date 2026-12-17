<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice } from '@mivend/ui-kit';
import type { PartnerCreditRequestView } from '../../../api/partnerCreditChange';
import type { PartnerCreditCurrent, PartnerCreditForm } from '../../../api/partnerCreditRules';
import { usePartnerCreditChangeForm } from '../../../composables/usePartnerCreditChangeForm';
import { fetchContract } from '../../../api/contracts';
import { draftFor } from '../../../api/partnerCreditLines';
import PartnerCreditLevels from './PartnerCreditLevels.vue';
import PartnerCreditLines from './PartnerCreditLines.vue';
import LimitJustification from '../../contracts/limit/LimitJustification.vue';
import { formatDecimal } from '../../contracts/contractFormat';

const props = defineProps<{
    partnerId: string;
    current: PartnerCreditCurrent;
    currency: string | null;
    prefill?: Partial<PartnerCreditForm> | null;
    prefillContractId?: string | null;
}>();
const emit = defineEmits<{ close: []; sent: [request: PartnerCreditRequestView] }>();
const { t, te } = useI18n();
const state = usePartnerCreditChangeForm(props.partnerId, props.current, props.prefill ?? {});

const err = (field: 'amount' | 'days'): string | undefined =>
    state.problems.value.includes(field) ? t(`partners.credit.change.problem.${field}`) : undefined;

function violationText(v: { code: string; figure: string; exceededBy: number }): string {
    const key = `partners.credit.change.violation.${v.code}`;
    const excess =
        v.figure === 'amount' ? formatDecimal(String(v.exceededBy), props.currency) : v.exceededBy;
    return te(key) ? t(key, { excess }) : t('partners.credit.change.violation.OTHER', { excess });
}
if (props.prefillContractId) {
    fetchContract(props.prefillContractId)
        .then(contract => contract && state.addLine(draftFor(contract, '')))
        .catch(e => console.warn('[partners] could not load the contract to prefill:', e));
}
async function send(): Promise<void> {
    const sent = await state.submit();
    if (sent) emit('sent', sent);
}
</script>

<template>
    <MvModal
        :close-label="t('partners.credit.change.close')"
        :title="t('partners.credit.change.title')"
        @close="emit('close')"
    >
        <form class="credit-form" data-testid="partner-credit-form" @submit.prevent="send">
            <p class="credit-form__hint">{{ t('partners.credit.change.intro') }}</p>
            <p class="credit-form__hint" data-testid="partner-credit-now">
                {{
                    t('partners.credit.change.now', {
                        limit:
                            current.amount === null
                                ? t('partners.credit.notSet')
                                : formatDecimal(current.amount, currency),
                        days:
                            current.termDays === null
                                ? t('partners.credit.notSet')
                                : t('partners.credit.days', { n: current.termDays }),
                    })
                }}
            </p>
            <div class="credit-form__pair">
                <MvFormField
                    :label="t('partners.credit.change.newLimit', { currency: currency ?? '' })"
                    :error="err('amount')"
                >
                    <MvInput
                        v-model="state.form.value.amount"
                        inputmode="numeric"
                        data-testid="partner-credit-amount"
                    />
                </MvFormField>
                <MvFormField :label="t('partners.credit.change.newDays')" :error="err('days')">
                    <MvInput
                        v-model="state.form.value.days"
                        inputmode="numeric"
                        data-testid="partner-credit-days"
                    />
                </MvFormField>
            </div>
            <PartnerCreditLines
                :partner-id="partnerId"
                :currency="currency"
                :lines="state.lines.value"
                @add="state.addLine"
                @remove="state.removeLine"
            />
            <PartnerCreditLevels
                v-if="state.preview.value?.lines.length"
                :preview="state.preview.value"
                :currency="currency"
            />
            <MvNotice
                v-if="state.preview.value?.violations.length"
                variant="error"
                data-testid="partner-credit-violations"
            >
                <strong>{{ t('partners.credit.change.violationsTitle') }}</strong>
                <ul class="credit-form__list">
                    <li v-for="(v, i) in state.preview.value.violations" :key="i">
                        {{ violationText(v) }}
                    </li>
                </ul>
            </MvNotice>
            <MvNotice v-else-if="state.previewFailed.value" variant="warning">{{
                t('partners.credit.change.previewFailed')
            }}</MvNotice>
            <p v-else-if="state.previewing.value" class="credit-form__hint">
                {{ t('partners.credit.change.checking') }}
            </p>
            <p v-else-if="!state.changed.value" class="credit-form__hint">
                {{ t('partners.credit.change.nothingChanged') }}
            </p>
            <LimitJustification v-model="state.justification.value" />
            <MvNotice v-if="state.failure.value" variant="error">{{
                state.failure.value
            }}</MvNotice>
            <div class="credit-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('partners.credit.change.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :disabled="!state.canSend.value"
                    :loading="state.saving.value"
                    data-testid="partner-credit-send"
                    >{{ t('partners.credit.change.send') }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.credit-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.credit-form__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.credit-form__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.credit-form__list {
    margin: 6px 0 0;
    padding-inline-start: 18px;
}

.credit-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

@media (max-width: 800px) {
    .credit-form__pair {
        grid-template-columns: 1fr;
    }
}
</style>
