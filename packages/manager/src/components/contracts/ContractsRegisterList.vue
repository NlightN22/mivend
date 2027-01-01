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
import { useContractsRegister } from '../../composables/useContractsRegister';
import ContractRenewModal from './ContractRenewModal.vue';
import ContractsRegisterTable from './ContractsRegisterTable.vue';

const { t } = useI18n();
const auth = useAuthStore();
const canManage = computed(() => auth.hasPermission('ManageContracts'));
const canBulk = computed(() => auth.hasPermission('BulkRenewContracts'));
const list = useContractsRegister('');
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
    <div class="register">
        <div v-if="canBulk" class="register__bulk">
            <RouterLink to="/bulk-operations/renewContracts">
                <MvButton variant="secondary">{{ t('contracts.expiring.bulk') }}</MvButton>
            </RouterLink>
        </div>
        <ContractsRegisterTable
            :list="list"
            :administrator-id="auth.administrator?.id ?? 'anonymous'"
            views-key="contracts-register"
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
.register {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.register__bulk {
    display: flex;
    justify-content: flex-end;
}
</style>
