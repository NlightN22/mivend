<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useRebatePrograms } from '../../composables/useRebatePrograms';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import RebateProgramsTable from '../../components/commercial-terms/RebateProgramsTable.vue';
import OwnershipSwitch from '../../components/commercial-terms/OwnershipSwitch.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useRebatePrograms();
</script>

<template>
    <CommercialTermsShell
        term="rebateProgram"
        :title="t('commercialTerms.programs.title')"
        :hint="t('commercialTerms.programs.hint')"
    >
        <p v-if="authStore.hasPermission('ManageRebateProgram')">
            <RouterLink to="/commercial-terms/rebate-programs/new" data-testid="program-create">
                <MvButton native-type="button">{{ t('commercialTerms.programs.create') }}</MvButton>
            </RouterLink>
        </p>
        <OwnershipSwitch v-model="list.ownership.value" />
        <MvErrorState
            v-if="list.failed.value"
            :retry-label="t('common.retry')"
            :title="t('commercialTerms.programs.loadFailedTitle')"
            :message="t('commercialTerms.programs.loadFailedMessage')"
            @retry="list.reload"
        />
        <p v-else-if="!list.loading.value && list.items.value.length === 0">
            {{ t('commercialTerms.programs.empty') }}
        </p>
        <template v-else>
            <RebateProgramsTable :items="list.items.value" :templates="list.templates.value" />
            <MvNotice v-if="list.full.value" variant="info" data-testid="programs-latest">{{
                t('commercialTerms.programs.latest', { n: list.take })
            }}</MvNotice>
        </template>
    </CommercialTermsShell>
</template>
