<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState } from '@mivend/ui-kit';
import { fetchContractDefectRules, type ContractDefectRuleItem } from '../../api/contractDefects';
import ContractDefectsTable from './ContractDefectsTable.vue';

defineProps<{ administratorId: string }>();
const { t } = useI18n();
const rules = ref<ContractDefectRuleItem[] | null>(null);
const failed = ref(false);

async function load(): Promise<void> {
    failed.value = false;
    try {
        rules.value = await fetchContractDefectRules();
    } catch (e) {
        console.warn('[partners] could not load the contract defect rules:', e);
        failed.value = true;
    }
}
onMounted(load);
</script>

<template>
    <ContractDefectsTable v-if="rules" :administrator-id="administratorId" :rules="rules" />
    <MvErrorState
        v-else-if="failed"
        :title="t('partners.defects.loadFailedTitle')"
        :message="t('partners.defects.loadFailedMessage')"
        :retry-label="t('common.retry')"
        @retry="load"
    />
</template>
