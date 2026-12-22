<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MvErrorState, MvNotice, MvPermissionButton } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { useRebatePrograms } from '../../composables/useRebatePrograms';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import RebateProgramsTable from '../../components/commercial-terms/RebateProgramsTable.vue';
import OwnershipSwitch from '../../components/commercial-terms/OwnershipSwitch.vue';

const { t } = useI18n();
const router = useRouter();
const createGate = usePermissionGate('ManageRebateProgram');
const list = useRebatePrograms();
</script>

<template>
    <CommercialTermsShell
        term="rebateProgram"
        :title="t('commercialTerms.programs.title')"
        :hint="t('commercialTerms.programs.hint')"
    >
        <p>
            <MvPermissionButton
                :allowed="createGate.allowed.value"
                :reason="createGate.reason.value"
                native-type="button"
                data-testid="program-create"
                @click="router.push('/commercial-terms/rebate-programs/new')"
                >{{ t('commercialTerms.programs.create') }}</MvPermissionButton
            >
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
