<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FilterChip } from '@mivend/ui-kit';
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import SettingsCatalogTable from '../../components/settings/SettingsCatalogTable.vue';
import { METRIC_COLUMNS } from '../../components/settings/settingsCatalogColumns';
import { metricRows } from '../../components/settings/setupCatalogRows';
import {
    fetchMechanismTemplateOptions,
    fetchMechanismTemplates,
} from '../../api/mechanismTemplate';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { useSettingsCatalog } from '../../composables/useSettingsCatalog';

const { t } = useI18n();
const labels = useMechanismTemplateLabels();
const { items, loading, failed, filters, reload } = useSettingsCatalog(async () => {
    const [options, templates] = await Promise.all([
        fetchMechanismTemplateOptions(),
        fetchMechanismTemplates(),
    ]);
    return metricRows(options, templates, labels.code, labels.templateName, calculated =>
        t(`setupCatalogs.metrics.${calculated ? 'calculated' : 'notCalculated'}`),
    );
});
const rows = computed(() =>
    items.value.filter(
        row =>
            (filters.view === 'all' || row.calculated === (filters.view === 'calculated')) &&
            row.name.toLocaleLowerCase().includes(filters.q.trim().toLocaleLowerCase()),
    ),
);
const chips = computed<FilterChip[]>(() =>
    ['all', 'calculated', 'notCalculated'].map(key => ({
        key,
        label: key === 'all' ? t('settingsCommercial.all') : t(`setupCatalogs.metrics.${key}`),
        count: items.value.filter(row => key === 'all' || row.calculated === (key === 'calculated'))
            .length,
        countLoading: loading.value,
    })),
);
</script>

<template>
    <div>
        <CommercialTermsTabs />
        <h1 class="catalog-title">
            {{ t('setupCatalogs.metrics.title') }}
            <GlossaryHint term="setupMetrics" />
        </h1>
        <p class="catalog-hint">{{ t('setupCatalogs.metrics.hint') }}</p>
        <SettingsCatalogTable
            v-model:search="filters.q"
            v-model:view="filters.view"
            storage-key="setup-metrics-v1"
            :columns="METRIC_COLUMNS"
            :hidden-by-default="[]"
            :rows="rows"
            :chips="chips"
            :loading="loading"
            :failed="failed"
            :search-placeholder="t('setupCatalogs.metrics.searchPlaceholder')"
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
