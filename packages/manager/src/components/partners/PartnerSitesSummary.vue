<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvInDevelopment, MvNotice, MvPanel } from '@mivend/ui-kit';
import type { PartnerSiteCounts } from '../../api/partnerSiteCounts';

const props = defineProps<{ counts: PartnerSiteCounts | null; failed: boolean }>();
const { t } = useI18n();
const tiles = computed(() => [
    { key: 'total', value: props.counts?.total },
    { key: 'confirmed', value: props.counts?.confirmed },
    { key: 'needCheck', value: props.counts?.needCheck },
    { key: 'unconfirmed', value: props.counts?.unconfirmed },
]);
</script>

<template>
    <MvPanel :title="t('partners.view.sites.title')" data-testid="sites-summary">
        <p class="sites-summary__hint">{{ t('partners.view.sites.subtitle') }}</p>
        <MvNotice v-if="failed" variant="warning">{{
            t('partners.view.sites.countsFailed')
        }}</MvNotice>
        <div class="sites-summary__body">
            <ul class="sites-summary__tiles">
                <li v-for="tile in tiles" :key="tile.key" class="sites-summary__tile">
                    <strong :data-testid="`sites-count-${tile.key}`">{{
                        tile.value ?? '—'
                    }}</strong>
                    <span>{{ t(`partners.view.sites.stats.${tile.key}`) }}</span>
                </li>
            </ul>
            <div class="sites-summary__map" data-testid="sites-map">
                <span class="sites-summary__label">{{ t('partners.view.sites.map.title') }}</span>
                <MvInDevelopment :badge="t('common.inDevelopment')" />
                <span v-if="counts" class="sites-summary__hint">{{
                    t('partners.view.sites.map.onMap', {
                        n: counts.withCoordinates,
                        total: counts.total,
                    })
                }}</span>
            </div>
        </div>
        <div class="sites-summary__actions">
            <MvButton variant="secondary" native-type="button" disabled>{{
                t('partners.view.sites.addSite')
            }}</MvButton>
            <MvInDevelopment :badge="t('common.inDevelopment')" placeholder="" />
            <span class="sites-summary__label">{{ t('partners.view.sites.siteType') }}</span>
            <MvInDevelopment :badge="t('common.inDevelopment')" />
        </div>
    </MvPanel>
</template>

<style scoped>
.sites-summary__hint {
    margin: 0 0 12px;
    color: var(--app-text-grey);
    font-size: 13px;
}

.sites-summary__body {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(220px, 1fr);
    gap: 16px;
}

.sites-summary__tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 12px;
    list-style: none;
    margin: 0;
    padding: 0;
}

.sites-summary__tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 16px;
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-md, 12px);
}

.sites-summary__tile strong {
    font-size: 22px;
}

.sites-summary__tile span,
.sites-summary__label {
    color: var(--app-text-grey);
    font-size: 13px;
}

.sites-summary__map {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 6px;
    padding: 12px 16px;
    border: 1px dashed var(--app-border);
    border-radius: var(--app-radius-md, 12px);
}

.sites-summary__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-top: 16px;
}

@media (max-width: 800px) {
    .sites-summary__body {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
