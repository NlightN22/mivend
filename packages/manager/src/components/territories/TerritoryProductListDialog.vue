<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvInput, MvModal, MvPagination, MvSkeleton } from '@mivend/ui-kit';
import { DRAFT_LIST_PAGE_SIZE, useDraftProductList } from '../../composables/useDraftProductList';
import type { DraftProductPage } from '../../api/territoryProduct';

const props = defineProps<{
    title?: string;
    load: (page: { search: string; skip: number; take: number }) => Promise<DraftProductPage>;
}>();
const emit = defineEmits<{ close: [] }>();
const { t, n } = useI18n();
const list = useDraftProductList(props.load);
// The server counts products up to this plus one.
const COUNT_CAP = 10_000;
const total = computed(() =>
    list.totalItems.value > COUNT_CAP
        ? t('territoryProduct.range.result.moreThan', { n: n(COUNT_CAP) })
        : n(list.totalItems.value),
);
</script>

<template>
    <MvModal
        :title="title ?? t('territoryProduct.range.list.title')"
        :close-label="t('territories.closeDialog')"
        @close="emit('close')"
    >
        <div class="product-list">
            <MvInput
                v-model="list.search.value"
                :placeholder="t('territoryProduct.range.list.search')"
            />
            <p v-if="list.searchTooShort.value" class="product-list__hint">
                {{ t('territoryProduct.range.namePartShort', { n: 3 }) }}
            </p>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.error.value"
                :title="t('territoryProduct.range.list.failedTitle')"
                :message="list.error.value"
            />
            <MvSkeleton v-else-if="list.loading.value && !list.items.value.length" />
            <p v-else-if="!list.items.value.length" class="product-list__hint">
                {{ t('territoryProduct.range.list.empty') }}
            </p>
            <ul v-else class="product-list__items" :aria-busy="list.loading.value">
                <li v-for="item in list.items.value" :key="item.id" class="product-list__item">
                    <span class="product-list__name">{{ item.name }}</span>
                    <span class="product-list__meta">
                        {{ [item.code, item.brandName].filter(Boolean).join(' · ') }}
                    </span>
                </li>
            </ul>
            <p class="product-list__hint">
                {{
                    t('territoryProduct.range.list.shown', { n: n(list.items.value.length), total })
                }}
            </p>
            <MvPagination
                v-if="list.totalItems.value > DRAFT_LIST_PAGE_SIZE"
                v-model:page="list.page.value"
                :page-size="DRAFT_LIST_PAGE_SIZE"
                :total="list.totalItems.value"
            />
        </div>
    </MvModal>
</template>

<style scoped>
.product-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.product-list__items {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
}

.product-list__item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 0;
    border-bottom: 1px solid var(--el-border-color);
}

.product-list__name {
    overflow-wrap: anywhere;
}

.product-list__meta,
.product-list__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
