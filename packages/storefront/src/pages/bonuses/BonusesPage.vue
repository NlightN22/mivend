<script setup lang="ts">
import { onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState } from '@mivend/ui-kit';
import AccountSidebar from '../account/AccountSidebar.vue';
import BonusAgreementCard from './BonusAgreementCard.vue';
import { useBonuses } from './useBonuses';

const { t } = useI18n();
const { cards, loading, failed, load } = useBonuses();

onMounted(load);
</script>

<template>
    <div class="bon-page">
        <AccountSidebar />

        <section class="bon-content">
            <h1 class="bon-title">{{ t('bonuses.title') }}</h1>
            <p class="bon-subtitle">{{ t('bonuses.subtitle') }}</p>

            <div v-if="loading" class="bon-muted">{{ t('common.loading') }}</div>
            <MvErrorState
                v-else-if="failed"
                :title="t('bonuses.loadError')"
                :retry-label="t('common.retry')"
                @retry="load"
            />
            <div v-else-if="!cards.length" class="bon-empty">
                <strong>{{ t('bonuses.empty.title') }}</strong>
                <p class="bon-muted">{{ t('bonuses.empty.text') }}</p>
            </div>
            <div v-else class="bon-list">
                <BonusAgreementCard v-for="c in cards" :key="c.agreement.uuid" :card="c" />
            </div>
        </section>
    </div>
</template>

<style src="./BonusesPage.css"></style>
