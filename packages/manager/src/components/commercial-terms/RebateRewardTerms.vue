<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { RebateAgreement } from '../../api/rebate';
import PartnerRebateScale from '../partners/PartnerRebateScale.vue';

defineProps<{
    scale: RebateAgreement['scale'];
    assortment: RebateAgreement['assortment'];
    currency: string;
    currentStep: number | null;
}>();
const { t } = useI18n();
</script>

<template>
    <div v-if="assortment" class="assortment-terms" data-testid="rebate-assortment-terms">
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
    <PartnerRebateScale v-else :scale="scale" :currency="currency" :current-step="currentStep" />
</template>

<style scoped>
.assortment-terms__rule {
    margin: 0 0 8px;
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
