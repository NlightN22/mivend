<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MvButton, formatDocumentNumber, type FilterChip } from '@mivend/ui-kit';
import { fetchMechanismTemplates } from '../../api/mechanismTemplate';
import {
    filterTemplateRows,
    mechanismTemplateRows,
} from '../../components/settings/mechanismTemplateRows';
import {
    TEMPLATE_COLUMNS,
    TEMPLATE_HIDDEN,
} from '../../components/settings/settingsCatalogColumns';
import SettingsCatalogTable from '../../components/settings/SettingsCatalogTable.vue';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { useSettingsCatalog } from '../../composables/useSettingsCatalog';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const labels = useMechanismTemplateLabels();
const { items, loading, failed, filters, reload } = useSettingsCatalog(fetchMechanismTemplates);

const allRows = computed(() =>
    mechanismTemplateRows(items.value, { ...labels, number: formatDocumentNumber }),
);
const rows = computed(() => filterTemplateRows(allRows.value, filters.q, filters.view));
const chips = computed<FilterChip[]>(() =>
    ['all', 'published', 'draft', 'retired'].map(key => ({
        key,
        label: key === 'all' ? t('settingsCommercial.all') : labels.code('status', key),
        count: allRows.value.filter(row => key === 'all' || row.statusCode === key).length,
        countLoading: loading.value,
    })),
);
const open = (id: string): void => void router.push(`/commercial-terms/templates/${id}`);
</script>

<template>
    <div>
        <CommercialTermsTabs />
        <div class="catalog-head">
            <h1 class="catalog-title">
                {{ t('settingsCommercial.templates.title') }}
                <GlossaryHint term="mechanismTemplate" />
            </h1>
            <MvButton v-if="auth.hasPermission('ManageCommercialSettings')" @click="open('new')">{{
                t('mechanismTemplate.actions.create')
            }}</MvButton>
        </div>
        <p class="catalog-hint">{{ t('settingsCommercial.templates.hint') }}</p>
        <SettingsCatalogTable
            v-model:search="filters.q"
            v-model:view="filters.view"
            storage-key="settings-mechanism-templates-v1"
            :columns="TEMPLATE_COLUMNS"
            :hidden-by-default="TEMPLATE_HIDDEN"
            :rows="rows"
            :chips="chips"
            :loading="loading"
            :failed="failed"
            :search-placeholder="t('settingsCommercial.templates.searchPlaceholder')"
            @retry="reload"
            @open="open"
        />
    </div>
</template>

<style scoped>
.catalog-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 6px;
}
.catalog-title {
    margin: 0;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.catalog-hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
