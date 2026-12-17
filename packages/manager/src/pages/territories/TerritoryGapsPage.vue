<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import {
    fetchPartnerGaps,
    fetchTerritoryOverlaps,
    GAP_SORT_FIELDS,
    OVERLAP_SORT_FIELDS,
    type PartnerGap,
    type TerritoryOverlap,
} from '../../api/territoryGaps';
import { useGapList, type GapSort } from '../../composables/useGapList';
import GapTable from '../../components/territories/GapTable.vue';
import {
    buildOverlapColumns,
    buildPartnerGapColumns,
} from '../../components/territories/territoryGapColumns';

const { t } = useI18n();
const authStore = useAuthStore();
const admin = computed(() => authStore.administrator?.id ?? 'anonymous');

const gapColumns = buildPartnerGapColumns();
const overlapColumns = buildOverlapColumns();
const gapSort: GapSort = { field: 'uncovered', dir: 'DESC' };
const overlapSort: GapSort = { field: 'products', dir: 'DESC' };

const gaps = useGapList<PartnerGap>({
    prefix: 'g',
    columns: gapColumns,
    sortFields: GAP_SORT_FIELDS,
    defaultSort: gapSort,
    fetch: options => fetchPartnerGaps(options),
});
const overlaps = useGapList<TerritoryOverlap>({
    prefix: 'o',
    columns: overlapColumns,
    sortFields: OVERLAP_SORT_FIELDS,
    defaultSort: overlapSort,
    fetch: options => fetchTerritoryOverlaps(options),
});

const gapRows = computed(() =>
    gaps.items.value.map(item => ({
        id: `${item.partnerId}:${item.channelId}`,
        partner: `${item.partnerNumber} ${item.partnerName}`,
        channel: item.channelName,
        inTerritory: item.inTerritory,
        products: item.uncoveredProducts,
        item,
    })),
);
const overlapRows = computed(() =>
    overlaps.items.value.map(item => ({
        id: `${item.territoryId}:${item.otherTerritoryId}`,
        territory: item.territoryName,
        otherTerritory: item.otherTerritoryName,
        channel: item.channelName,
        partner: `${item.partnerNumber} ${item.partnerName}`,
        products: item.products,
        item,
    })),
);
</script>

<template>
    <div class="territory-gaps-page">
        <div>
            <div class="territory-gaps-page__breadcrumb">{{ t('territoryGaps.breadcrumb') }}</div>
            <h1 class="territory-gaps-page__title">
                {{ t('territoryGaps.title') }}
                <GlossaryHint term="territoryGap" />
            </h1>
            <p class="territory-gaps-page__hint">{{ t('territoryGaps.hint') }}</p>
        </div>
        <h2 class="territory-gaps-page__subtitle">{{ t('territoryGaps.overlaps.title') }}</h2>
        <p class="territory-gaps-page__hint">{{ t('territoryGaps.overlaps.hint') }}</p>
        <GapTable
            :state="overlaps"
            :columns="overlapColumns"
            :rows="overlapRows"
            :state-key="`territory-overlaps-v1:${admin}`"
            :default-sort="overlapSort"
            :empty-message="t('territoryGaps.overlaps.empty')"
            :failed-title="t('territoryGaps.overlaps.failedTitle')"
        >
            <template #cell-territory="{ data }">
                <RouterLink
                    class="mv-cell-id mv-cell-link"
                    :to="`/territories/${data.item.territoryId}`"
                    >{{ data.item.territoryName }}</RouterLink
                >
            </template>
            <template #cell-otherTerritory="{ data }">
                <RouterLink
                    class="mv-cell-link"
                    :to="`/territories/${data.item.otherTerritoryId}`"
                    >{{ data.item.otherTerritoryName }}</RouterLink
                >
            </template>
            <template #cell-partner="{ data }">
                <RouterLink class="mv-cell-link" :to="`/partners/${data.item.partnerId}`">
                    {{ data.item.partnerNumber }} {{ data.item.partnerName }}
                </RouterLink>
                <span v-if="data.item.partners > 1">
                    {{ t('territoryGaps.overlaps.morePartners', { n: data.item.partners - 1 }) }}
                </span>
            </template>
        </GapTable>
        <h2 class="territory-gaps-page__subtitle">{{ t('territoryGaps.gaps.title') }}</h2>
        <p class="territory-gaps-page__hint">{{ t('territoryGaps.gaps.hint') }}</p>
        <GapTable
            :state="gaps"
            :columns="gapColumns"
            :rows="gapRows"
            :state-key="`territory-gaps-v1:${admin}`"
            :default-sort="gapSort"
            :empty-message="t('territoryGaps.gaps.empty')"
            :failed-title="t('territoryGaps.gaps.failedTitle')"
        >
            <template #cell-partner="{ data }">
                <RouterLink class="mv-cell-id mv-cell-link" :to="`/partners/${data.item.partnerId}`"
                    >{{ data.item.partnerNumber }} {{ data.item.partnerName }}</RouterLink
                >
            </template>
            <template #cell-inTerritory="{ data }">
                <MvStatusBadge :variant="data.item.inTerritory ? 'success' : 'warning'">{{
                    t(
                        data.item.inTerritory
                            ? 'territoryGaps.gaps.placed'
                            : 'territoryGaps.gaps.unplaced',
                    )
                }}</MvStatusBadge>
            </template>
        </GapTable>
    </div>
</template>

<style scoped>
.territory-gaps-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.territory-gaps-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.territory-gaps-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.territory-gaps-page__hint {
    margin: 6px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}

.territory-gaps-page__subtitle {
    margin: 8px 0 0;
    font-size: 18px;
}

@media (max-width: 800px) {
    .territory-gaps-page__breadcrumb {
        display: none;
    }

    .territory-gaps-page__title {
        font-size: 22px;
    }
}
</style>
