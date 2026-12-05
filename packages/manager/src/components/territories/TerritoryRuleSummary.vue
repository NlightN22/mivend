<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { describeCharacteristic } from '../../api/territoryRuleModel';
import type { TerritoryRuleItem } from '../../api/territoryProductRules';
import type { RangeLabels } from '../../composables/useRangeLabels';
import { formatDate } from '../../i18n/format';
import { formatMonth, lastMonthOfRule } from '../../utils/salesMonths';

const props = defineProps<{ rule: TerritoryRuleItem; labels: RangeLabels; monthly?: boolean }>();
const { t } = useI18n();

const list = (kind: 'collections' | 'brands' | 'products', ids: string[] | null): string =>
    (ids ?? []).map(id => props.labels.names[kind][id] ?? `#${id}`).join(', ');

const parts = computed(() => {
    const f = props.rule.filter;
    const entries: Array<[string, string]> = [
        ['groups', list('collections', f.collectionIds)],
        ['brands', list('brands', f.manufacturerIds)],
        [
            'properties',
            (f.properties ?? []).map(v => v.map(props.labels.valueName).join(' / ')).join('; '),
        ],
        [
            'characteristics',
            (f.characteristics ?? [])
                .map(c =>
                    describeCharacteristic(
                        {
                            key: c.key,
                            kind: c.kind as 'number' | 'boolean' | 'text',
                            contains: c.contains ?? '',
                            min: c.min == null ? '' : String(c.min),
                            max: c.max == null ? '' : String(c.max),
                            value: c.value ?? null,
                        },
                        {
                            yes: t('territoryProduct.range.characteristic.yes'),
                            no: t('territoryProduct.range.characteristic.no'),
                        },
                    ),
                )
                .join('; '),
        ],
        ['namePart', f.namePart ?? ''],
        ['products', list('products', f.productIds)],
    ];
    return entries.filter(([, text]) => text);
});
const period = computed(() => {
    const { validFrom, validTo } = props.rule;
    const from = props.monthly ? formatMonth(validFrom) : formatDate(validFrom);
    if (!validTo) return t('territoryProduct.range.periodFrom', { from });
    const to = props.monthly ? formatMonth(lastMonthOfRule(validTo)) : formatDate(validTo);
    return t(`territoryProduct.range.${props.monthly ? 'periodMonths' : 'periodRange'}`, {
        from,
        to,
    });
});
</script>

<template>
    <li class="rule-summary">
        <div class="rule-summary__head">
            <MvStatusBadge :variant="rule.exclude ? 'warning' : 'success'">{{
                t(
                    rule.exclude
                        ? 'territoryProduct.range.excluding'
                        : 'territoryProduct.range.including',
                )
            }}</MvStatusBadge>
            <span class="rule-summary__period">{{ period }}</span>
        </div>
        <dl class="rule-summary__parts">
            <div v-for="[key, text] in parts" :key="key">
                <dt>{{ t(`territoryProduct.range.${key}`) }}</dt>
                <dd>{{ text }}</dd>
            </div>
        </dl>
    </li>
</template>

<style scoped>
.rule-summary {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 16px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
}

.rule-summary__head {
    display: flex;
    align-items: center;
    gap: 12px;
}

.rule-summary__period {
    color: var(--app-text-grey);
    font-size: 13px;
}

.rule-summary__parts {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.rule-summary__parts dt {
    color: var(--app-text-grey);
    font-size: 12px;
}

.rule-summary__parts dd {
    margin: 0;
    overflow-wrap: anywhere;
}
</style>
