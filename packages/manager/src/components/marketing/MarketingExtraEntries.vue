<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { DISCOUNT_STATUS_BADGE_VARIANT, camelKey, type DiscountStatus } from '../../api/discounts';
import { productsByIds } from '../../api/territoryProduct';
import { fromMinorUnits } from '../special-terms/benefit';
import type { MarketingActivityDetail } from '../../api/marketing';

type Entry = MarketingActivityDetail['mechanicEntries'][number];

const props = defineProps<{ entries: Entry[] }>();
const { t } = useI18n();
const names = ref<Record<string, string>>({});
const name = (id: string): string => names.value[id] ?? `#${id}`;

function detail(e: Entry): string {
    if (e.fixedPrice != null) {
        return t('marketing.fixedPrice.summary', {
            price: fromMinorUnits(e.fixedPrice),
            target: e.fixedPriceProductIds
                ? e.fixedPriceProductIds.map(name).join(', ')
                : e.productGroup,
        });
    }
    if (e.gift) {
        return t('marketing.gift.summary', {
            trigger: name(e.gift.triggerProductId),
            triggerQuantity: e.gift.triggerQuantity,
            gift: name(e.gift.giftProductId),
            giftQuantity: e.gift.giftQuantity,
        });
    }
    if (e.bundle) {
        const parts = e.bundle.parts.map(p => `${name(p.productId)} × ${p.quantity}`).join(', ');
        return t('marketing.bundle.summary', { percent: e.bundle.percent, parts });
    }
    return `${e.percent}% · ${e.productGroup ?? '—'}`;
}

onMounted(async () => {
    const ids = props.entries.flatMap(e => [
        ...(e.fixedPriceProductIds ?? []),
        ...(e.gift ? [e.gift.triggerProductId, e.gift.giftProductId] : []),
        ...(e.bundle?.parts.map(p => p.productId) ?? []),
    ]);
    if (!ids.length) return;
    try {
        for (const p of await productsByIds(ids)) names.value[p.id] = p.label;
    } catch (e) {
        console.warn('[marketing] could not name the products:', e);
    }
});
</script>

<template>
    <template v-if="entries.length">
        <dt>{{ t('marketing.extra.entries') }}</dt>
        <dd>
            <ul class="extra-entries" data-testid="marketing-extra-entries">
                <li v-for="e in entries" :key="e.registryEntryId">
                    {{ t(`marketing.form.mechanics.${e.kind}`) }}: {{ detail(e) }}
                    <MvStatusBadge
                        :variant="DISCOUNT_STATUS_BADGE_VARIANT[e.status as DiscountStatus]"
                        >{{ t(`discounts.status.${camelKey(e.status)}`) }}</MvStatusBadge
                    >
                </li>
            </ul>
        </dd>
    </template>
</template>

<style scoped>
.extra-entries {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
}
</style>
