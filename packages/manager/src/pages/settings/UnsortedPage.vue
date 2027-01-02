<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useUnsorted } from '../../composables/useUnsorted';
import UnsortedAdministratorsTable from '../../components/settings/UnsortedAdministratorsTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const allowed =
    authStore.hasPermission('ManageVisibilityGrants') ||
    authStore.hasPermission('ManageAccessControl');
const u = useUnsorted();
const administratorId = authStore.administrator?.id ?? 'anonymous';

watch([u.administratorPage, u.administratorPageSize], () => void u.loadAdministrators());

onMounted(() => {
    if (!allowed) return;
    void u.loadAdministrators();
});
</script>

<template>
    <div v-if="!allowed" class="unsorted-page__denied">
        <h1>{{ t('settingsAccess.notAuthorized') }}</h1>
        <p>{{ t('settingsAccess.unsorted.denied') }}</p>
    </div>

    <div v-else class="unsorted-page">
        <div class="unsorted-page__breadcrumb">{{ t('settingsAccess.breadcrumb') }}</div>
        <h1 class="unsorted-page__title">
            {{ t('settingsAccess.unsorted.title') }}
            <GlossaryHint term="unsortedData" />
        </h1>

        <MvNotice variant="info">
            {{ t('settingsAccess.unsorted.info') }}
        </MvNotice>
        <MvNotice v-if="u.error.value" variant="error">{{ u.error.value }}</MvNotice>

        <MvPanel :title="t('settingsAccess.unsorted.administratorsPanel')">
            <UnsortedAdministratorsTable
                :items="u.administrators.value"
                :loading="u.administratorsLoading.value"
                :total-items="u.administratorTotal.value"
                :page="u.administratorPage.value"
                :page-size="u.administratorPageSize.value"
                :administrator-id="administratorId"
                @update:page="u.administratorPage.value = $event"
                @update:page-size="u.administratorPageSize.value = $event"
            />
        </MvPanel>
    </div>
</template>

<style scoped>
.unsorted-page {
    display: flex;
    flex-direction: column;
    gap: 18px;
}

.unsorted-page__breadcrumb {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.unsorted-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.unsorted-page__denied {
    padding: 60px 0;
    text-align: center;
    color: var(--el-text-color-secondary);
}
</style>
