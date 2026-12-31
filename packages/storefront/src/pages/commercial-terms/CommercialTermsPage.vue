<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPagination, useUrlState } from '@mivend/ui-kit';
import AccountSidebar from '../account/AccountSidebar.vue';
import { usePaginationLabels } from '../../composables/usePaginationLabels';
import CommercialTermCard from './CommercialTermCard.vue';
import { useCommercialTerms } from './useCommercialTerms';

const { t } = useI18n();
const paginationLabels = usePaginationLabels();
const { terms, totalItems, loading, failed, load } = useCommercialTerms();

const PAGE_SIZE = 20;
const { page } = useUrlState({}, {});

function reload(): void {
    void load((page.value - 1) * PAGE_SIZE, PAGE_SIZE);
}

watch(page, reload);
onMounted(reload);
</script>

<template>
    <div class="terms-page">
        <AccountSidebar />

        <section class="terms-page__content">
            <h1 class="terms-page__title">
                {{ t('commercialTerms.title') }}<GlossaryHint term="commercialTerms" />
            </h1>
            <p class="terms-page__subtitle">{{ t('commercialTerms.subtitle') }}</p>

            <div v-if="loading" class="terms-page__state">{{ t('common.loading') }}</div>
            <div v-else-if="failed" class="terms-page__state">
                {{ t('commercialTerms.failed') }}
            </div>
            <div v-else-if="!terms.length" class="terms-page__state">
                {{ t('commercialTerms.empty') }}
            </div>
            <template v-else>
                <div class="terms-page__list">
                    <CommercialTermCard v-for="term in terms" :key="term.uuid" :term="term" />
                </div>
                <MvPagination
                    v-bind="paginationLabels"
                    :page="page"
                    :page-size="PAGE_SIZE"
                    :total="totalItems"
                    @update:page="page = $event"
                />
            </template>
        </section>
    </div>
</template>

<style scoped>
.terms-page {
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    gap: 24px;
    align-items: start;
    max-width: 1440px;
    margin: 0 auto;
    padding: 24px 28px 56px;
}

.terms-page__content {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
}

.terms-page__title {
    margin: 0;
    font-size: clamp(34px, 3.6vw, 50px);
    line-height: 0.98;
    letter-spacing: -0.055em;
}

.terms-page__subtitle {
    margin: 0;
    color: var(--app-nav-label);
    font-size: 14px;
    line-height: 1.45;
}

.terms-page__state {
    text-align: center;
    padding: 48px 24px;
    color: var(--app-nav-label);
    font-size: 15px;
}

.terms-page__list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
}

@media (max-width: 960px) {
    .terms-page {
        grid-template-columns: minmax(0, 1fr);
        padding-left: 16px;
        padding-right: 16px;
    }
}

@media (max-width: 640px) {
    .terms-page__list {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
