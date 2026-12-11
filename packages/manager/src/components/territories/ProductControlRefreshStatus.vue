<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice } from '@mivend/ui-kit';
import {
    fetchControlRefreshStates,
    oldestCheck,
    refreshProblemKey,
    refreshProblems,
    type ControlRefreshState,
} from '../../api/territoryProductPass';
import { formatDateTime } from '../../i18n/format';

const { t } = useI18n();
const states = ref<ControlRefreshState[]>([]);
const failed = ref(false);
const problems = computed(() => refreshProblems(states.value));
const checked = computed(() => oldestCheck(states.value));

async function load(): Promise<void> {
    try {
        states.value = await fetchControlRefreshStates();
        failed.value = false;
    } catch (e) {
        console.warn('[territories] could not load the controlled range updates:', e);
        failed.value = true;
    }
}

onMounted(load);
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="failed"
        :title="t('territoryProduct.uncovered.refresh.failedTitle')"
        :message="t('territoryProduct.uncovered.failedMessage')"
        @retry="load"
    />
    <template v-else>
        <MvNotice v-for="state in problems" :key="state.channelId" variant="warning">
            {{
                t(`territoryProduct.uncovered.refresh.${refreshProblemKey(state.status)}`, {
                    channel: state.channelName,
                    date: formatDateTime(String(state.checkedAt)),
                })
            }}
        </MvNotice>
        <p v-if="checked" class="control-refresh">
            {{ t('territoryProduct.uncovered.refresh.checked', { date: formatDateTime(checked) }) }}
        </p>
    </template>
</template>

<style scoped>
.control-refresh {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
