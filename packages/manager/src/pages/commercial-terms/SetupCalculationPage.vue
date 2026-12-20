<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, type FilterChip } from '@mivend/ui-kit';
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import SettingsCatalogTable from '../../components/settings/SettingsCatalogTable.vue';
import { PARAMETER_COLUMNS } from '../../components/settings/settingsCatalogColumns';
import { PARAMETER_KINDS, parameterRows } from '../../components/settings/setupCatalogRows';
import { fetchMechanismTemplateOptions } from '../../api/mechanismTemplate';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { useSettingsCatalog } from '../../composables/useSettingsCatalog';

const { t } = useI18n();
const labels = useMechanismTemplateLabels();
const kindLabel = (kind: string): string => t(`setupCatalogs.calculation.kind.${kind}`);
const { items, loading, failed, filters, reload } = useSettingsCatalog(async () =>
    parameterRows(await fetchMechanismTemplateOptions(), labels.code, kindLabel),
);
const rows = computed(() =>
    items.value.filter(
        row =>
            (filters.view === 'all' || row.kind === filters.view) &&
            row.name.toLocaleLowerCase().includes(filters.q.trim().toLocaleLowerCase()),
    ),
);
const chips = computed<FilterChip[]>(() =>
    ['all', ...PARAMETER_KINDS].map(key => ({
        key,
        label: key === 'all' ? t('settingsCommercial.all') : kindLabel(key),
        count: items.value.filter(row => key === 'all' || row.kind === key).length,
        countLoading: loading.value,
    })),
);
</script>

<template>
    <div>
        <CommercialTermsTabs />
        <h1 class="catalog-title">
            {{ t('setupCatalogs.calculation.title') }}
            <GlossaryHint term="setupCalculation" />
        </h1>
        <p class="catalog-hint">{{ t('setupCatalogs.calculation.hint') }}</p>
        <MvNotice variant="info" class="catalog-note" data-testid="publication-note">{{
            t('setupCatalogs.calculation.publicationNote')
        }}</MvNotice>
        <SettingsCatalogTable
            v-model:search="filters.q"
            v-model:view="filters.view"
            storage-key="setup-calculation-v1"
            :columns="PARAMETER_COLUMNS"
            :hidden-by-default="[]"
            :rows="rows"
            :chips="chips"
            :loading="loading"
            :failed="failed"
            :search-placeholder="t('setupCatalogs.calculation.searchPlaceholder')"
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
.catalog-note {
    max-width: 720px;
    margin-bottom: 14px;
}
</style>
