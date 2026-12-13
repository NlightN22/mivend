<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { usePartnerTerritories } from '../../composables/usePartnerTerritories';

const SHOWN = 5;
const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const state = usePartnerTerritories(toRef(props, 'partnerId'), SHOWN);
</script>

<template>
    <MvPanel
        :title="t('partners.view.overview.territories.title')"
        data-testid="partner-overview-territories"
    >
        <p v-if="state.failed.value" class="overview-territories__hint">
            {{ t('partners.view.overview.territories.failed') }}
        </p>
        <template v-else>
            <p class="overview-territories__hint">
                {{
                    state.totalItems.value
                        ? t('partners.view.overview.territories.count', {
                              n: state.totalItems.value,
                          })
                        : t('partners.view.overview.territories.none')
                }}
            </p>
            <ul class="overview-territories__list">
                <li v-for="m in state.items.value" :key="m.id" class="overview-territories__row">
                    <RouterLink
                        :to="`/territories/${m.territoryId}`"
                        class="overview-territories__name"
                        >{{ m.territoryName }}</RouterLink
                    >
                    <MvStatusBadge variant="neutral">{{
                        t(`territories.type.${m.kind}`)
                    }}</MvStatusBadge>
                    <span class="overview-territories__since">{{
                        t('partners.view.overview.territories.since', {
                            date: formatDate(m.validFrom),
                        })
                    }}</span>
                </li>
            </ul>
            <p v-if="state.totalItems.value > SHOWN" class="overview-territories__hint">
                {{
                    t('partners.view.overview.territories.more', {
                        n: state.totalItems.value - SHOWN,
                    })
                }}
            </p>
        </template>
    </MvPanel>
</template>

<style scoped>
.overview-territories__list {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
}

.overview-territories__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.overview-territories__name {
    flex: 1 1 200px;
    overflow-wrap: anywhere;
}

.overview-territories__hint,
.overview-territories__since {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
