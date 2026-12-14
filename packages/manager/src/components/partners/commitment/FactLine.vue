<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { PartnerCommitmentFact } from '../../../api/partnerCommitmentTree';
import { formatDecimal } from '../../contracts/contractFormat';

const props = defineProps<{ fact: PartnerCommitmentFact; currency: string | null }>();
const { t } = useI18n();
const text = computed(() =>
    props.fact.state === 'OK'
        ? t('partnerCommitmentTree.fact.sold', {
              amount: formatDecimal(props.fact.consumed ?? '0', props.currency),
              percent: props.fact.percent,
          })
        : t(`partnerCommitmentTree.fact.${props.fact.state}`),
);
</script>

<template>
    <p class="fact-line" data-testid="partner-commitment-fact">{{ text }}</p>
</template>

<style scoped>
.fact-line {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}
</style>
