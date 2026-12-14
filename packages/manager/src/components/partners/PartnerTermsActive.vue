<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatDate } from '../../i18n/format';
import { benefitText, benefitTypeLabel } from '../special-terms/benefit';
import type { DiscountRegistryItemFieldsFragment } from '../../api/generated/graphql';

defineProps<{ items: DiscountRegistryItemFieldsFragment[]; total: number; link: string }>();
const { t } = useI18n();
</script>

<template>
    <section class="partner-terms-list" data-testid="partner-terms-active">
        <h3 class="partner-terms-list__title">{{ t('partners.terms.activeTitle') }}</h3>
        <p v-if="!items.length" class="partner-terms-list__empty" data-testid="partner-terms-empty">
            {{ t('partners.terms.activeEmpty') }}
        </p>
        <ul v-else class="partner-terms-list__items">
            <li v-for="item in items" :key="item.id" class="partner-terms-list__row">
                <RouterLink :to="`/commercial-terms/special-terms/${item.id}`">{{
                    item.title || `№ ${item.number}`
                }}</RouterLink>
                <span class="partner-terms-list__meta">
                    {{
                        item.benefitType === 'additional-discount'
                            ? t('partners.terms.benefit', { percent: item.percent })
                            : `${benefitTypeLabel(item.benefitType)} ${benefitText(item)}`
                    }}
                    <template v-if="item.facetValueCode"> · {{ item.facetValueCode }}</template>
                    · {{ t('partners.terms.until', { date: formatDate(item.validTo) }) }}
                    <template v-if="item.commitmentNumber">
                        · {{ t('partners.terms.commitment', { number: item.commitmentNumber }) }}
                    </template>
                </span>
            </li>
        </ul>
        <RouterLink v-if="total > items.length" :to="link" data-testid="partner-terms-more">{{
            t('partners.terms.showAll', { n: total })
        }}</RouterLink>
    </section>
</template>

<style scoped>
.partner-terms-list__title {
    margin: 12px 0 8px;
    font-size: 15px;
}

.partner-terms-list__empty {
    margin: 0;
    color: var(--app-text-grey);
}

.partner-terms-list__items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.partner-terms-list__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    overflow-wrap: anywhere;
}

.partner-terms-list__meta {
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
