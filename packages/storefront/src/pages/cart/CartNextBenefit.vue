<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { SalesUnitView } from '../../composables/useSalesUnit';
import { useCartBenefitsStore } from '../../stores/cartBenefits';
import { nextBenefitText } from '../../utils/nextBenefitText';

const props = defineProps<{ lineId: string; salesUnit: SalesUnitView | null }>();
const { t } = useI18n();
const store = useCartBenefitsStore();

const sentence = computed(() => {
    const step = store.nextByLine.get(props.lineId);
    return step ? nextBenefitText(step, props.salesUnit, t) : null;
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
