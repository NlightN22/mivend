<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import {
    AGREEMENT_DEFAULT_SORT,
    useRebateAgreementsList,
} from '../../composables/useRebateRegisters';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import OwnershipSwitch from '../../components/commercial-terms/OwnershipSwitch.vue';
import RebateAgreementsTable from '../../components/commercial-terms/RebateAgreementsTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useRebateAgreementsList();
</script>

<template>
    <CommercialTermsShell
        term="rebateAgreement"
        :title="t('commercialTerms.rebates.title')"
        :hint="t('commercialTerms.rebates.hint')"
    >
        <OwnershipSwitch v-model="list.ownership.value" />
        <RebateAgreementsTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
            :default-sort="AGREEMENT_DEFAULT_SORT"
        />
    </CommercialTermsShell>
</template>
