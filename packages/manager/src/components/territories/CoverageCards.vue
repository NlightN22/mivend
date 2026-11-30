<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvKpiCard, MvKpiCarousel } from '@mivend/ui-kit';
import type { CoverageCard } from '../../api/territoryCoverage';

defineProps<{ cards: CoverageCard[]; failed: boolean }>();
defineEmits<{ retry: [] }>();
const { t } = useI18n();

const title = (card: CoverageCard): string =>
    `${card.departmentName ?? card.departmentErpId ?? t('territories.coverage.noDepartment')} · ${card.channelName}`;
</script>

<template>
    <MvErrorState
        v-if="failed"
        :title="t('territories.coverage.cardsFailedTitle')"
        :message="t('territories.coverage.cardsFailedMessage')"
        @retry="$emit('retry')"
    />
    <MvKpiCarousel v-else-if="cards.length">
        <MvKpiCard
            v-for="card in cards"
            :key="`${card.departmentErpId}:${card.channelId}`"
            :label="title(card)"
            :value="card.withoutTerritory"
            :caption="
                t('territories.coverage.cardCaption', {
                    total: card.total,
                    covered: card.withTerritory,
                })
            "
            :accent="card.withoutTerritory > 0"
            :to="`/territories/coverage?cchannel=${card.channelId}`"
        />
    </MvKpiCarousel>
    <p v-else class="coverage-empty">{{ t('territories.coverage.noCards') }}</p>
</template>

<style scoped>
.coverage-empty {
    color: var(--app-text-grey);
}
</style>
