<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvSelect } from '@mivend/ui-kit';
import type { DraftScope } from '../../../utils/partnerCommitmentDraft';
import BrandPicker from '../../contracts/BrandPicker.vue';
import CategoryPicker from '../../contracts/CategoryPicker.vue';
import { scopeOptions } from './commitmentLabels';

defineProps<{ row: DraftScope; disabled?: boolean }>();
const { t } = useI18n();
const scopes = scopeOptions(t);
</script>

<template>
    <MvFormField :label="t('partnerCommitmentTree.field.products')">
        <MvSelect v-model="row.scope" :options="scopes" :disabled="disabled" />
    </MvFormField>
    <MvFormField v-if="row.scope === 'brand'" :label="t('partnerCommitmentTree.scope.brand')">
        <BrandPicker v-model="row.brandManufacturerId" :class="{ 'scope-fields--off': disabled }" />
    </MvFormField>
    <MvFormField v-if="row.scope === 'category'" :label="t('partnerCommitmentTree.scope.category')">
        <CategoryPicker
            v-model="row.productCategoryId"
            :class="{ 'scope-fields--off': disabled }"
        />
    </MvFormField>
</template>

<style scoped>
.scope-fields--off {
    pointer-events: none;
    opacity: 0.6;
}
</style>
