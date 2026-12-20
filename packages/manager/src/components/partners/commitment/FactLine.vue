<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { PartnerCommitmentFact } from '../../../api/partnerCommitmentTree';
import { formatCommitmentValue } from '../../contracts/contractFormat';
import LeftOutNote from '../../contracts/LeftOutNote.vue';

const props = defineProps<{
    fact: PartnerCommitmentFact;
    kind: string;
    currency: string | null;
}>();
const { t } = useI18n();
const text = computed(() =>
    props.fact.state === 'OK'
        ? t('partnerCommitmentTree.fact.sold', {
              amount: formatCommitmentValue(props.fact.consumed ?? '0', props.kind, props.currency),
              percent: props.fact.percent,
          })
        : t(`partnerCommitmentTree.fact.${props.fact.state}`),
);
</script>

<template>
    <p class="fact-line" data-testid="partner-commitment-fact">{{ text }}</p>
    <LeftOutNote v-if="fact.state === 'OK'" :left-out="fact.leftOut" />
</template>

<style scoped>
.fact-line {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}
</style>
