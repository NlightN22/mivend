<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvPanel } from '@mivend/ui-kit';
import { usePartnerCounterparties } from '../../composables/usePartnerCounterparties';
import { counterpartyCardPath } from '../../utils/counterpartyCard';

const SHOWN = 5;
const props = defineProps<{ partnerId: string; structureLink: RouteLocationRaw }>();
const { t } = useI18n();
const state = usePartnerCounterparties(toRef(props, 'partnerId'), SHOWN);
</script>

<template>
    <MvPanel
        :title="t('partners.view.overview.structure.title')"
        data-testid="partner-overview-structure"
    >
        <p class="overview-structure__hint">
            {{ t('partners.view.overview.structure.linked', { n: state.totalItems.value }) }}
        </p>
        <ul class="overview-structure__list">
            <li
                v-for="c in state.items.value"
                :key="c.counterpartyId"
                class="overview-structure__row"
            >
                <RouterLink
                    :to="counterpartyCardPath(c.counterpartyId, partnerId)"
                    class="overview-structure__name"
                    >{{ c.name }}</RouterLink
                >
                <span class="overview-structure__hint"
                    >{{ c.inn || '—' }} / {{ c.kpp || '—' }}</span
                >
            </li>
        </ul>
        <RouterLink :to="structureLink" class="overview-structure__all">{{
            t('partners.view.overview.structure.all', { n: state.totalItems.value })
        }}</RouterLink>
    </MvPanel>
</template>

<style scoped>
.overview-structure__list {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
}

.overview-structure__row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.overview-structure__name,
.overview-structure__all {
    color: var(--el-color-primary);
    text-decoration: none;
}

.overview-structure__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.overview-structure__all {
    display: block;
    margin-top: 12px;
}
</style>
