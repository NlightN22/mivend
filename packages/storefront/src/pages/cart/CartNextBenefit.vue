<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { baseToPacks, type SalesUnitView } from '../../composables/useSalesUnit';
import { useCartBenefitsStore } from '../../stores/cartBenefits';
import { formatNumber } from '../../i18n/format';
import { roundedPercent } from '../../utils/benefitText';

const props = defineProps<{ lineId: string; salesUnit: SalesUnitView | null }>();
const { t } = useI18n();
const store = useCartBenefitsStore();

const sentence = computed(() => {
    const step = store.nextByLine.get(props.lineId);
    if (!step) return null;
    const percent = roundedPercent(step.percent);
    const unit = props.salesUnit;
    if (!unit) {
        return t('benefits.addPieces', { qty: formatNumber(step.addQuantity), percent });
    }
    // Whole packs only: rounding up still reaches the threshold.
    const packs =
        Math.ceil(baseToPacks(step.addQuantity, unit) / unit.packStep - 1e-9) * unit.packStep;
    return t('benefits.addPacks', { qty: formatNumber(packs), unit: unit.name, percent });
});
</script>

<template>
    <p v-if="sentence" class="next-benefit" data-testid="next-benefit">{{ sentence }}</p>
</template>

<style scoped>
.next-benefit {
    margin: 0 0 8px;
    color: var(--app-nav-accent);
    font-size: 12px;
    font-weight: 800;
    overflow-wrap: anywhere;
}
</style>
