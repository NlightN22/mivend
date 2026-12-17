<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { usePositionRolesPage } from '../../composables/usePositionRolesPage';
import type { PositionRoleRuleInput } from '../../api/generated/graphql';
import PositionRoleNameTest from '../../components/settings/PositionRoleNameTest.vue';
import PositionRoleProposalPanel from '../../components/settings/PositionRoleProposalPanel.vue';
import PositionRoleRuleModal from '../../components/settings/PositionRoleRuleModal.vue';
import PositionRoleRulesTable from '../../components/settings/PositionRoleRulesTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const page = usePositionRolesPage();
const proposal = ref<InstanceType<typeof PositionRoleProposalPanel> | null>(null);

async function onApply(inputs: PositionRoleRuleInput[]): Promise<void> {
    await page.applyAll(inputs);
    await proposal.value?.run();
}

onMounted(() => {
    if (authStore.hasPermission('ManageAccessControl')) void page.load();
});
</script>

<template>
    <div v-if="!authStore.hasPermission('ManageAccessControl')" class="position-roles__denied">
        <h1>{{ t('settingsAccess.notAuthorized') }}</h1>
        <p>{{ t('positionRoles.denied') }}</p>
    </div>

    <div v-else class="position-roles">
        <div class="position-roles__breadcrumb">{{ t('settingsAccess.breadcrumb') }}</div>
        <h1 class="position-roles__title">
            {{ t('positionRoles.title') }}
            <GlossaryHint term="positionRole" />
        </h1>

        <MvNotice v-if="page.error.value" variant="error">{{ page.error.value }}</MvNotice>

        <MvPanel :title="t('positionRoles.panel')">
            <template #subheader>
                <p class="position-roles__lead">{{ t('positionRoles.lead') }}</p>
            </template>
            <PositionRoleRulesTable
                :rules="page.rules.value"
                :loading="page.loading.value"
                @add="page.openForm(null)"
                @edit="page.openForm($event)"
                @remove="page.remove"
            />
        </MvPanel>

        <PositionRoleNameTest />
        <PositionRoleProposalPanel ref="proposal" :saving="page.saving.value" @apply="onApply" />

        <PositionRoleRuleModal
            v-if="page.formOpen.value"
            :rule="page.editing.value"
            :roles="page.roles.value"
            :positions="page.positions.value"
            :saving="page.saving.value"
            @close="page.formOpen.value = false"
            @save="page.submit"
        />
    </div>
</template>

<style scoped>
.position-roles {
    display: flex;
    flex-direction: column;
    gap: 18px;
}
.position-roles__lead {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}
.position-roles__breadcrumb {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}
.position-roles__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}
.position-roles__denied {
    padding: 60px 0;
    text-align: center;
    color: var(--el-text-color-secondary);
}
</style>
