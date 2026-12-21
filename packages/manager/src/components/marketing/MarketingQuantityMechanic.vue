<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { productsByIds } from '../../api/territoryProduct';
import { fromMinorUnits } from '../special-terms/benefit';
import type { MarketingActivityDetail } from '../../api/marketing';

const props = defineProps<{ activity: MarketingActivityDetail }>();
const { t } = useI18n();
const names = ref<Record<string, string>>({});
const name = (id: string): string => names.value[id] ?? `#${id}`;

onMounted(async () => {
    const { gift, bundle, fixedPriceProductIds } = props.activity;
    const ids = fixedPriceProductIds
        ? fixedPriceProductIds
        : gift
          ? [gift.triggerProductId, gift.giftProductId]
          : (bundle?.parts.map(p => p.productId) ?? []);
    if (!ids.length) return;
    try {
        for (const p of await productsByIds(ids)) names.value[p.id] = p.label;
    } catch (e) {
        console.warn('[marketing] could not name the products:', e);
    }
});
</script>

<template>
    <template v-if="activity.fixedPrice != null">
        <dt>{{ t('marketing.form.mechanics.fixed-price') }}</dt>
        <dd data-testid="marketing-fixed-price">
            {{
                t('marketing.fixedPrice.summary', {
                    price: fromMinorUnits(activity.fixedPrice),
                    target: activity.fixedPriceProductIds
                        ? activity.fixedPriceProductIds.map(name).join(', ')
                        : activity.productGroup,
                })
            }}
        </dd>
    </template>
    <template v-else-if="activity.gift">
        <dt>{{ t('marketing.form.mechanics.gift') }}</dt>
        <dd data-testid="marketing-gift">
            {{
                t('marketing.gift.summary', {
                    trigger: name(activity.gift.triggerProductId),
                    triggerQuantity: activity.gift.triggerQuantity,
                    gift: name(activity.gift.giftProductId),
                    giftQuantity: activity.gift.giftQuantity,
                })
            }}
        </dd>
    </template>
    <template v-else-if="activity.bundle">
        <dt>{{ t('marketing.form.mechanics.bundle') }}</dt>
        <dd data-testid="marketing-bundle">
            {{
                t('marketing.bundle.summary', {
                    percent: activity.bundle.percent,
                    parts: activity.bundle.parts
                        .map(p => `${name(p.productId)} × ${p.quantity}`)
                        .join(', '),
                })
            }}
        </dd>
    </template>
</template>
