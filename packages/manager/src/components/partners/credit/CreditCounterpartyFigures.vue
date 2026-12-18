<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { adminApi } from '../../../api/client';
import {
    ContractLimitChangeContextDocument,
    type ContractLimitChangeContextQuery,
} from '../../../api/generated/graphql';
import { formatDecimal } from '../../contracts/contractFormat';

type Figures = ContractLimitChangeContextQuery['contractLimitChangeContext'];

// Any contract of the counterparty answers: the figures are the counterparty's own.
const props = defineProps<{ contractId: string }>();
const { t } = useI18n();
const figures = ref<Figures | null>(null);
const failed = ref(false);

watch(
    () => props.contractId,
    async contractId => {
        figures.value = null;
        failed.value = false;
        try {
            const data = await adminApi(ContractLimitChangeContextDocument, { contractId });
            if (contractId === props.contractId) figures.value = data.contractLimitChangeContext;
        } catch (e) {
            console.warn('[partners] could not load the counterparty figures:', e);
            if (contractId === props.contractId) failed.value = true;
        }
    },
    { immediate: true },
);

const KEYS = ['currentDebt', 'overdueAmount', 'turnover12m', 'turnoverLast30Days'] as const;
const rows = computed(() =>
    KEYS.map(key => {
        const value = figures.value?.[key];
        return {
            key,
            value:
                value === null || value === undefined
                    ? t('partners.credit.change.lines.figures.unknown')
                    : formatDecimal(String(value), figures.value?.currency ?? null),
        };
    }),
);
</script>

<template>
    <p v-if="failed" class="credit-figures__note">
        {{ t('partners.credit.change.lines.figures.failed') }}
    </p>
    <dl v-else-if="figures" class="credit-figures" data-testid="credit-counterparty-figures">
        <div v-for="row in rows" :key="row.key">
            <dt>{{ t(`partners.credit.change.lines.figures.${row.key}`) }}</dt>
            <dd>{{ row.value }}</dd>
        </div>
    </dl>
</template>

<style scoped>
.credit-figures {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 8px;
    margin: 0;
}

.credit-figures dt,
.credit-figures__note {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.credit-figures dd {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
}
</style>
