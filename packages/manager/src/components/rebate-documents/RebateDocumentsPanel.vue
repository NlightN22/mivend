<script setup lang="ts">
import { computed } from 'vue';
import { useAuthStore } from '../../stores/auth';
import RebateCoveredContracts from './RebateCoveredContracts.vue';
import RebateSignedDocuments from './RebateSignedDocuments.vue';
import RebateSupplementPrint from './RebateSupplementPrint.vue';

const props = defineProps<{ uuid: string; partnerId: string | null; status: string }>();
const emit = defineEmits<{ changed: [] }>();
const auth = useAuthStore();

const canManage = computed(() => auth.hasPermission('ManageRebateAgreement'));
const canEditList = computed(() => canManage.value && props.status === 'draft');
const canPrint = computed(() => canManage.value && auth.hasPermission('ReadPartners'));
</script>

<template>
    <div class="rebate-documents" data-testid="rebate-documents">
        <RebateCoveredContracts
            :uuid="uuid"
            :partner-id="partnerId"
            :can-edit="canEditList"
            @saved="emit('changed')"
        />
        <RebateSignedDocuments
            :key="uuid"
            :uuid="uuid"
            :can-upload="auth.hasPermission('ManageContractFiles')"
            @changed="emit('changed')"
        />
        <RebateSupplementPrint
            :uuid="uuid"
            :status="status"
            :can-print="canPrint"
            :can-open-templates="auth.hasPermission('ReadDocumentTemplate')"
        />
    </div>
</template>

<style scoped>
.rebate-documents {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    margin: 16px 0;
}
</style>
