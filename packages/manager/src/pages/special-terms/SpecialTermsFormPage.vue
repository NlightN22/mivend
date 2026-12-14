<script setup lang="ts">
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { focusField, useSpecialTermsForm } from '../../composables/useSpecialTermsForm';
import SpecialTermsErrorSummary from '../../components/special-terms/SpecialTermsErrorSummary.vue';
import SpecialTermsEconomics from '../../components/special-terms/SpecialTermsEconomics.vue';
import SpecialTermsFormBenefit from '../../components/special-terms/SpecialTermsFormBenefit.vue';
import SpecialTermsFormScope from '../../components/special-terms/SpecialTermsFormScope.vue';
import SpecialTermsFormTerms from '../../components/special-terms/SpecialTermsFormTerms.vue';
import { formatDate } from '../../i18n/format';
import { benefitText } from '../../components/special-terms/benefit';

const { t } = useI18n();
const {
    form,
    options,
    party,
    errors,
    serverError,
    busy,
    saved,
    ready,
    renewed,
    draftId,
    draftContract,
    submit,
    saveDraft,
} = useSpecialTermsForm();
const { priceTypes, facets, customerSearch, customerOptions, remember } = options;

function setCustomers(ids: string[]): void {
    remember(customerOptions.value);
    form.counterpartyIds = ids;
}
</script>

<template>
    <CommercialTermsShell
        :title="
            draftId
                ? t('specialTerms.form.editTitle')
                : renewed
                  ? t('specialTerms.form.renewTitle')
                  : t('specialTerms.page.createTitle')
        "
    >
        <div class="special-terms-form">
            <div>
                <RouterLink class="special-terms-form__back" to="/commercial-terms/special-terms">{{
                    t('specialTerms.detail.back')
                }}</RouterLink>
            </div>

            <MvPanel v-if="renewed">
                <p class="special-terms-form__history">
                    {{ t('specialTerms.form.renewalOf') }} {{ benefitText(renewed) }},
                    {{ t('specialTerms.form.until', { date: formatDate(renewed.validTo) }) }}.
                    {{ renewed.justification }}
                </p>
            </MvPanel>

            <SpecialTermsErrorSummary
                :errors="errors"
                :server-error="serverError"
                @go="focusField"
            />

            <MvSkeleton v-if="!ready" />
            <form v-else novalidate @submit.prevent="submit">
                <MvPanel>
                    <div class="special-terms-form__sections">
                        <SpecialTermsFormScope
                            v-model:form="form"
                            v-model:search="customerSearch"
                            :errors="errors"
                            :customer-options="customerOptions"
                            :partner="party.partner.value"
                            @partner="party.choose"
                            @customers="setCustomers"
                        />
                        <SpecialTermsFormBenefit
                            v-model:form="form"
                            :errors="errors"
                            :price-types="priceTypes"
                            :facets="facets"
                        />
                        <SpecialTermsEconomics
                            v-if="form.benefitType === 'additional-discount'"
                            :subject="form"
                            :company-wide="form.allCustomers"
                        />
                        <SpecialTermsFormTerms
                            v-model:form="form"
                            :errors="errors"
                            :contract-number="draftContract"
                        />
                        <MvNotice v-if="saved" variant="success">{{
                            t('specialTerms.form.saved')
                        }}</MvNotice>
                        <div class="special-terms-form__actions">
                            <MvButton
                                variant="secondary"
                                :loading="busy === 'draft'"
                                :disabled="!!busy"
                                @click="saveDraft"
                                >{{ t('specialTerms.form.saveDraft') }}</MvButton
                            >
                            <MvButton
                                native-type="submit"
                                :loading="busy === 'submit'"
                                :disabled="!!busy"
                                >{{ t('specialTerms.form.submit') }}</MvButton
                            >
                            <RouterLink to="/commercial-terms/special-terms">{{
                                t('specialTerms.form.cancel')
                            }}</RouterLink>
                        </div>
                    </div>
                </MvPanel>
            </form>
        </div>
    </CommercialTermsShell>
</template>

<style scoped>
.special-terms-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 760px;
}

.special-terms-form__back {
    font-size: 13px;
}

.special-terms-form__history {
    margin: 0;
    overflow-wrap: anywhere;
}

.special-terms-form__sections {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
}

.special-terms-form__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}
</style>
