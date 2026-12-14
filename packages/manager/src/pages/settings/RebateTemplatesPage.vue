<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FilterChip } from '@mivend/ui-kit';
import { fetchAllRebateTemplates } from '../../api/commercialSettings';
import {
    codeLabeler,
    filterCatalogRows,
    rebateTemplateRows,
} from '../../components/settings/commercialCatalogRows';
import {
    TEMPLATE_COLUMNS,
    TEMPLATE_HIDDEN,
} from '../../components/settings/settingsCatalogColumns';
import SettingsCatalogTable from '../../components/settings/SettingsCatalogTable.vue';
import { useSettingsCatalog } from '../../composables/useSettingsCatalog';

const { t, te } = useI18n();
const { items, loading, failed, filters, reload } = useSettingsCatalog(fetchAllRebateTemplates);
const allRows = computed(() => rebateTemplateRows(items.value, codeLabeler(t, te)));
const rows = computed(() =>
    filterCatalogRows(allRows.value, filters.q, filters.view, row => row.kindCode),
);
const chips = computed<FilterChip[]>(() =>
    ['all', 'agreement', 'program'].map(key => ({
        key,
        label: key === 'all' ? t('settingsCommercial.all') : t(`settingsCommercial.kind.${key}`),
        count: allRows.value.filter(row => key === 'all' || row.kindCode === key).length,
        countLoading: loading.value,
    })),
);
</script>

<template>
    <div>
        <h1 class="catalog-title">{{ t('settingsCommercial.templates.title') }}</h1>
        <p class="catalog-hint">{{ t('settingsCommercial.templates.hint') }}</p>
        <SettingsCatalogTable
            v-model:search="filters.q"
            v-model:view="filters.view"
            storage-key="settings-rebate-templates-v1"
            :columns="TEMPLATE_COLUMNS"
            :hidden-by-default="TEMPLATE_HIDDEN"
            :rows="rows"
            :chips="chips"
            :loading="loading"
            :failed="failed"
            :search-placeholder="t('settingsCommercial.templates.searchPlaceholder')"
            @retry="reload"
        />
    </div>
</template>

<style scoped>
.catalog-title {
    margin: 0 0 6px;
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
