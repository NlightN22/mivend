<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvFilterChips, MvPanel, type FilterChip } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useMarketingList } from '../../composables/useMarketingList';
import {
    BLANK_MARKETING_FILTERS,
    MARKETING_VIEWS,
    MARKETING_VIEW_VARIANT,
    type MarketingView,
} from '../../api/marketingList';
import MarketingActivitiesTable from '../../components/marketing/MarketingActivitiesTable.vue';
import MarketingActivityForm from '../../components/marketing/MarketingActivityForm.vue';

const { t } = useI18n();
const router = useRouter();
const authStore = useAuthStore();
const list = useMarketingList();
const showForm = ref(false);
const canCreate = computed(() => authStore.hasPermission('RequestDiscountGrantApproval'));

const chips = computed<FilterChip[]>(() =>
    MARKETING_VIEWS.map(v => ({
        key: v.key,
        label: v.label,
        variant: MARKETING_VIEW_VARIANT[v.key],
        count: list.counts.value?.[v.key],
        countLoading: list.countsLoading.value,
    })),
);

function selectView(view: string): void {
    list.filters.value = {
        ...BLANK_MARKETING_FILTERS,
        ...list.filters.value,
        view: view as MarketingView,
    };
}
function created(id: string): void {
    showForm.value = false;
    void router.push(`/commercial-terms/marketing/${id}`);
}
</script>

<template>
    <div class="marketing-page">
        <div>
            <div class="marketing-page__breadcrumb">{{ t('marketing.page.breadcrumb') }}</div>
            <h1 class="marketing-page__title">{{ t('marketing.page.title') }}</h1>
        </div>

        <MvPanel v-if="showForm" :title="t('marketing.form.title')">
            <MarketingActivityForm @created="created" @cancel="showForm = false" />
        </MvPanel>

        <MarketingActivitiesTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
            :can-create="canCreate"
            @new="showForm = true"
        >
            <template #view-chips>
                <MvFilterChips
                    :chips="chips"
                    :active="list.filters.value.view"
                    @select="selectView"
                />
            </template>
        </MarketingActivitiesTable>
    </div>
</template>

<style scoped>
.marketing-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.marketing-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.marketing-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .marketing-page__breadcrumb {
        display: none;
    }

    .marketing-page__title {
        font-size: 22px;
    }
}
</style>
