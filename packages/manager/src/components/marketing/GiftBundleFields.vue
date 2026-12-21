<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput } from '@mivend/ui-kit';
import { MAX_BUNDLE_PARTS, type BundleForm, type GiftForm } from '../../utils/giftBundleForm';
import SpecialTermsProductPicker from '../special-terms/SpecialTermsProductPicker.vue';

defineProps<{ kind: 'gift' | 'bundle'; gift: GiftForm; bundle: BundleForm }>();
const { t } = useI18n();

// The picker is multi-select; one product per slot keeps the last one chosen.
const one = (ids: string[]): string => ids[ids.length - 1] ?? '';
const ids = (id: string): string[] => (id ? [id] : []);
</script>

<template>
    <div v-if="kind === 'gift'" class="gift-bundle" data-testid="gift-fields">
        <MvFormField :label="t('marketing.gift.triggerProduct')">
            <SpecialTermsProductPicker
                :model-value="ids(gift.triggerProductId)"
                @update:model-value="gift.triggerProductId = one($event)"
            />
        </MvFormField>
        <MvFormField :label="t('marketing.gift.triggerQuantity')">
            <MvInput size="sm" inputmode="numeric" v-model="gift.triggerQuantity" />
        </MvFormField>
        <MvFormField :label="t('marketing.gift.giftProduct')">
            <SpecialTermsProductPicker
                :model-value="ids(gift.giftProductId)"
                @update:model-value="gift.giftProductId = one($event)"
            />
        </MvFormField>
        <MvFormField :label="t('marketing.gift.giftQuantity')">
            <MvInput size="sm" inputmode="numeric" v-model="gift.giftQuantity" />
        </MvFormField>
        <p class="hint">{{ t('marketing.gift.hint') }}</p>
    </div>
    <div v-else class="gift-bundle" data-testid="bundle-fields">
        <MvFormField :label="t('marketing.bundle.percent')">
            <MvInput size="sm" inputmode="numeric" v-model="bundle.percent" />
        </MvFormField>
        <fieldset v-for="(part, i) in bundle.parts" :key="i" class="part">
            <MvFormField :label="t('marketing.bundle.part', { n: i + 1 })">
                <SpecialTermsProductPicker
                    :model-value="ids(part.productId)"
                    @update:model-value="part.productId = one($event)"
                />
            </MvFormField>
            <MvFormField :label="t('marketing.bundle.quantity')">
                <MvInput size="sm" inputmode="numeric" v-model="part.quantity" />
            </MvFormField>
            <MvButton
                v-if="bundle.parts.length > 2"
                variant="ghost"
                size="sm"
                @click="bundle.parts.splice(i, 1)"
            >
                {{ t('marketing.bundle.remove') }}
            </MvButton>
        </fieldset>
        <MvButton
            v-if="bundle.parts.length < MAX_BUNDLE_PARTS"
            variant="secondary"
            size="sm"
            @click="bundle.parts.push({ productId: '', quantity: '' })"
        >
            {{ t('marketing.bundle.add') }}
        </MvButton>
        <p class="hint">{{ t('marketing.bundle.hint') }}</p>
    </div>
</template>

<style scoped>
.gift-bundle {
    display: grid;
    gap: 10px;
}
.part {
    display: grid;
    gap: 8px;
    border: 0;
    padding: 0;
    margin: 0;
}
.hint {
    margin: 0;
    color: var(--app-text-grey);
}
</style>
