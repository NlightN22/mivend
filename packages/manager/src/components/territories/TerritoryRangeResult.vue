<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { limitState, type SaveGate, type RangePreview } from '../../api/territoryProductRules';
import { formatDate } from '../../i18n/format';

const props = defineProps<{
    preview: RangePreview | null;
    kind?: 'territory' | 'channel' | 'sliceSet';
    pending: boolean;
    failed: string;
    gate: SaveGate;
}>();
const { t, n } = useI18n();

const state = computed(() => limitState(props.preview));
const overProducts = computed(() => props.preview?.overProductsLimit === true);
const overPairs = computed(() => props.preview?.overPairsLimit === true);
// The server counts up to the limit plus one, so an excess is shown as "more than the limit".
const shown = (value: number, limit: number, over: boolean): string =>
    over ? t('territoryProduct.range.result.moreThan', { n: n(limit) }) : n(value);
const period = (from: string, to: string | null): string =>
    to
        ? t('territoryProduct.range.periodRange', { from: formatDate(from), to: formatDate(to) })
        : t('territoryProduct.range.periodFrom', { from: formatDate(from) });
</script>

<template>
    <section class="range-result" aria-live="polite" :aria-busy="pending">
        <h3 class="range-result__title">
            {{ t('territoryProduct.range.result.title') }}
            <span v-if="pending" class="range-result__stale">{{
                t('territoryProduct.range.result.pending')
            }}</span>
        </h3>
        <MvNotice v-if="failed" variant="warning">
            {{ t('territoryProduct.range.result.failed') }}
            <span class="range-result__detail">{{ failed }}</span>
        </MvNotice>
        <p v-else-if="!preview" class="range-result__muted">
            {{
                t(
                    pending
                        ? 'territoryProduct.range.result.counting'
                        : 'territoryProduct.range.result.none',
                )
            }}
        </p>
        <template v-else>
            <dl class="range-result__numbers" :class="{ 'range-result__numbers--stale': pending }">
                <div v-if="kind === 'sliceSet'">
                    <dt>{{ t('territoryProduct.range.result.matched') }}</dt>
                    <dd>
                        {{
                            shown(
                                Math.min(preview.effectiveProducts, preview.productsLimit),
                                preview.productsLimit,
                                preview.effectiveProducts > preview.productsLimit,
                            )
                        }}
                    </dd>
                </div>
                <div v-else :class="{ 'range-result__over': overProducts }">
                    <dt>{{ t('territoryProduct.range.result.products') }}</dt>
                    <dd>
                        {{ shown(preview.effectiveProducts, preview.productsLimit, overProducts) }}
                        /
                        {{ n(preview.productsLimit) }}
                    </dd>
                </div>
                <div
                    v-if="kind === 'channel'"
                    :class="{ 'range-result__over': preview.uncoveredPairs }"
                >
                    <dt>{{ t('territoryProduct.range.result.uncovered') }}</dt>
                    <dd>
                        {{ preview.uncoveredPairs == null ? '—' : n(preview.uncoveredPairs) }}
                    </dd>
                </div>
                <div
                    v-if="kind !== 'channel' && kind !== 'sliceSet'"
                    :class="{ 'range-result__over': overPairs }"
                >
                    <dt>{{ t('territoryProduct.range.result.pairs') }}</dt>
                    <dd>
                        {{ shown(preview.pairs, preview.pairsLimit, overPairs) }} /
                        {{ n(preview.pairsLimit) }}
                    </dd>
                </div>
                <div
                    v-if="kind !== 'channel' && kind !== 'sliceSet'"
                    :class="{ 'range-result__over': preview.conflictCount > 0 }"
                >
                    <dt>{{ t('territoryProduct.range.result.conflicts') }}</dt>
                    <dd>{{ n(preview.conflictCount) }}</dd>
                </div>
            </dl>
            <MvNotice v-if="state !== 'ok'" variant="error">{{
                t(`territoryProduct.range.result.limit.${state}`)
            }}</MvNotice>
            <template v-if="preview.conflictCount > 0">
                <MvNotice variant="error">{{
                    t('territoryProduct.range.result.conflictsHint')
                }}</MvNotice>
                <ul class="range-result__conflicts">
                    <li
                        v-for="c in preview.conflicts"
                        :key="`${c.counterpartyId}:${c.otherTerritoryId}:${c.from}`"
                    >
                        {{
                            t('territoryProduct.range.result.conflictRow', {
                                counterparty: c.counterpartyErpId,
                                territory: c.otherTerritoryName,
                                products: n(c.products),
                                period: period(c.from, c.to),
                            })
                        }}
                    </li>
                </ul>
                <p
                    v-if="preview.conflictCount > preview.conflicts.length"
                    class="range-result__muted"
                >
                    {{
                        t('territoryProduct.range.result.moreConflicts', {
                            n: n(preview.conflictCount - preview.conflicts.length),
                        })
                    }}
                </p>
            </template>
        </template>
        <p v-if="gate.reason === 'tooManyRules'" class="range-result__muted">
            {{ t('territoryProduct.range.tooManyRules') }}
        </p>
    </section>
</template>

<style scoped>
.range-result {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--app-surface);
}

@media (min-width: 801px) {
    .range-result {
        position: sticky;
        top: 0;
        z-index: 2;
    }
}

.range-result__title {
    margin: 0;
    font-size: 16px;
}

.range-result__stale,
.range-result__muted,
.range-result__detail {
    color: var(--app-text-grey);
    font-size: 13px;
    font-weight: 400;
}

.range-result__detail {
    display: block;
}

.range-result__muted {
    margin: 0;
}

.range-result__numbers {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 28px;
}

.range-result__numbers--stale {
    opacity: 0.55;
}

.range-result__numbers dt {
    color: var(--app-text-grey);
    font-size: 12px;
}

.range-result__numbers dd {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
}

.range-result__over dd {
    color: var(--el-color-danger);
}

.range-result__conflicts {
    margin: 0;
    padding-inline-start: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 160px;
    overflow-y: auto;
}
</style>
