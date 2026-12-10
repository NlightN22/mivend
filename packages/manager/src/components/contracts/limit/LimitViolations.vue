<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { LimitChangePreviewView } from '../../../api/contractLimitChange';
import { violationMessage } from '../../../api/contractLimitRules';
import { formatDecimal } from '../contractFormat';

const props = defineProps<{
    violations: LimitChangePreviewView['violations'];
    currency: string;
    canAddContract: boolean;
}>();
const { t, te } = useI18n();
const needsHigherLevel = computed(() => props.violations.some(v => v.capLevel === 'counterparty'));

// Amounts are money of the request currency; days stay plain numbers.
function text(v: LimitChangePreviewView['violations'][number]): string {
    const { key, params } = violationMessage(v);
    const money = v.figure === 'amount';
    const fmt = (n: unknown): string =>
        n === null || n === undefined
            ? '—'
            : money
              ? formatDecimal(String(n), props.currency)
              : String(n);
    const full = {
        name: params.name,
        cap: fmt(params.cap),
        requested: fmt(params.requested),
        excess: fmt(params.excess),
    };
    return te(key) ? t(key, full) : t('contracts.limit.violation.OTHER', full);
}
</script>

<template>
    <MvNotice variant="error" data-testid="limit-violations">
        <strong>{{ t('contracts.limit.violationsTitle') }}</strong>
        <ul class="violations">
            <li v-for="(v, i) in violations" :key="i">{{ text(v) }}</li>
        </ul>
        <p v-if="needsHigherLevel" class="violations__hint">
            {{
                t(
                    canAddContract
                        ? 'contracts.limit.sameRequestHint'
                        : 'contracts.limit.sameRequestNoContract',
                )
            }}
        </p>
    </MvNotice>
</template>

<style scoped>
.violations {
    margin: 6px 0;
    padding-inline-start: 18px;
}

.violations__hint {
    margin: 0;
}
</style>
