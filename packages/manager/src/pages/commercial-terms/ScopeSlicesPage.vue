<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FilterChip } from '@mivend/ui-kit';
import { fetchScopeSlices } from '../../api/commercialSettings';
import {
    codeLabeler,
    filterCatalogRows,
    scopeSliceRows,
} from '../../components/settings/commercialCatalogRows';
import { SLICE_COLUMNS, SLICE_HIDDEN } from '../../components/settings/settingsCatalogColumns';
import SettingsCatalogTable from '../../components/settings/SettingsCatalogTable.vue';
import { useSettingsCatalog } from '../../composables/useSettingsCatalog';

const { t, te } = useI18n();
const { items, loading, failed, filters, reload } = useSettingsCatalog(fetchScopeSlices);
const allRows = computed(() => scopeSliceRows(items.value, codeLabeler(t, te)));
const rows = computed(() =>
    filterCatalogRows(allRows.value, filters.q, filters.view, row => row.subjectCode),
);
const chips = computed<FilterChip[]>(() =>
    ['all', 'counterparty', 'partner', 'product', 'order'].map(key => ({
        key,
        label: key === 'all' ? t('settingsCommercial.all') : t(`settingsCommercial.subject.${key}`),
        count: allRows.value.filter(row => key === 'all' || row.subjectCode === key).length,
        countLoading: loading.value,
    })),
);
</script>

<template>
    <div>
        <CommercialTermsTabs />
        <h1 class="catalog-title">
            {{ t('settingsCommercial.slices.title') }}
            <GlossaryHint term="scopeSlice" />
        </h1>
        <p class="catalog-hint">{{ t('settingsCommercial.slices.hint') }}</p>
        <SettingsCatalogTable
            v-model:search="filters.q"
            v-model:view="filters.view"
            storage-key="settings-scope-slices-v1"
            :columns="SLICE_COLUMNS"
            :hidden-by-default="SLICE_HIDDEN"
            :rows="rows"
            :chips="chips"
            :loading="loading"
            :failed="failed"
            :search-placeholder="t('settingsCommercial.slices.searchPlaceholder')"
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
