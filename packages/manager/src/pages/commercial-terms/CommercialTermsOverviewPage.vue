<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvKpiCard, MvKpiCarousel, MvPanel } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useCommercialTermsOverview } from '../../composables/useCommercialTermsOverview';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import type { CountResult } from '../../api/commercialTermsOverview';

const { t } = useI18n();
const authStore = useAuthStore();
const { counters, attention, loading } = useCommercialTermsOverview(p =>
    authStore.hasPermission(p),
);

function show(result: CountResult | null, failed: boolean): string {
    if (failed) return t('commercialTerms.overview.unavailable');
    if (!result) return '…';
    return result.capped ? `${result.total}+` : String(result.total);
}
</script>

<template>
    <CommercialTermsShell term="commercialOverview" :title="t('commercialTerms.overview.title')">
        <MvKpiCarousel>
            <MvKpiCard
                v-for="c in counters"
                :key="c.key"
                :to="c.path"
                :label="t(`commercialTerms.overview.counters.${c.key}`)"
                :value="show(c.result, c.failed)"
                :data-testid="`commercial-counter-${c.key}`"
            />
        </MvKpiCarousel>
        <MvPanel :title="t('commercialTerms.overview.attention.title')">
            <p v-if="!loading && attention.length === 0" data-testid="commercial-attention-empty">
                {{ t('commercialTerms.overview.attention.empty') }}
            </p>
            <ul v-else class="commercial-attention">
                <li
                    v-for="a in attention"
                    :key="a.key"
                    :data-testid="`commercial-attention-${a.key}`"
                >
                    <RouterLink :to="a.path">{{ t(a.labelKey) }}</RouterLink
                    >:
                    {{ show(a.result, a.failed) }}
                </li>
            </ul>
        </MvPanel>
    </CommercialTermsShell>
</template>

<style scoped>
.commercial-attention {
    margin: 0;
    padding-left: 20px;
}
</style>
