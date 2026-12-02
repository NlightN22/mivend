<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import {
    limitState,
    type SaveGate,
    type TerritoryRulesPreview,
} from '../../api/territoryProductRules';
import { formatDate } from '../../i18n/format';

const props = defineProps<{
    preview: TerritoryRulesPreview | null;
    pending: boolean;
    failed: string;
    gate: SaveGate;
}>();
const { t, n } = useI18n();

const state = computed(() => limitState(props.preview));
const period = (from: string, to: string | null): string =>
    to
        ? t('territoryProduct.range.periodRange', { from: formatDate(from), to: formatDate(to) })
        : t('territoryProduct.range.periodFrom', { from: formatDate(from) });
</script>

<template>
    <MvPanel>
        <section class="range-preview" aria-live="polite">
            <h3 class="range-preview__title">{{ t('territoryProduct.range.preview.title') }}</h3>
            <MvNotice v-if="failed" variant="warning">
                {{ t('territoryProduct.range.preview.failed') }}
                <span class="range-preview__detail">{{ failed }}</span>
            </MvNotice>
            <p v-else-if="pending && !preview" class="range-preview__muted">
                {{ t('territoryProduct.range.preview.pending') }}
            </p>
            <template v-else-if="preview">
                <dl
                    class="range-preview__numbers"
                    :class="{ 'range-preview__numbers--stale': pending }"
                >
                    <div>
                        <dt>{{ t('territoryProduct.range.preview.products') }}</dt>
                        <dd>
                            {{ n(preview.effectiveProducts) }} /
                            {{ n(preview.productsLimit) }}
                        </dd>
                    </div>
                    <div>
                        <dt>{{ t('territoryProduct.range.preview.pairs') }}</dt>
                        <dd>{{ n(preview.pairs) }} / {{ n(preview.pairsLimit) }}</dd>
                    </div>
                    <div>
                        <dt>{{ t('territoryProduct.range.preview.conflicts') }}</dt>
                        <dd>{{ n(preview.conflictCount) }}</dd>
                    </div>
                </dl>
                <MvNotice v-if="state !== 'ok'" variant="error">{{
                    t(`territoryProduct.range.preview.limit.${state}`)
                }}</MvNotice>
                <template v-if="preview.conflictCount > 0">
                    <MvNotice variant="error">{{
                        t('territoryProduct.range.preview.conflictsHint')
                    }}</MvNotice>
                    <ul class="range-preview__conflicts">
                        <li
                            v-for="c in preview.conflicts"
                            :key="`${c.counterpartyId}:${c.otherTerritoryId}:${c.from}`"
                        >
                            {{
                                t('territoryProduct.range.preview.conflictRow', {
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
                        class="range-preview__muted"
                    >
                        {{
                            t('territoryProduct.range.preview.moreConflicts', {
                                n: n(preview.conflictCount - preview.conflicts.length),
                            })
                        }}
                    </p>
                </template>
            </template>
            <p v-else class="range-preview__muted">
                {{ t('territoryProduct.range.preview.none') }}
            </p>
            <p v-if="gate.reason === 'tooManyRules'" class="range-preview__muted">
                {{ t('territoryProduct.range.tooManyRules') }}
            </p>
        </section>
    </MvPanel>
</template>

<style scoped>
.range-preview {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 640px;
}

.range-preview__title {
    margin: 0;
    font-size: 16px;
}

.range-preview__numbers {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
}

.range-preview__numbers--stale {
    opacity: 0.6;
}

.range-preview__numbers dt {
    color: var(--app-text-grey);
    font-size: 12px;
}

.range-preview__numbers dd {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
}

.range-preview__conflicts {
    margin: 0;
    padding-inline-start: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.range-preview__muted {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.range-preview__detail {
    display: block;
    font-size: 12px;
}
</style>
