<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import type { FacetOption } from '../../api/discounts';
import {
    emptyExtra,
    EXTRA_MECHANIC_TYPES,
    MAX_EXTRA_MECHANICS,
    type ExtraMechanicForm,
} from '../../utils/marketingExtraMechanics';
import FixedPriceFields from './FixedPriceFields.vue';
import GiftBundleFields from './GiftBundleFields.vue';

const props = defineProps<{ extras: ExtraMechanicForm[]; facets: FacetOption[] }>();
const { t } = useI18n();
const values = (code: string): { value: string; label: string }[] =>
    props.facets.find(f => f.code === code)?.values.map(v => ({ value: v.code, label: v.name })) ??
    [];
const grouped = (e: ExtraMechanicForm): boolean =>
    e.benefitType === 'additional-discount' ||
    (e.benefitType === 'fixed-price' && e.productIds.length === 0);
</script>

<template>
    <section class="extras" data-testid="marketing-extras">
        <h3>{{ t('marketing.extra.title') }}</h3>
        <p class="extras__hint">{{ t('marketing.extra.hint') }}</p>
        <div
            v-for="(extra, index) in extras"
            :key="index"
            class="extras__item"
            data-testid="marketing-extra"
        >
            <MvFormField :label="t('marketing.form.mechanic')">
                <MvSelect
                    :model-value="extra.benefitType"
                    :options="
                        EXTRA_MECHANIC_TYPES.map(value => ({
                            value,
                            label: t(`marketing.form.mechanics.${value}`),
                        }))
                    "
                    @update:model-value="extra.benefitType = $event"
                />
            </MvFormField>
            <MvFormField
                v-if="extra.benefitType === 'additional-discount'"
                :label="t('marketing.form.percent')"
                required
            >
                <MvInput size="sm" v-model="extra.percent" />
            </MvFormField>
            <GiftBundleFields
                v-if="extra.benefitType === 'gift' || extra.benefitType === 'bundle'"
                :kind="extra.benefitType"
                :gift="extra.gift"
                :bundle="extra.bundle"
            />
            <FixedPriceFields
                v-if="extra.benefitType === 'fixed-price'"
                v-model:price="extra.fixedPrice"
                v-model:product-ids="extra.productIds"
            />
            <template v-if="grouped(extra)">
                <MvFormField :label="t('marketing.form.productGroup')">
                    <MvSelect
                        :model-value="extra.facetCode"
                        :options="[
                            { value: '', label: t('marketing.form.selectProperty') },
                            ...facets.map(f => ({ value: f.code, label: f.name })),
                        ]"
                        @update:model-value="
                            extra.facetCode = $event;
                            extra.facetValueCode = '';
                        "
                    />
                </MvFormField>
                <MvFormField :label="t('marketing.form.value')">
                    <MvSelect
                        :model-value="extra.facetValueCode"
                        :options="[
                            { value: '', label: t('marketing.form.selectValue') },
                            ...values(extra.facetCode),
                        ]"
                        @update:model-value="extra.facetValueCode = $event"
                    />
                </MvFormField>
            </template>
            <MvButton
                size="sm"
                variant="ghost"
                data-testid="marketing-extra-remove"
                @click="extras.splice(index, 1)"
            >
                {{ t('marketing.extra.remove') }}
            </MvButton>
        </div>
        <MvButton
            v-if="extras.length < MAX_EXTRA_MECHANICS"
            size="sm"
            variant="secondary"
            data-testid="marketing-extra-add"
            @click="extras.push(emptyExtra())"
        >
            {{ t('marketing.extra.add') }}
        </MvButton>
    </section>
</template>

<style scoped>
.extras,
.extras__item {
    display: grid;
    gap: 10px;
}
.extras__item {
    padding: 12px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
}
.extras__hint {
    margin: 0;
    color: var(--el-text-color-secondary);
}
</style>
