<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvInput,
    MvModal,
    MvNotice,
    MvPagination,
    MvSkeleton,
} from '@mivend/ui-kit';
import { DRAFT_LIST_PAGE_SIZE } from '../../composables/useDraftProductList';
import { useRangeGain } from '../../composables/useRangeGain';
import { formatDate } from '../../i18n/format';

const props = defineProps<{ territoryId: string; territoryName: string; canEdit: boolean }>();
const emit = defineEmits<{ close: []; applied: [] }>();
const { t, n } = useI18n();
const state = useRangeGain(props.territoryId);
const { list, gain } = state;
const period = (from: string, to: string | null): string =>
    `${formatDate(from)} – ${to ? formatDate(to) : '…'}`;

async function apply(): Promise<void> {
    if (await state.apply()) emit('applied');
}
</script>

<template>
    <MvModal
        :title="t('territoryProduct.gain.title', { territory: territoryName })"
        :close-label="t('territories.closeDialog')"
        @close="emit('close')"
    >
        <div class="range-gain">
            <p class="range-gain__hint">{{ t('territoryProduct.gain.hint') }}</p>
            <MvNotice v-if="gain && gain.productCount > 0" variant="info">
                <p class="range-gain__line">
                    {{
                        t('territories.effective.nextPeriod', {
                            date: formatDate(gain.effectiveDate),
                        })
                    }}
                </p>
                <p class="range-gain__line">
                    {{ t('territoryProduct.gain.count', { n: n(gain.productCount) }) }}
                </p>
            </MvNotice>
            <MvNotice
                v-if="gain && (gain.overProductsLimit || gain.overPairsLimit)"
                variant="error"
                >{{ t('territoryProduct.gain.overLimit') }}</MvNotice
            >
            <MvNotice v-if="gain && gain.conflictCount > 0" variant="error">
                <p class="range-gain__line">
                    {{ t('territoryProduct.gain.conflicts', { n: n(gain.conflictCount) }) }}
                </p>
                <p
                    v-for="c in gain.conflicts"
                    :key="`${c.counterpartyId}:${c.otherTerritoryId}`"
                    class="range-gain__line"
                >
                    {{
                        t('territoryProduct.range.result.conflictRow', {
                            counterparty: c.counterpartyErpId,
                            territory: c.otherTerritoryName,
                            products: n(c.products),
                            period: period(c.from, c.to),
                        })
                    }}
                </p>
            </MvNotice>
            <MvInput
                v-model="list.search.value"
                :placeholder="t('territoryProduct.range.list.search')"
            />
            <p v-if="list.searchTooShort.value" class="range-gain__hint">
                {{ t('territoryProduct.range.namePartShort', { n: 3 }) }}
            </p>
            <MvErrorState
                v-if="list.error.value"
                :title="t('territoryProduct.range.list.failedTitle')"
                :message="list.error.value"
            />
            <MvSkeleton v-else-if="list.loading.value && !list.items.value.length" />
            <p v-else-if="!list.items.value.length" class="range-gain__hint">
                {{ t('territoryProduct.gain.empty') }}
            </p>
            <ul v-else class="range-gain__items" :aria-busy="list.loading.value">
                <li v-for="item in list.items.value" :key="item.id" class="range-gain__item">
                    <span class="range-gain__name">{{ item.name }}</span>
                    <span class="range-gain__hint">
                        {{ [item.code, item.brandName].filter(Boolean).join(' · ') }}
                    </span>
                </li>
            </ul>
            <MvPagination
                v-if="list.totalItems.value > DRAFT_LIST_PAGE_SIZE"
                v-model:page="list.page.value"
                :page-size="DRAFT_LIST_PAGE_SIZE"
                :total="list.totalItems.value"
            />
            <MvNotice v-if="state.failure.value" variant="warning">{{
                state.failure.value.message || t(state.failure.value.key)
            }}</MvNotice>
            <div class="range-gain__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton
                    v-if="canEdit"
                    :loading="state.saving.value"
                    :disabled="!state.canApply()"
                    @click="apply"
                    >{{ t('territoryProduct.gain.apply') }}</MvButton
                >
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.range-gain {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.range-gain__line,
.range-gain__hint {
    margin: 0;
}

.range-gain__hint {
    color: var(--app-text-grey);
    font-size: 13px;
}

.range-gain__items {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 38vh;
    overflow-y: auto;
}

.range-gain__item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 0;
    border-bottom: 1px solid var(--el-border-color);
}

.range-gain__name {
    overflow-wrap: anywhere;
}

.range-gain__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
}
</style>
