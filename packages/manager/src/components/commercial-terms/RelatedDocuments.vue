<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { buildRelatedDocuments, type RelatedDocumentsInput } from '../../utils/relatedDocuments';

const props = defineProps<{ documents: RelatedDocumentsInput }>();
const { t } = useI18n();
const items = computed(() => buildRelatedDocuments(props.documents));
</script>

<template>
    <section v-if="items.length" class="related-documents" data-testid="related-documents">
        <h2 class="related-documents__title">{{ t('rebatePages.related.title') }}</h2>
        <ul class="related-documents__list">
            <li v-for="(item, i) in items" :key="`${item.kind}-${i}`">
                <span class="related-documents__kind"
                    >{{ t(`rebatePages.related.${item.kind}`) }}:</span
                >
                <RouterLink v-if="item.to" :to="item.to">{{ item.text }}</RouterLink>
                <template v-else>
                    <b v-if="item.code">{{ t(`partners.rebate.transfer.${item.code}`) }}</b>
                    {{ item.text }}
                </template>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.related-documents {
    margin-bottom: 16px;
    padding: 12px 16px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--app-radius-md);
    background: var(--app-surface);
}

.related-documents__title {
    margin: 0 0 8px;
    font-size: 14px;
}

.related-documents__list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 20px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 13px;
}

.related-documents__kind {
    margin-right: 6px;
    color: var(--app-text-grey);
}
</style>
