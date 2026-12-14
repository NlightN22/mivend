<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput } from '@mivend/ui-kit';
import { useDebouncedSearch } from '../../composables/useDebouncedSearch';
import { searchPartnerOptions, type PartyOption } from '../../api/specialTermsParties';

defineProps<{ partner: PartyOption | null; error?: string }>();
const emit = defineEmits<{ pick: [partner: PartyOption | null] }>();
const { t } = useI18n();
const search = useDebouncedSearch<PartyOption[]>(searchPartnerOptions, []);

function pick(partner: PartyOption): void {
    emit('pick', partner);
    search.term.value = '';
}
</script>

<template>
    <MvFormField :label="t('specialTerms.form.fields.partnerId')" :error="error">
        <div class="partner-picker">
            <div v-if="partner" class="partner-picker__chosen">
                <span data-testid="special-terms-partner">{{ partner.label }}</span>
                <MvButton variant="secondary" native-type="button" @click="emit('pick', null)">{{
                    t('specialTerms.form.changePartner')
                }}</MvButton>
            </div>
            <template v-else>
                <MvInput
                    v-model="search.term.value"
                    size="sm"
                    :error="!!error"
                    :placeholder="t('specialTerms.form.partnerSearch')"
                />
                <p
                    v-if="
                        search.term.value.trim() &&
                        !search.loading.value &&
                        !search.results.value.length
                    "
                    class="partner-picker__none"
                >
                    {{ t('specialTerms.form.noPartners') }}
                </p>
                <ul v-if="search.results.value.length" class="partner-picker__list">
                    <li v-for="option in search.results.value" :key="option.value">
                        <button type="button" class="partner-picker__option" @click="pick(option)">
                            {{ option.label }}
                        </button>
                    </li>
                </ul>
            </template>
        </div>
    </MvFormField>
</template>

<style scoped>
.partner-picker {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
}

.partner-picker__chosen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    overflow-wrap: anywhere;
}

.partner-picker__none {
    margin: 0;
    font-size: 12px;
    color: var(--app-text-grey);
}

.partner-picker__list {
    max-height: 220px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
}

.partner-picker__option {
    width: 100%;
    padding: 8px 4px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
}

.partner-picker__option:hover,
.partner-picker__option:focus-visible {
    text-decoration: underline;
}
</style>
