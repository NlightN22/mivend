<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import {
    fetchCompanyCountChannels,
    type CompanyCountChannel,
} from '../../api/salesPlanCompanyCount';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { metricLabel } from '../../utils/salesPlanMetric';

// The company line of a count KPI: one row per sales channel, never a total across channels.
const props = defineProps<{ versionId: string; refresh: number }>();
const { t } = useI18n();
const rows = ref<CompanyCountChannel[]>([]);
const loading = ref(true);
const failed = ref(false);

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        rows.value = await fetchCompanyCountChannels(props.versionId);
    } catch (e) {
        console.warn('[sales-plans] could not load the count per channel:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}
watch(() => [props.versionId, props.refresh], load, { immediate: true });
</script>

<template>
    <MvPanel :title="t('salesPlansChain.countChannels.title')">
        <p class="count-channels__hint">{{ t('salesPlansChain.countChannels.hint') }}</p>
        <MvSkeleton v-if="loading" />
        <MvNotice v-else-if="failed" variant="warning">{{
            t('salesPlansChain.countChannels.loadFailed')
        }}</MvNotice>
        <p v-else-if="!rows.length" class="count-channels__hint">
            {{ t('salesPlansChain.countChannels.empty') }}
        </p>
        <div v-else class="count-channels__scroll">
            <table class="count-channels__table">
                <thead>
                    <tr>
                        <th>{{ t('salesPlansChain.countChannels.channel') }}</th>
                        <th>{{ t('salesPlansChain.countChannels.kpi') }}</th>
                        <th class="count-channels__num">
                            {{ t('salesPlansChain.countChannels.territories') }}
                        </th>
                        <th class="count-channels__num">
                            {{ t('salesPlansChain.countChannels.target') }}
                        </th>
                        <th class="count-channels__num">
                            {{ t('salesPlansChain.countChannels.fact') }}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in rows" :key="`${row.metric}|${row.channelId}`">
                        <td>{{ row.channelName }}</td>
                        <td>{{ metricLabel(row.metric, row.metricName) }}</td>
                        <td class="count-channels__num">{{ row.territories }}</td>
                        <td class="count-channels__num">{{ row.target }}</td>
                        <td class="count-channels__num">
                            <template v-if="row.fact !== null">{{ row.fact }}</template>
                            <template v-else>{{
                                t(factReasonKey(row.unavailableReason))
                            }}</template>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </MvPanel>
</template>

<style scoped>
.count-channels__hint {
    margin: 0 0 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
.count-channels__scroll {
    overflow-x: auto;
}
.count-channels__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    color: var(--app-text-body2);
}
.count-channels__table th {
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: 600;
}
.count-channels__table th,
.count-channels__table td {
    padding: 6px 8px;
    border-bottom: 1px solid var(--app-nav-border);
    text-align: left;
}
.count-channels__table .count-channels__num {
    text-align: right;
}
</style>
