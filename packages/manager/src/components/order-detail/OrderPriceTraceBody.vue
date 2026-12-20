<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvStatusTag } from '@mivend/ui-kit';
import { formatDateTime, formatMoney } from '../../i18n/format';
import type { LineDecisionTrace, TraceCandidate } from '../../api/orderLineDecisionTrace';
import { stalenessOf, stepsOf } from '../../utils/priceTraceView';

const { t, te } = useI18n();
const props = defineProps<{ trace: LineDecisionTrace; currencyCode: string }>();

const money = (minor: number): string => formatMoney(minor, props.currencyCode);
const steps = computed(() => stepsOf(props.trace));
const stale = computed(() => stalenessOf(props.trace));
const percentText = (p: number | null): string => (p === null ? '—' : `${p}%`);
const known = (prefix: string, code: string): string =>
    te(`orderLines.explain.${prefix}.${code}`) ? t(`orderLines.explain.${prefix}.${code}`) : code;

function reasonText(c: TraceCandidate): string {
    // A stacked step is not "the largest discount": it has its own wording, capped or not.
    const stacked = c.reason === 'won-capped' ? 'stacked-capped' : 'stacked';
    const base = known('reason', c.runningPrice != null ? stacked : c.reason);
    if (c.have == null || c.need == null) return base;
    return `${base} (${t('orderLines.explain.haveNeed', { have: c.have, need: c.need })})`;
}
</script>

<template>
    <div class="trace">
        <MvNotice v-if="stale.priceChanged" variant="warning">{{
            t('orderLines.explain.priceChanged')
        }}</MvNotice>
        <MvNotice v-else-if="stale.setChanged" variant="warning">{{
            t('orderLines.explain.setChanged')
        }}</MvNotice>
        <MvNotice v-if="stale.mismatch" variant="warning">{{
            t('orderLines.explain.mismatch', { stored: money(trace.storedUnitPrice) })
        }}</MvNotice>

        <section class="trace__section">
            <h4>{{ t('orderLines.explain.winner') }}</h4>
            <dl class="trace__facts">
                <dt>{{ t('orderLines.explain.source') }}</dt>
                <dd>{{ known('kind', trace.kind) }}</dd>
                <template v-if="trace.ruleId">
                    <dt>{{ t('orderLines.explain.rule') }}</dt>
                    <dd class="trace__code">{{ trace.ruleId }}</dd>
                </template>
                <template v-if="trace.ruleVersion">
                    <dt>{{ t('orderLines.explain.version') }}</dt>
                    <dd class="trace__code">{{ trace.ruleVersion }}</dd>
                </template>
                <template v-if="trace.setterErpId">
                    <dt>{{ t('orderLines.explain.setter') }}</dt>
                    <dd class="trace__code">{{ trace.setterErpId }}</dd>
                </template>
                <template v-if="trace.priceTypeCode">
                    <dt>{{ t('orderLines.explain.priceType') }}</dt>
                    <dd class="trace__code">{{ trace.priceTypeCode }}</dd>
                </template>
                <dt>{{ t('orderLines.explain.basePrice') }}</dt>
                <dd>{{ money(trace.basePrice) }}</dd>
                <dt>{{ t('orderLines.explain.percent') }}</dt>
                <dd>{{ percentText(trace.percent) }}</dd>
                <dt>{{ t('orderLines.explain.unitPrice') }}</dt>
                <dd>
                    <strong>{{ money(trace.unitPrice) }}</strong>
                </dd>
                <dt>{{ t('orderLines.explain.unitAmount') }}</dt>
                <dd>{{ money(trace.unitAmount) }}</dd>
                <dt>{{ t('orderLines.explain.quantity') }}</dt>
                <dd>{{ trace.quantity }}</dd>
                <dt>{{ t('orderLines.explain.lineAmount') }}</dt>
                <dd>{{ money(trace.lineAmount) }}</dd>
                <template v-if="trace.orderDiscountShare">
                    <dt>{{ t('orderLines.explain.orderDiscountShare') }}</dt>
                    <dd>{{ money(trace.orderDiscountShare) }}</dd>
                </template>
                <dt>{{ t('orderLines.explain.confirmation') }}</dt>
                <dd>
                    {{
                        t('orderLines.explain.confirmationValue', {
                            no: trace.confirmationNo,
                            at: formatDateTime(trace.confirmedAt),
                        })
                    }}
                </dd>
            </dl>
        </section>

        <section class="trace__section">
            <h4>{{ t('orderLines.explain.waterfall') }}</h4>
            <p v-if="!steps.length" class="trace__empty">
                {{ t('orderLines.explain.noCandidates') }}
            </p>
            <ol v-else class="trace__steps">
                <li v-for="(s, i) in steps" :key="s.step" class="trace__step">
                    <div class="trace__step-title">{{ i + 1 }}. {{ known('step', s.step) }}</div>
                    <ul class="trace__list">
                        <li
                            v-for="c in s.candidates"
                            :key="`${c.candidate.kind}:${c.candidate.ruleId}:${c.candidate.ruleVersion}`"
                            :class="['trace__cand', { 'trace__cand--won': c.won }]"
                        >
                            <div class="trace__cand-head">
                                <span>{{ known('kind', c.candidate.kind) }}</span>
                                <span class="trace__code">{{ c.candidate.ruleId }}</span>
                                <strong>{{ percentText(c.candidate.percent) }}</strong>
                                <MvStatusTag v-if="c.won" variant="in-stock">{{
                                    t('orderLines.explain.won')
                                }}</MvStatusTag>
                                <MvStatusTag v-else-if="c.stepWinner" variant="original">{{
                                    t('orderLines.explain.stepWinner')
                                }}</MvStatusTag>
                                <MvStatusTag v-if="!c.candidate.applicable" variant="unavailable">{{
                                    t('orderLines.explain.notApplied')
                                }}</MvStatusTag>
                            </div>
                            <div class="trace__cand-why">{{ reasonText(c.candidate) }}</div>
                            <div v-if="c.candidate.runningPrice != null" class="trace__cand-why">
                                {{
                                    t('orderLines.explain.runningPrice', {
                                        price: money(c.candidate.runningPrice),
                                    })
                                }}
                            </div>
                            <div class="trace__cand-ver">
                                {{ t('orderLines.explain.version') }}:
                                <span class="trace__code">{{ c.candidate.ruleVersion }}</span>
                            </div>
                        </li>
                    </ul>
                </li>
            </ol>
            <MvNotice v-if="trace.candidatesTruncated" variant="info">{{
                t('orderLines.explain.truncated')
            }}</MvNotice>
        </section>
    </div>
</template>

<style scoped>
.trace {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
}

.trace__section h4 {
    margin: 0 0 8px;
    font-size: 14px;
}

.trace__facts {
    display: grid;
    grid-template-columns: minmax(120px, max-content) minmax(0, 1fr);
    gap: 4px 16px;
    margin: 0;
}

.trace__facts dt {
    color: var(--app-text-grey);
}

.trace__facts dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
}

.trace__code {
    font-family: monospace;
    font-size: 12px;
    overflow-wrap: anywhere;
}

.trace__steps,
.trace__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.trace__step-title {
    font-weight: 500;
    margin-bottom: 4px;
}

.trace__cand {
    border: 1px solid var(--app-nav-border);
    border-radius: var(--app-radius-md);
    padding: 8px 12px;
    background: var(--app-surface);
}

.trace__cand--won {
    border-color: var(--app-ok-fg);
    background: var(--app-ok-bg);
}

.trace__cand-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
}

.trace__cand-why,
.trace__cand-ver,
.trace__empty {
    margin-top: 4px;
    color: var(--app-text-grey);
    font-size: 12px;
}

@media (max-width: 640px) {
    .trace__facts {
        grid-template-columns: minmax(0, 1fr);
    }

    .trace__facts dd {
        margin-bottom: 6px;
    }
}
</style>
