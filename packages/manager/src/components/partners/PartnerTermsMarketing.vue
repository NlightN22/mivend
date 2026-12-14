<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import type { MarketingActivityFieldsFragment } from '../../api/generated/graphql';

defineProps<{ items: MarketingActivityFieldsFragment[]; total: number; link: string }>();
const { t } = useI18n();
</script>

<template>
    <section class="partner-marketing" data-testid="partner-terms-marketing">
        <h3 class="partner-marketing__title">{{ t('partners.terms.marketingTitle') }}</h3>
        <p
            v-if="!items.length"
            class="partner-marketing__empty"
            data-testid="partner-marketing-empty"
        >
            {{ t('partners.terms.marketingEmpty') }}
        </p>
        <ul v-else class="partner-marketing__items">
            <li v-for="item in items" :key="item.id" class="partner-marketing__row">
                <RouterLink :to="`/commercial-terms/marketing/${item.id}`">{{
                    item.title
                }}</RouterLink>
                <span class="partner-marketing__meta">
                    <MvStatusBadge :variant="item.status === 'pending' ? 'info' : 'success'">{{
                        t(
                            `partners.terms.marketingStatus.${item.status === 'pending' ? 'pending' : 'active'}`,
                        )
                    }}</MvStatusBadge>
                    {{
                        t('partners.terms.period', {
                            from: formatDate(item.periodFrom),
                            to: formatDate(item.periodTo),
                        })
                    }}
                </span>
            </li>
        </ul>
        <RouterLink v-if="total > items.length" :to="link" data-testid="partner-marketing-more">{{
            t('partners.terms.showAll', { n: total })
        }}</RouterLink>
    </section>
</template>

<style scoped>
.partner-marketing__title {
    margin: 16px 0 8px;
    font-size: 15px;
}

.partner-marketing__empty {
    margin: 0;
    color: var(--app-text-grey);
}

.partner-marketing__items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.partner-marketing__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    overflow-wrap: anywhere;
}

.partner-marketing__meta {
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
