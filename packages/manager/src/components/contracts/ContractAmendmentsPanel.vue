<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import type { ContractAmendmentsState } from '../../composables/useContractAmendments';
import { formatDateTime } from '../../i18n/format';
import AmendmentFiles from './AmendmentFiles.vue';
import { amendmentChanges } from './amendmentChanges';
import { formatDay } from './contractFormat';

const props = defineProps<{
    state: ContractAmendmentsState;
    contractId: string;
    canManageFiles: boolean;
}>();
const { t, te } = useI18n();
const typeLabel = (type: string): string =>
    te(`contracts.amendments.type.${type}`) ? t(`contracts.amendments.type.${type}`) : type;
</script>

<template>
    <MvPanel :title="t('contracts.amendments.title')">
        <MvSkeleton v-if="props.state.loading.value" height="60px" />
        <div v-else-if="props.state.failed.value" class="amendments__failed">
            {{ t('contracts.amendments.failed') }}
            <MvButton size="sm" variant="secondary" @click="props.state.reload()">{{
                t('contracts.card.retry')
            }}</MvButton>
        </div>
        <p v-else-if="!props.state.items.value.length" class="amendments__empty">
            {{ t('contracts.amendments.empty') }}
        </p>
        <ol v-else class="amendments">
            <li v-for="a in props.state.items.value" :key="a.id" class="amendments__item">
                <div class="amendments__head">
                    <strong>{{ typeLabel(a.type) }}</strong>
                    <span>{{ a.number }}</span>
                    <span class="amendments__date">{{
                        t('contracts.amendments.effective', { date: formatDay(a.effectiveFrom) })
                    }}</span>
                    <span class="amendments__date">{{ formatDateTime(a.createdAt) }}</span>
                </div>
                <p v-if="a.reason" class="amendments__reason">
                    <span>{{ t('contracts.amendments.reason') }}:</span> {{ a.reason }}
                </p>
                <ul class="amendments__changes">
                    <li v-for="c in amendmentChanges(a.beforeValues, a.afterValues)" :key="c.field">
                        <span class="amendments__field">{{ c.field }}</span>
                        <span class="amendments__before">{{
                            c.before ?? t('contracts.amendments.none')
                        }}</span>
                        →
                        <span class="amendments__after">{{
                            c.after ?? t('contracts.amendments.none')
                        }}</span>
                    </li>
                </ul>
                <AmendmentFiles
                    :contract-id="props.contractId"
                    :amendment="a"
                    :can-manage="props.canManageFiles"
                    @changed="props.state.reload()"
                />
            </li>
        </ol>
    </MvPanel>
</template>

<style scoped>
.amendments {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.amendments__item {
    padding-inline-start: 14px;
    border-inline-start: 3px solid var(--el-border-color);
}

.amendments__head {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    align-items: baseline;
}

.amendments__date,
.amendments__reason {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.amendments__reason {
    margin: 4px 0 0;
}

.amendments__changes {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
    font-size: 14px;
}

.amendments__field {
    margin-inline-end: 8px;
    color: var(--el-text-color-secondary);
}

.amendments__before {
    text-decoration: line-through;
    color: var(--el-text-color-secondary);
}

.amendments__empty,
.amendments__failed {
    margin: 0;
    color: var(--el-text-color-secondary);
}
</style>
