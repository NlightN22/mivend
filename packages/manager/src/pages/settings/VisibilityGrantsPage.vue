<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useUrlSyncedState } from '../../composables/useUrlSyncedState';
import { useVisibilityGrants } from '../../composables/useVisibilityGrants';
import VisibilityGrantModal from '../../components/settings/VisibilityGrantModal.vue';
import VisibilityGrantsDataTable from '../../components/settings/VisibilityGrantsDataTable.vue';
import type { GrantInput } from '../../api/visibilityGrants';

const { t } = useI18n();
const authStore = useAuthStore();
const allowed =
    authStore.hasPermission('ManageVisibilityGrants') ||
    authStore.hasPermission('ManageAccessControl');
const state = useVisibilityGrants();
const {
    rows,
    totalItems,
    page,
    pageSize,
    status,
    excludeStatus,
    search,
    error,
    loading,
    administrators,
} = state;

const URL_DEFAULTS = { status: '', notStatus: '', search: '', pageSize: '20' };
const { fromQuery, toQuery } = useUrlSyncedState(URL_DEFAULTS);
{
    const parsed = { ...URL_DEFAULTS };
    fromQuery(parsed, page);
    status.value = parsed.status.split(',').filter(Boolean);
    excludeStatus.value = parsed.notStatus.split(',').filter(Boolean);
    search.value = parsed.search;
    pageSize.value = Number(parsed.pageSize);
}

watch([status, excludeStatus, search, pageSize], () => {
    page.value = 1;
});
watch([page, status, excludeStatus, search, pageSize], () => {
    void state.load();
    toQuery(
        {
            status: status.value.join(','),
            notStatus: excludeStatus.value.join(','),
            search: search.value,
            pageSize: String(pageSize.value),
        },
        page,
    );
});

const adding = ref(false);
const saving = ref(false);
async function onSave(input: GrantInput): Promise<void> {
    saving.value = true;
    if (await state.grant(input)) adding.value = false;
    saving.value = false;
}

onMounted(() => {
    if (!allowed) return;
    void state.load();
    void state.loadAdministrators();
});
</script>

<template>
    <div v-if="!allowed" class="visibility-grants-page__denied">
        <h1>{{ t('settingsAccess.notAuthorized') }}</h1>
        <p>{{ t('settingsAccess.grants.denied') }}</p>
    </div>

    <div v-else class="visibility-grants-page">
        <div class="visibility-grants-page__breadcrumb">{{ t('settingsAccess.breadcrumb') }}</div>
        <h1 class="visibility-grants-page__title">{{ t('settingsAccess.grants.title') }}</h1>

        <MvNotice variant="info">
            {{ t('settingsAccess.grants.info') }}
        </MvNotice>
        <MvNotice v-if="error && !adding" variant="error">{{ error }}</MvNotice>

        <VisibilityGrantsDataTable
            :grants="rows"
            :loading="loading"
            :total-items="totalItems"
            :page="page"
            :page-size="pageSize"
            :status-filter="status"
            :exclude-status-filter="excludeStatus"
            :search-filter="search"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
            @update:filters="
                f => (
                    (status = f.statuses),
                    (excludeStatus = f.excludeStatuses),
                    (search = f.search)
                )
            "
            @update:page="page = $event"
            @update:page-size="pageSize = $event"
            @revoke="(g, reason) => state.revoke(g.id, reason)"
        >
            <template #toolbar-end>
                <MvButton size="sm" @click="adding = true">{{
                    t('settingsAccess.grants.add')
                }}</MvButton>
            </template>
        </VisibilityGrantsDataTable>

        <VisibilityGrantModal
            v-if="adding"
            :administrators="administrators"
            :error="error"
            :saving="saving"
            @close="adding = false"
            @save="onSave"
        />
    </div>
</template>

<style scoped>
.visibility-grants-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.visibility-grants-page__breadcrumb {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.visibility-grants-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.visibility-grants-page__denied {
    padding: 60px 0;
    text-align: center;
    color: var(--el-text-color-secondary);
}
</style>
