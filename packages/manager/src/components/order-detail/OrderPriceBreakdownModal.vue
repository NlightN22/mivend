<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import type { LineDecisionTrace } from '../../api/orderLineDecisionTrace';
import type { OrderDetailLine } from '../../api/orderDetail';
import OrderPriceTraceBody from './OrderPriceTraceBody.vue';

const { t } = useI18n();
const props = defineProps<{
    lines: OrderDetailLine[];
    traces: Map<string, LineDecisionTrace>;
    currencyCode: string;
}>();
defineEmits<{ close: [] }>();

const lineId = ref(props.lines[0]?.id ?? '');
const options = computed(() =>
    props.lines.map(l => ({
        value: l.id,
        label: `${l.productVariant.sku} · ${l.productVariant.name}`,
    })),
);
const trace = computed(() => props.traces.get(lineId.value) ?? null);
</script>

<template>
    <MvModal
        :title="t('orderPriceSummary.breakdownTitle')"
        :close-label="t('orderPriceSummary.close')"
        @close="$emit('close')"
    >
        <div class="breakdown">
            <MvFormField :label="t('orderPriceSummary.position')">
                <MvSelect v-model="lineId" :options="options" />
            </MvFormField>
            <OrderPriceTraceBody v-if="trace" :trace="trace" :currency-code="currencyCode" />
            <MvNotice v-else variant="info">{{ t('orderLines.explain.none') }}</MvNotice>
        </div>
    </MvModal>
</template>

<style scoped>
.breakdown {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
}
</style>
