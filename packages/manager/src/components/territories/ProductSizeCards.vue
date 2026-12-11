<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvKpiCard, MvKpiCarousel, MvNotice, MvSkeleton } from '@mivend/ui-kit';
import { fetchProductSize, nearPairLimit, type ProductSize } from '../../api/territoryProductPass';
import { formatDateTime } from '../../i18n/format';

const { t, n } = useI18n();
const size = ref<ProductSize | null>(null);
const loaded = ref(false);
const failed = ref(false);

async function load(): Promise<void> {
    try {
        size.value = await fetchProductSize();
        failed.value = false;
        loaded.value = true;
    } catch (e) {
        console.warn('[territories] could not load the size of the product pairs table:', e);
        failed.value = true;
    }
}

onMounted(load);
</script>

<template>
    <h2 class="product-size__title">{{ t('territoryProduct.size.title') }}</h2>
    <p class="product-size__hint">{{ t('territoryProduct.size.hint') }}</p>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="failed"
        :title="t('territoryProduct.size.failedTitle')"
        :message="t('territoryProduct.uncovered.failedMessage')"
        @retry="load"
    />
    <MvSkeleton v-else-if="!loaded" />
    <MvNotice v-else-if="!size">{{ t('territoryProduct.size.notMeasured') }}</MvNotice>
    <template v-else>
        <MvKpiCarousel>
            <MvKpiCard
                :label="t('territoryProduct.size.largest')"
                :value="n(size.largestPairs)"
                :caption="
                    size.largestTerritoryName
                        ? t('territoryProduct.size.largestNamed', {
                              limit: n(size.pairsLimit),
                              territory: size.largestTerritoryName,
                          })
                        : t('territoryProduct.size.largestCaption', { limit: n(size.pairsLimit) })
                "
                :accent="nearPairLimit(size)"
            />
            <MvKpiCard :label="t('territoryProduct.size.counted')" :value="n(size.countedPairs)" />
            <MvKpiCard :label="t('territoryProduct.size.rows')" :value="n(size.totalRows)" />
        </MvKpiCarousel>
        <p class="product-size__hint">
            {{
                t('territoryProduct.size.measuredAt', {
                    date: formatDateTime(String(size.measuredAt)),
                })
            }}
        </p>
    </template>
</template>

<style scoped>
.product-size__title {
    margin: 8px 0 0;
    font-size: 18px;
}

.product-size__hint {
    margin: 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
