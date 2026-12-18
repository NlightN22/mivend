<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import { formatDateTime } from '../../i18n/format';
import {
    SALES_PLAN_STATUS_VARIANT,
    type SalesPlanStatus,
    type SalesPlanVersion,
} from '../../api/salesPlans';

const props = defineProps<{ versions: SalesPlanVersion[]; selectedId: string | null }>();
const emit = defineEmits<{ select: [id: string]; compare: [fromId: string, toId: string] }>();

const { t } = useI18n();
const newestFirst = computed(() =>
    [...props.versions].sort((a, b) => b.versionNumber - a.versionNumber),
);
const compareFrom = ref<string | null>(null);

// Compare picks the older revision first, then the one it is shown against.
function startOrFinishCompare(id: string): void {
    if (compareFrom.value === null || compareFrom.value === id) {
        compareFrom.value = compareFrom.value === id ? null : id;
        return;
    }
    const older = props.versions.find(v => v.id === compareFrom.value);
    const picked = props.versions.find(v => v.id === id);
    if (older && picked) {
        const [from, to] =
            older.versionNumber < picked.versionNumber ? [older, picked] : [picked, older];
        emit('compare', from.id, to.id);
    }
    compareFrom.value = null;
}
</script>

<template>
    <MvPanel :title="t('salesPlans.versions.title')">
        <ul class="sales-plan-versions">
            <li
                v-for="version in newestFirst"
                :key="version.id"
                :class="[
                    'sales-plan-versions__item',
                    { 'sales-plan-versions__item--on': version.id === selectedId },
                ]"
            >
                <button
                    type="button"
                    class="sales-plan-versions__open"
                    @click="emit('select', version.id)"
                >
                    <strong>{{ version.number }}</strong>
                    <MvStatusBadge
                        :variant="SALES_PLAN_STATUS_VARIANT[version.status as SalesPlanStatus]"
                        >{{ t(`salesPlans.status.${version.status}`) }}</MvStatusBadge
                    >
                    <span class="sales-plan-versions__date">{{
                        formatDateTime(version.createdAt)
                    }}</span>
                </button>
                <p v-if="version.justification" class="sales-plan-versions__reason">
                    {{ version.justification }}
                </p>
                <MvButton
                    v-if="versions.length > 1"
                    variant="ghost"
                    size="sm"
                    @click="startOrFinishCompare(version.id)"
                    >{{
                        compareFrom === version.id
                            ? t('salesPlans.versions.compareCancel')
                            : compareFrom
                              ? t('salesPlans.versions.compareWith')
                              : t('salesPlans.versions.compare')
                    }}</MvButton
                >
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.sales-plan-versions {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.sales-plan-versions__item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 10px;
    border: 1px solid var(--app-nav-border);
    border-radius: 10px;
    background: var(--app-surface);
}
.sales-plan-versions__item--on {
    border-color: var(--el-color-primary);
}
.sales-plan-versions__open {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    border: 0;
    background: none;
    color: var(--app-text-body2);
    cursor: pointer;
    font: inherit;
}
.sales-plan-versions__open strong {
    white-space: nowrap;
}
.sales-plan-versions__date {
    color: var(--app-text-grey);
    font-size: 12px;
}
.sales-plan-versions__reason {
    flex-basis: 100%;
    margin: 0;
    color: var(--app-text-body2);
    font-size: 13px;
}
</style>
