<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { PartnerCommitmentHeader } from '../../../api/partnerCommitmentTree';

defineProps<{ commitment: PartnerCommitmentHeader }>();
const { t } = useI18n();
</script>

<template>
    <MvNotice v-if="commitment.warnings?.underDistributed" variant="warning">{{
        t('partnerCommitmentTree.warning.underDistributed')
    }}</MvNotice>
    <MvNotice v-if="commitment.warnings?.overlapsNumbers.length" variant="warning">{{
        t('partnerCommitmentTree.warning.overlap', {
            numbers: commitment.warnings.overlapsNumbers.join(', '),
        })
    }}</MvNotice>
    <p v-if="commitment.carriedFromNumber" class="carried">
        {{ t('partnerCommitmentTree.warning.carried', { number: commitment.carriedFromNumber }) }}
    </p>
</template>

<style scoped>
.carried {
    margin: 0;
    color: var(--el-text-color-secondary);
}
</style>
