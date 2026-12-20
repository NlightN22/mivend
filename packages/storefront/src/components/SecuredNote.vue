<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatNumber } from '../i18n/format';

// Quantities arrive in base units; a line sold in packs shows its pack unit.
const props = defineProps<{
    ordered: number;
    secured: number | null | undefined;
    unit?: { name: string; ratio: number } | null;
}>();
const { t } = useI18n();

const text = computed(() => {
    if (props.secured == null || props.secured >= props.ordered) return null;
    const ratio = props.unit?.ratio ?? 1;
    const count = (value: number): string => formatNumber(Number((value / ratio).toFixed(2)));
    return t(props.unit ? 'secured.linePacks' : 'secured.line', {
        ordered: count(props.ordered),
        secured: count(props.secured),
        unit: props.unit?.name ?? '',
    });
});
</script>

<template>
    <p v-if="text" class="secured-note" data-testid="secured-note">{{ text }}</p>
</template>

<style scoped>
.secured-note {
    margin: 4px 0;
    color: var(--app-stock-low-fg);
    font-size: 12px;
    font-weight: 800;
    white-space: normal;
    overflow-wrap: break-word;
}
</style>
