<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatMoney, formatPercent } from '../../i18n/format';
import type { RebateAgreement } from '../../api/rebate';
import { commitmentAmount } from '../../utils/rebateFulfilment';
import PartnerRebateScale from '../partners/PartnerRebateScale.vue';

defineProps<{
    scale: RebateAgreement['scale'];
    assortment: RebateAgreement['assortment'];
    growth?: RebateAgreement['growth'];
    commitmentTerms?: RebateAgreement['commitmentTerms'];
    scaleMethod?: string;
    metric?: string;
    currency: string;
    currentStep: number | null;
}>();
const { t, te } = useI18n();
</script>

<template>
    <div
        v-if="commitmentTerms"
        class="assortment-terms assortment-terms--quiet"
        data-testid="rebate-fulfilment-terms"
    >
        <p class="assortment-terms__rule">
            {{
                t('rebateFulfilment.target', {
                    number: commitmentTerms.number,
                    target: commitmentAmount(
                        commitmentTerms.kind,
                        commitmentTerms.target,
                        currency,
                    ),
                })
            }}
        </p>
        <p class="assortment-terms__rule">
            {{ t('rebateFulfilment.condition', { rate: scale[0]?.ratePercent ?? 0 }) }}
        </p>
    </div>
    <div v-else-if="assortment" class="assortment-terms" data-testid="rebate-assortment-terms">
        <p class="assortment-terms__rule">
            {{
                t('rebateAssortment.condition', {
                    target: assortment.target,
                    total: assortment.items.length,
                })
            }}
            · {{ t('rebateAssortment.rateWhenMet', { rate: scale[0]?.ratePercent ?? 0 }) }}
        </p>
        <ul class="assortment-terms__list">
            <li v-for="item in assortment.items" :key="`${item.kind}:${item.erpId}`">
                <span class="assortment-terms__kind">{{
                    t(`rebateAssortment.kind.${item.kind}`)
                }}</span>
                {{ item.name }}
            </li>
        </ul>
    </div>
    <div
        v-else-if="growth"
        class="assortment-terms assortment-terms--growth assortment-terms--quiet"
        data-testid="rebate-growth-terms"
    >
        <p class="assortment-terms__rule">{{ t('rebateGrowth.formula') }}</p>
        <p class="assortment-terms__rule">
            {{
                t('rebateGrowth.source', {
                    period: te(`rebateGrowth.basePeriod.${growth.basePeriod}`)
                        ? t(`rebateGrowth.basePeriod.${growth.basePeriod}`)
                        : t('rebateGrowth.basePeriodUnknown'),
                })
            }}
            <template v-if="growth.minimumBase">
                ·
                {{
                    t('rebateGrowth.minimum', {
                        amount: formatMoney(growth.minimumBase, currency),
                    })
                }}
            </template>
        </p>
        <ul class="assortment-terms__list">
            <li v-for="step in scale" :key="step.threshold">
                {{
                    t('rebateGrowth.step', {
                        from: formatPercent(step.threshold),
                        rate: formatPercent(step.ratePercent),
                    })
                }}
            </li>
        </ul>
    </div>
    <template v-else>
        <p
            v-if="scaleMethod === 'progressive'"
            class="progressive-note"
            data-testid="rebate-progressive-note"
        >
            {{ t('partners.rebate.form.progressiveNote') }}
        </p>
        <PartnerRebateScale
            :scale="scale"
            :currency="currency"
            :current-step="currentStep"
            :metric="metric"
        />
    </template>
</template>

<style scoped>
.assortment-terms__rule {
    margin: 0 0 8px;
}

.progressive-note {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.assortment-terms--growth {
    margin-top: 8px;
}

.assortment-terms--quiet .assortment-terms__rule {
    font-size: 13px;
    color: var(--app-text-grey);
}

.assortment-terms__list {
    margin: 0;
    padding-left: 18px;
    overflow-wrap: anywhere;
}

.assortment-terms__kind {
    margin-right: 4px;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
