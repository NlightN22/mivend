<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { MvPanel, MvWizard } from '@mivend/ui-kit';
import PartnerWizardConfirmStep from '../../components/partners/wizard/PartnerWizardConfirmStep.vue';
import PartnerWizardCounterpartyStep from '../../components/partners/wizard/PartnerWizardCounterpartyStep.vue';
import PartnerWizardSitesStep from '../../components/partners/wizard/PartnerWizardSitesStep.vue';
import { usePartnerWizard } from '../../composables/usePartnerWizard';
import type { WizardField } from '../../composables/partnerWizardRules';

const { t } = useI18n();
const router = useRouter();
const queryId = useRoute().query.counterpartyId;

function focusField(field: WizardField): void {
    const holder = document.querySelector<HTMLElement>(`main [data-field="${field}"]`);
    const control = holder?.querySelector<HTMLElement>('input, select, button');
    (control ?? holder)?.focus();
}

const wizard = usePartnerWizard(focusField, typeof queryId === 'string' ? queryId : null);
const steps = computed(() =>
    (['counterparty', 'sites', 'confirm'] as const).map(key => ({
        key,
        label: t(`partners.wizard.steps.${key}`),
    })),
);
const nextReason = computed(() =>
    wizard.nextBlocker.value ? t(`partners.wizard.issues.${wizard.nextBlocker.value.code}`) : '',
);

async function submit(): Promise<void> {
    const id = await wizard.submit();
    if (id) await router.push(`/partners/${id}`);
}
</script>

<template>
    <div>
        <div class="partner-create__breadcrumb">
            <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink> /
            {{ t('partners.create.title') }}
        </div>
        <h1 class="partner-create__title">
            {{ t('partners.create.title') }}
            <GlossaryHint term="partner" />
        </h1>
        <MvPanel>
            <MvWizard
                :steps="steps"
                :model-value="wizard.step.value"
                :next-disabled-reason="nextReason"
                :hide-next="wizard.step.value === 'confirm'"
                :busy="wizard.submitting.value"
                @update:model-value="wizard.goTo"
            >
                <PartnerWizardCounterpartyStep
                    v-if="wizard.step.value === 'counterparty'"
                    :picked="wizard.counterparty.value"
                    :error="
                        wizard.showErrors.value && wizard.fieldHasError('counterparty')
                            ? t('partners.errors.counterpartyRequired')
                            : undefined
                    "
                    @pick="wizard.pick"
                    @clear="wizard.clearCounterparty"
                />
                <PartnerWizardSitesStep
                    v-else-if="wizard.step.value === 'sites' && wizard.counterparty.value"
                    :counterparty-id="wizard.counterparty.value.counterpartyId"
                    :own-sites="wizard.ownSites.value"
                    :extra-sites="wizard.extraSites.value"
                    :no-sites="wizard.warnings.value.some(w => w.code === 'noSites')"
                    @add="wizard.addSite"
                    @remove="wizard.removeSite"
                />
                <PartnerWizardConfirmStep
                    v-else-if="wizard.step.value === 'confirm'"
                    :wizard="wizard"
                    @submit="submit"
                />
            </MvWizard>
        </MvPanel>
    </div>
</template>

<style scoped>
.partner-create__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.partner-create__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.partner-create__title {
    margin: 0 0 14px;
    font-size: 28px;
    letter-spacing: -0.03em;
}
</style>
