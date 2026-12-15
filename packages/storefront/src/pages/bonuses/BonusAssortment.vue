<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { BonusProgram } from './useProgramProgress';

defineProps<{
    assortment: NonNullable<BonusProgram['assortment']>;
    progress: NonNullable<NonNullable<BonusProgram['progress']>['assortment']> | null;
}>();
const { t } = useI18n();
</script>

<template>
    <div class="bon-section" data-testid="bonus-assortment">
        <h3 class="bon-section__title">{{ t('bonuses.assortment.title') }}</h3>
        <p class="bon-fact">
            {{
                t('bonuses.assortment.condition', {
                    target: assortment.target,
                    total: assortment.items.length,
                })
            }}
        </p>
        <template v-if="progress">
            <p class="bon-fact">{{ t('bonuses.assortment.bought', progress) }}</p>
            <p class="bon-muted">
                {{ t(`bonuses.assortment.${progress.met ? 'met' : 'notMet'}`) }}
            </p>
            <template v-if="progress.missing.length">
                <p class="bon-muted">{{ t('bonuses.assortment.missing') }}</p>
                <ul class="bon-items">
                    <li v-for="(item, i) in progress.missing" :key="i">
                        {{ t(`bonuses.assortment.kind.${item.kind}`) }}: {{ item.name }}
                    </li>
                </ul>
            </template>
        </template>
        <ul v-else class="bon-items">
            <li v-for="(item, i) in assortment.items" :key="i">
                {{ t(`bonuses.assortment.kind.${item.kind}`) }}: {{ item.name }}
            </li>
        </ul>
    </div>
</template>

<style scoped>
.bon-items {
    margin: 0;
    padding-left: 18px;
    overflow-wrap: anywhere;
}
</style>
