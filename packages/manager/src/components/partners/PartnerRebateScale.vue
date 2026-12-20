<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { thresholdText, VOLUME_METRIC } from '../../utils/rebateVolume';

defineProps<{
    scale: ReadonlyArray<{ threshold: number; ratePercent: number }>;
    currency: string;
    currentStep: number | null;
    metric?: string;
}>();
const { t } = useI18n();
</script>

<template>
    <table class="rebate-scale" data-testid="partner-rebate-scale">
        <thead>
            <tr>
                <th>
                    {{
                        t(
                            metric === VOLUME_METRIC
                                ? 'rebateVolume.scaleFrom'
                                : 'partners.rebate.scale.from',
                        )
                    }}
                </th>
                <th>{{ t('partners.rebate.scale.rate') }}</th>
            </tr>
        </thead>
        <tbody>
            <tr
                v-for="(step, i) in scale"
                :key="step.threshold"
                :class="{ 'rebate-scale__reached': currentStep !== null && i === currentStep }"
            >
                <td>{{ thresholdText(metric, step.threshold, currency) }}</td>
                <td>{{ step.ratePercent }}%</td>
            </tr>
        </tbody>
    </table>
</template>

<style scoped>
.rebate-scale {
    border-collapse: collapse;
    font-size: 13px;
}

.rebate-scale th,
.rebate-scale td {
    padding: 4px 16px 4px 0;
    text-align: left;
}

.rebate-scale th {
    font-weight: 500;
    color: var(--app-text-grey);
}

.rebate-scale__reached {
    font-weight: 600;
}
</style>
