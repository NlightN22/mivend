<script setup lang="ts">
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import FormDraftNotice from '../../components/commercial-terms/FormDraftNotice.vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { fieldId, focusField } from '../../composables/specialTermsFocus';
import { useAuthStore } from '../../stores/auth';
import SpecialTermsSignedPaper from '../../components/special-terms/SpecialTermsSignedPaper.vue';
import { useSpecialTermsForm } from '../../composables/useSpecialTermsForm';
import SpecialTermsErrorSummary from '../../components/special-terms/SpecialTermsErrorSummary.vue';
import SpecialTermsEconomics from '../../components/special-terms/SpecialTermsEconomics.vue';
import SpecialTermsRebateOffer from '../../components/special-terms/SpecialTermsRebateOffer.vue';
import SpecialTermsFormBenefit from '../../components/special-terms/SpecialTermsFormBenefit.vue';
import SpecialTermsFormScope from '../../components/special-terms/SpecialTermsFormScope.vue';
import SpecialTermsFormTerms from '../../components/special-terms/SpecialTermsFormTerms.vue';
import { formatDate } from '../../i18n/format';
import { benefitText } from '../../components/special-terms/benefit';
import DocumentScopeBlock from '../../components/document-scope/DocumentScopeBlock.vue';
import DocumentTemplatePicker from '../../components/document-template/DocumentTemplatePicker.vue';
import SpecialTermsSummary from '../../components/special-terms/SpecialTermsSummary.vue';

const { t } = useI18n();
const {
    form,
    caps,
    options,
    party,
    templates,
    errors,
    serverError,
    busy,
    saved,
    ready,
    renewed,
    draftId,
    draftContract,
    scope,
    scopeBlock,
    submit,
    saveDraft,
    restored,
    discardDraft,
} = useSpecialTermsForm();
const auth = useAuthStore();
const {
    priceTypes,
    priceTypeNames,
    contractPriceType,
    facets,
    customerSearch,
    customerOptions,
    remember,
} = options;

function setCustomers(ids: string[]): void {
    remember(customerOptions.value);
    form.counterpartyIds = ids;
}
</script>

<template>
    <CommercialTermsShell
        term="specialTerms"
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

            <FormDraftNotice v-if="restored" :disabled="!!busy" @discard="discardDraft" />

            <SpecialTermsErrorSummary
                :errors="errors"
                :server-error="serverError"
                @go="focusField"
            />

            <MvSkeleton v-if="!ready" />
            <form v-else novalidate @submit.prevent="submit">
                <MvPanel>
                    <div class="special-terms-form__sections">
                        <DocumentTemplatePicker
                            :id="fieldId('templateUuid')"
                            v-model="form.templateUuid"
                            :state="templates"
                            :error="
                                errors.templateUuid
                                    ? t('documentTemplates.errors.CHOICE_REQUIRED')
                                    : undefined
                            "
                        />
                        <SpecialTermsFormScope
                            v-model:form="form"
                            v-model:search="customerSearch"
                            :errors="errors"
                            :customer-options="customerOptions"
                            :partner="party.partner.value"
                            :partner-total="party.total.value"
                            @partner="party.choose"
                            @all="party.selectAll"
                            @customers="setCustomers"
                        />
                        <SpecialTermsSignedPaper
                            v-if="draftId && form.commitmentLevel === 'customer-signed'"
                            :key="draftId + ':' + form.contractCommitmentId"
                            :entry-id="draftId"
                            :can-upload="auth.hasPermission('ManageContractFiles')"
                        />
                        <DocumentScopeBlock
                            ref="scopeBlock"
                            :state="scope"
                            :entry-id="draftId || undefined"
                            :source-id="renewed?.id"
                        />
                        <SpecialTermsFormBenefit
                            v-model:form="form"
                            :errors="errors"
                            :price-types="priceTypes"
                            :price-type-names="priceTypeNames"
                            :contract-price-type="contractPriceType"
                            :facets="facets"
                            :template="templates.selected.value"
                        />
                        <SpecialTermsEconomics
                            v-if="['additional-discount', 'markup'].includes(form.benefitType)"
                            :markup="form.benefitType === 'markup'"
                            :subject="form"
                            :company-wide="form.allCustomers"
                        />
                        <SpecialTermsRebateOffer
                            v-if="
                                !['fixed-price', 'markup'].includes(form.benefitType) &&
                                party.partner.value
                            "
                            :partner-id="party.partner.value.value"
                        />
                        <SpecialTermsFormTerms
                            v-model:form="form"
                            :errors="errors"
                            :contract-number="draftContract"
                            :template="templates.selected.value"
                            :caps="caps"
                        />
                        <SpecialTermsSummary
                            :form="form"
                            :facets="facets"
                            :price-type-names="priceTypeNames"
                            :partner-name="party.partner.value?.label ?? ''"
                            :customer-names="
                                customerOptions
                                    .filter(o => form.counterpartyIds.includes(o.value))
                                    .map(o => o.label)
                            "
                            :template="templates.selected.value"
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
