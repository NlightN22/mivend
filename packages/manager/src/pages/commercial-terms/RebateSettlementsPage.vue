<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import {
    SETTLEMENT_DEFAULT_SORT,
    useRebateSettlementsList,
} from '../../composables/useRebateRegisters';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import RebateSettlementsTable from '../../components/commercial-terms/RebateSettlementsTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useRebateSettlementsList();
</script>

<template>
    <CommercialTermsShell
        :title="t('commercialTerms.settlements.title')"
        :hint="t('commercialTerms.settlements.hint')"
    >
        <RebateSettlementsTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
            :default-sort="SETTLEMENT_DEFAULT_SORT"
        />
    </CommercialTermsShell>
</template>
