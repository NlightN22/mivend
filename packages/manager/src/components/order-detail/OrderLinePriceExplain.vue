<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvModal, MvNotice, MvSkeleton } from '@mivend/ui-kit';
import type { UseOrderLineTrace } from '../../composables/useOrderLineTrace';
import OrderPriceTraceBody from './OrderPriceTraceBody.vue';

const { t } = useI18n();
const props = defineProps<{
    lineId: string;
    sku: string;
    currencyCode: string;
    traces: UseOrderLineTrace;
}>();

const open = ref(false);
const trace = computed(() => props.traces.byLine.value.get(props.lineId) ?? null);

async function show(): Promise<void> {
    open.value = true;
    await props.traces.load();
}
</script>

<template>
    <button class="explain-link" type="button" @click.stop="show">
        {{ t('orderLines.explain.action') }}
    </button>
    <MvModal
        v-if="open"
        :title="t('orderLines.explain.title', { sku })"
        :close-label="t('orderLines.explain.close')"
        @close="open = false"
    >
        <MvSkeleton v-if="traces.loading.value" height="120px" />
        <MvNotice v-else-if="traces.failed.value" variant="error">{{
            t('orderLines.explain.failed')
        }}</MvNotice>
        <OrderPriceTraceBody v-else-if="trace" :trace="trace" :currency-code="currencyCode" />
        <MvNotice v-else variant="info">{{ t('orderLines.explain.none') }}</MvNotice>
    </MvModal>
</template>

<style scoped>
.explain-link {
    display: block;
    padding: 0;
    border: 0;
    background: none;
    color: var(--app-primary-btn);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
}

.explain-link:hover {
    text-decoration: underline;
}
</style>
