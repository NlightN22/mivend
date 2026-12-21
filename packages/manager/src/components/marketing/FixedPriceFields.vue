<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput } from '@mivend/ui-kit';
import SpecialTermsProductPicker from '../special-terms/SpecialTermsProductPicker.vue';

defineProps<{ price: string; productIds: string[] }>();
defineEmits<{ 'update:price': [value: string]; 'update:productIds': [value: string[]] }>();
const { t } = useI18n();
</script>

<template>
    <MvFormField :label="t('marketing.fixedPrice.price')" required>
        <MvInput
            size="sm"
            data-testid="marketing-fixed-price"
            :model-value="price"
            @update:model-value="$emit('update:price', $event)"
        />
    </MvFormField>
    <MvFormField :label="t('marketing.fixedPrice.products')">
        <SpecialTermsProductPicker
            :model-value="productIds"
            @update:model-value="$emit('update:productIds', $event)"
        />
    </MvFormField>
</template>
