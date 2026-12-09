<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import {
    fetchContract,
    fetchContractSettings,
    type ContractSettings,
    type ContractView,
} from '../../api/contracts';
import { useExpiringContracts } from '../../composables/useExpiringContracts';
import ContractRenewModal from './ContractRenewModal.vue';
import ExpiringContractsTable from './ExpiringContractsTable.vue';

const { t } = useI18n();
const auth = useAuthStore();
const canManage = computed(() => auth.hasPermission('ManageContracts'));
const canBulk = computed(() => auth.hasPermission('BulkRenewContracts'));
const list = useExpiringContracts('');
const renewing = ref<{ contract: ContractView; settings: ContractSettings } | null>(null);

async function startRenew(id: string): Promise<void> {
    const [contract, settings] = await Promise.all([fetchContract(id), fetchContractSettings()]);
    if (contract) renewing.value = { contract, settings };
}

function renewed(): void {
    renewing.value = null;
    list.reload();
}
</script>

<template>
    <div class="expiring">
        <div v-if="canBulk" class="expiring__bulk">
            <RouterLink to="/bulk-operations/renewContracts">
                <MvButton variant="secondary">{{ t('contracts.expiring.bulk') }}</MvButton>
            </RouterLink>
        </div>
        <ExpiringContractsTable
            :list="list"
            :administrator-id="auth.administrator?.id ?? 'anonymous'"
            views-key="expiring-contracts"
            url-prefix=""
            :can-renew="canManage"
            @renew="startRenew"
        />
        <ContractRenewModal
            v-if="renewing"
            :contract="renewing.contract"
            :settings="renewing.settings"
            @close="renewing = null"
            @renewed="renewed"
        />
    </div>
</template>

<style scoped>
.expiring {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.expiring__bulk {
    display: flex;
    justify-content: flex-end;
}
</style>
