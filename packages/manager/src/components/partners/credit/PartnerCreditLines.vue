<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import CreditCounterpartyFigures from './CreditCounterpartyFigures.vue';
import { useAuthStore } from '../../../stores/auth';
import { MvButton, MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import { draftFor, lineProblems, type ContractLineDraft } from '../../../api/partnerCreditLines';
import { usePartnerCreditContractPicker } from '../../../composables/usePartnerCreditContractPicker';
import { formatDecimal } from '../../contracts/contractFormat';

const props = defineProps<{
    partnerId: string;
    currency: string | null;
    lines: ContractLineDraft[];
}>();
const emit = defineEmits<{ add: [line: ContractLineDraft]; remove: [contractId: string] }>();
const { t } = useI18n();
const picker = usePartnerCreditContractPicker(() => props.partnerId);
const auth = useAuthStore();
const seesFigures =
    auth.hasPermission('ManageContracts') && auth.hasPermission('ReadCounterpartyCredit');

const added = (contractId: string): boolean => props.lines.some(l => l.contractId === contractId);
const limitText = (value: string | null): string =>
    value === null ? t('partners.credit.notSet') : formatDecimal(value, props.currency);
const daysText = (value: number | null): string =>
    value === null ? t('partners.credit.notSet') : t('partners.credit.days', { n: value });
</script>

<template>
    <section class="credit-lines" data-testid="partner-credit-lines">
        <h3 class="credit-lines__title">{{ t('partners.credit.change.lines.title') }}</h3>
        <p class="credit-lines__hint">{{ t('partners.credit.change.lines.hint') }}</p>

        <div v-for="line in lines" :key="line.contractId" class="credit-lines__line">
            <div class="credit-lines__name">
                <strong>{{ line.number }}</strong> {{ line.name }}
                <span v-if="line.counterpartyName" class="credit-lines__muted">{{
                    line.counterpartyName
                }}</span>
                <span class="credit-lines__muted">{{
                    t('partners.credit.change.lines.now', {
                        limit: limitText(line.currentLimit),
                        days: daysText(line.currentDays),
                    })
                }}</span>
            </div>
            <MvFormField
                :label="t('partners.credit.change.lines.newLimit')"
                :error="
                    lineProblems(line).includes('limit')
                        ? t('partners.credit.change.problem.amount')
                        : undefined
                "
            >
                <MvInput v-model="line.limit" inputmode="numeric" size="sm" />
            </MvFormField>
            <MvFormField
                :label="t('partners.credit.change.lines.newDays')"
                :error="
                    lineProblems(line).includes('days')
                        ? t('partners.credit.change.problem.days')
                        : undefined
                "
            >
                <MvInput v-model="line.days" inputmode="numeric" size="sm" />
            </MvFormField>
            <MvButton variant="secondary" size="sm" @click="emit('remove', line.contractId)">{{
                t('partners.credit.change.lines.remove')
            }}</MvButton>
        </div>

        <MvFormField :label="t('partners.credit.change.lines.counterparty')">
            <div class="credit-lines__pick">
                <MvInput
                    v-model="picker.search.value"
                    size="sm"
                    :placeholder="t('partners.credit.change.lines.search')"
                />
                <MvSelect
                    v-model="picker.counterpartyId.value"
                    :options="[
                        { value: '', label: t('partners.credit.change.lines.choose') },
                        ...picker.options.value,
                    ]"
                />
            </div>
        </MvFormField>
        <MvNotice v-if="picker.failed.value" variant="warning">{{
            t('partners.credit.change.lines.loadFailed')
        }}</MvNotice>
        <p
            v-else-if="
                picker.counterpartyId.value &&
                !picker.loading.value &&
                !picker.contracts.value.length
            "
            class="credit-lines__hint"
        >
            {{ t('partners.credit.change.lines.noContracts') }}
        </p>
        <CreditCounterpartyFigures
            v-if="seesFigures && picker.contracts.value.length"
            :contract-id="picker.contracts.value[0].id"
        />
        <ul v-if="picker.contracts.value.length" class="credit-lines__contracts">
            <li v-for="c in picker.contracts.value" :key="c.id" class="credit-lines__contract">
                <span
                    ><strong>{{ c.number }}</strong> {{ c.name }}
                    <span class="credit-lines__muted">{{
                        t('partners.credit.change.lines.now', {
                            limit: limitText(c.creditLimit ?? null),
                            days: daysText(c.debtDaysLimit ?? null),
                        })
                    }}</span></span
                >
                <MvButton
                    variant="secondary"
                    size="sm"
                    :disabled="added(c.id)"
                    @click="emit('add', draftFor(c, picker.counterpartyName()))"
                    >{{ t('partners.credit.change.lines.add') }}</MvButton
                >
            </li>
        </ul>
    </section>
</template>

<style scoped>
.credit-lines {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.credit-lines__title {
    margin: 0;
    font-size: 15px;
}

.credit-lines__hint,
.credit-lines__muted {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.credit-lines__muted {
    display: block;
}

.credit-lines__line {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) auto;
    gap: 10px;
    align-items: end;
    overflow-wrap: anywhere;
}

.credit-lines__pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
}

.credit-lines__contracts {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.credit-lines__contract {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    align-items: center;
    overflow-wrap: anywhere;
}

@media (max-width: 800px) {
    .credit-lines__line,
    .credit-lines__pick {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
