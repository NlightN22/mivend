<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvProgressBar, MvStatusBadge } from '@mivend/ui-kit';
import type { CommitmentView } from '../../api/contractCommitments';
import CommitmentCutoffs from './CommitmentCutoffs.vue';
import CommitmentFulfilment from './CommitmentFulfilment.vue';
import { formatCommitmentValue, formatDay } from './contractFormat';
import LeftOutNote from './LeftOutNote.vue';

const props = defineProps<{
    commitment: CommitmentView;
    brandName: string;
    categoryName: string;
    canManage: boolean;
}>();
defineEmits<{ edit: []; deactivate: [] }>();
const { t, te } = useI18n();

const c = computed(() => props.commitment);
const figure = (value: string | null | undefined): string =>
    formatCommitmentValue(value ?? null, c.value.kind, c.value.currency ?? null);
const read = computed(() => c.value.consumption.state === 'OK');
const percent = computed(() => Number(c.value.consumption.percent ?? 0));
const scopeText = computed(() => {
    const scope = t(`contracts.commitments.scope.${c.value.scope}`);
    if (c.value.scope === 'brand') {
        return `${scope}: ${props.brandName || c.value.brandManufacturerId}`;
    }
    return c.value.scope === 'category'
        ? `${scope}: ${props.categoryName || c.value.productCategoryId}`
        : scope;
});
const period = computed(() =>
    c.value.effectiveFrom && c.value.effectiveTo
        ? `${formatDay(c.value.effectiveFrom)} — ${formatDay(c.value.effectiveTo)}`
        : t('contracts.commitments.wholeTerm'),
);
const stateText = computed(() => {
    const state = c.value.consumption.state;
    return te(`contracts.commitments.state.${state}`)
        ? t(`contracts.commitments.state.${state}`)
        : state;
});
</script>

<template>
    <article
        class="commitment"
        :class="{ 'commitment--off': !c.isActive }"
        :data-testid="`commitment-${c.number}`"
    >
        <header class="commitment__head">
            <div>
                <strong>{{ t(`contracts.commitments.kind.${c.kind}`) }} · {{ scopeText }}</strong>
                <div class="commitment__meta">
                    {{ t('contracts.commitments.number', { number: c.number }) }} · {{ period }}
                </div>
            </div>
            <div class="commitment__badges">
                <MvStatusBadge
                    :variant="c.mode === 'enforced' ? 'warning' : 'neutral'"
                    :title="t(`contracts.commitments.modeHint.${c.mode}`)"
                    >{{ t(`contracts.commitments.mode.${c.mode}`) }}</MvStatusBadge
                >
                <MvStatusBadge v-if="!c.isActive">{{
                    t('contracts.commitments.inactive')
                }}</MvStatusBadge>
            </div>
        </header>
        <dl class="commitment__figures">
            <div>
                <dt>{{ t('contracts.commitments.target') }}</dt>
                <dd>{{ figure(c.target) }}</dd>
            </div>
            <template v-if="read">
                <div>
                    <dt>{{ t('contracts.commitments.consumed') }}</dt>
                    <dd data-testid="consumed">
                        {{ figure(c.consumption.consumed) }}
                    </dd>
                </div>
                <div>
                    <dt>{{ t('contracts.commitments.remaining') }}</dt>
                    <dd>{{ figure(c.consumption.remaining) }}</dd>
                </div>
            </template>
        </dl>
        <MvProgressBar v-if="read" :value="percent" :max="100" :label="`${percent}%`" />
        <p v-else class="commitment__state" data-testid="consumption-state">{{ stateText }}</p>
        <LeftOutNote v-if="read" :left-out="c.consumption.leftOut" />
        <CommitmentFulfilment v-if="c.isActive" :commitment="c" :can-decide="canManage" />
        <CommitmentCutoffs v-if="c.isActive" :commitment="c" />
        <p v-if="c.partnerCommitmentId" class="commitment__state">
            {{ t('contracts.commitments.ofPartner') }}
        </p>
        <footer
            v-if="canManage && c.isActive && !c.partnerCommitmentId"
            class="commitment__actions"
        >
            <MvButton size="sm" variant="secondary" @click="$emit('edit')">{{
                t('contracts.commitments.edit')
            }}</MvButton>
            <MvButton size="sm" variant="secondary" @click="$emit('deactivate')">{{
                t('contracts.commitments.deactivate')
            }}</MvButton>
        </footer>
    </article>
</template>

<style scoped>
.commitment {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
}

.commitment--off {
    opacity: 0.65;
}

.commitment__head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
}

.commitment__meta {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.commitment__badges {
    display: flex;
    gap: 6px;
}

.commitment__figures {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 32px;
    margin: 0;
}

.commitment__figures dt {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.commitment__figures dd {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
}

.commitment__state {
    margin: 0;
    font-size: 14px;
    color: var(--el-text-color-secondary);
}

.commitment__actions {
    display: flex;
    gap: 8px;
}
</style>
