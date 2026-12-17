<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvFilterChips, type FilterChip } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useMarketingList } from '../../composables/useMarketingList';
import {
    BLANK_MARKETING_FILTERS,
    MARKETING_VIEWS,
    MARKETING_VIEW_VARIANT,
    type MarketingView,
} from '../../api/marketingList';
import MarketingActivitiesTable from '../../components/marketing/MarketingActivitiesTable.vue';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import OwnershipSwitch from '../../components/commercial-terms/OwnershipSwitch.vue';

const { t } = useI18n();
const router = useRouter();
const authStore = useAuthStore();
const list = useMarketingList();
const canCreate = computed(() => authStore.hasPermission('ManageMarketingActivity'));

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
function openCreate(): void {
    void router.push('/commercial-terms/marketing/new');
}
</script>

<template>
    <CommercialTermsShell term="marketingActivity" :title="t('marketing.page.title')">
        <OwnershipSwitch v-model="list.ownership.value" />
        <MarketingActivitiesTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
            :can-create="canCreate"
            @new="openCreate"
        >
            <template #view-chips>
                <MvFilterChips
                    :chips="chips"
                    :active="list.filters.value.view"
                    @select="selectView"
                />
            </template>
        </MarketingActivitiesTable>
    </CommercialTermsShell>
</template>
