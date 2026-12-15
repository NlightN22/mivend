<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import type { ContractView } from '../../api/contracts';
import type { ContractLookups } from '../../composables/useContractLookups';
import { formatDay, formatDecimal, formatTerm } from './contractFormat';
import { contractTypeLabel } from './contractTypes';

const props = defineProps<{
    contract: ContractView;
    lookups: ContractLookups;
    brandName: string;
}>();
const { t, te } = useI18n();

interface Row {
    key: string;
    label: string;
    value: string;
    erp?: boolean;
}

const yesNo = (v: boolean | null): string =>
    v === null ? '—' : t(v ? 'contracts.card.yes' : 'contracts.card.no');
const label = (key: string): string => t(`contracts.terms.${key}`);

// The portal-owned fields come first; the ERP-owned ones follow, marked, and credit only when the server returns it.
const rows = computed<Row[]>(() => {
    const c = props.contract;
    const mode = c.settlementMode;
    const portal: Row[] = [
        { key: 'term', label: label('term'), value: formatTerm(c.validFrom, c.validTo) },
        {
            key: 'priceTypeId',
            label: label('priceTypeId'),
            value: props.lookups.priceTypeName(c.priceTypeId),
        },
        {
            key: 'contractType',
            label: label('contractType'),
            value: contractTypeLabel(c.contractType),
        },
        { key: 'contractKind', label: label('contractKind'), value: c.contractKind },
        { key: 'paymentKind', label: label('paymentKind'), value: c.paymentKind ?? '—' },
        {
            key: 'paymentDelayDays',
            label: label('paymentDelayDays'),
            value:
                c.paymentDelayDays === null
                    ? '—'
                    : t(
                          'contracts.terms.paymentDelayValue',
                          { count: c.paymentDelayDays },
                          c.paymentDelayDays,
                      ),
        },
        {
            key: 'brandManufacturerId',
            label: label('brandManufacturerId'),
            value: props.brandName || '—',
        },
        { key: 'contractDate', label: label('contractDate'), value: formatDay(c.contractDate) },
        {
            key: 'settlementMode',
            label: label('settlementMode'),
            value:
                mode && te(`contracts.terms.settlementModes.${mode}`)
                    ? label(`settlementModes.${mode}`)
                    : (mode ?? '—'),
        },
        { key: 'currency', label: label('currency'), value: c.currency ?? '—' },
        {
            key: 'autoRenewal',
            label: label('autoRenewal'),
            value: c.autoRenewal
                ? t(
                      'contracts.terms.renewalAutomatic',
                      { count: c.renewalNoticeDays ?? 0 },
                      c.renewalNoticeDays ?? 0,
                  )
                : label('renewalNone'),
        },
    ];
    const erp: Row[] = [];
    if (c.creditLimit !== null)
        erp.push({
            key: 'creditLimit',
            label: label('creditLimit'),
            value: formatDecimal(c.creditLimit, c.currency),
            erp: true,
        });
    if (c.effectiveCreditLimit !== null)
        erp.push({
            key: 'effectiveCreditLimit',
            label: label('effectiveCreditLimit'),
            value: formatDecimal(c.effectiveCreditLimit, c.currency),
            erp: true,
        });
    if (c.debtDaysLimit !== null)
        erp.push({
            key: 'debtDaysLimit',
            label: label('debtDaysLimit'),
            value: String(c.debtDaysLimit),
            erp: true,
        });
    if (c.controlledIndividually !== null)
        erp.push({
            key: 'controlledIndividually',
            label: label('controlledIndividually'),
            value: yesNo(c.controlledIndividually),
            erp: true,
        });
    if (c.isCustomerContract !== null)
        erp.push({
            key: 'isCustomerContract',
            label: label('isCustomerContract'),
            value: yesNo(c.isCustomerContract),
            erp: true,
        });
    return [...portal, ...erp];
});
</script>

<template>
    <MvPanel :title="t('contracts.terms.title')">
        <dl class="terms">
            <div
                v-for="row in rows"
                :key="row.key"
                class="terms__row"
                :data-testid="`term-${row.key}`"
            >
                <dt>
                    {{ row.label }}
                    <span
                        v-if="row.erp"
                        class="terms__erp"
                        :title="t('contracts.card.erpOwnedHint')"
                        >{{ t('contracts.card.erpOwned') }}</span
                    >
                </dt>
                <dd>{{ row.value }}</dd>
            </div>
        </dl>
    </MvPanel>
</template>

<style scoped>
.terms {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 14px 28px;
    margin: 0;
}

.terms__row dt {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.terms__row dd {
    margin: 2px 0 0;
    font-size: 15px;
    overflow-wrap: anywhere;
}

.terms__erp {
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--el-fill-color-light);
    font-size: 11px;
}
</style>
