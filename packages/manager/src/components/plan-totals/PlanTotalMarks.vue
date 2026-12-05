<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';

type Flag = 'missingPrimary' | 'missingProduct' | 'draftOnly' | 'notAdded' | 'otherTerritory';

// One customer: booleans. A level: the numbers of customers, shown beside the mark.
const props = defineProps<{
    flags: Record<Flag, boolean | number>;
    // A customer: how many months of the period have no added primary plan.
    uncovered?: number;
}>();
const { t, n } = useI18n();
const VARIANTS = {
    missingPrimary: 'warning',
    missingProduct: 'warning',
    draftOnly: 'info',
    notAdded: 'neutral',
    otherTerritory: 'neutral',
} as const;
const shown = computed(() =>
    (Object.keys(VARIANTS) as Flag[]).filter(flag => Boolean(props.flags[flag])),
);
const label = (flag: Flag): string => {
    const value = props.flags[flag];
    const text = t(`planTotals.marks.${flag}`);
    return typeof value === 'number' ? `${text}: ${n(value)}` : text;
};
</script>

<template>
    <span v-if="shown.length || uncovered" class="plan-total-marks">
        <MvStatusBadge v-if="uncovered" variant="warning">{{
            t('planTotals.marks.uncovered', { n: n(uncovered) })
        }}</MvStatusBadge>
        <MvStatusBadge v-for="flag in shown" :key="flag" :variant="VARIANTS[flag]">{{
            label(flag)
        }}</MvStatusBadge>
    </span>
    <span v-else>—</span>
</template>

<style scoped>
.plan-total-marks {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
}
</style>
