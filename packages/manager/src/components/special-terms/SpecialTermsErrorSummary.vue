<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { FIELD_ORDER, type SpecialTermsErrors, type SpecialTermsField } from './specialTermsForm';

const props = defineProps<{ errors: SpecialTermsErrors; serverError: string }>();
defineEmits<{ go: [field: SpecialTermsField] }>();
const { t } = useI18n();

const listed = computed(() => FIELD_ORDER.filter(field => props.errors[field]));
</script>

<template>
    <MvNotice v-if="listed.length || serverError" variant="error" data-testid="form-summary">
        <p v-if="serverError" class="special-terms-summary__server">{{ serverError }}</p>
        <template v-if="listed.length">
            <p class="special-terms-summary__title">{{ t('specialTerms.form.summary') }}</p>
            <ul class="special-terms-summary__list">
                <li v-for="field in listed" :key="field">
                    <button type="button" @click="$emit('go', field)">
                        {{ t(`specialTerms.form.fields.${field}`) }}:
                        {{ t(`specialTerms.form.errors.${errors[field]}`) }}
                    </button>
                </li>
            </ul>
        </template>
    </MvNotice>
</template>

<style scoped>
.special-terms-summary__server,
.special-terms-summary__title {
    margin: 0;
    overflow-wrap: anywhere;
}

.special-terms-summary__list {
    margin: 6px 0 0;
    padding-left: 18px;
}

.special-terms-summary__list button {
    background: none;
    border: none;
    padding: 2px 0;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: underline;
    cursor: pointer;
}
</style>
