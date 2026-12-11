<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { WizardIssue } from '../../../composables/partnerWizardRules';

defineProps<{ errors: WizardIssue[]; warnings: WizardIssue[] }>();
const { t } = useI18n();
</script>

<template>
    <section class="wizard-check" :aria-label="t('partners.wizard.checklist.title')">
        <h2 class="wizard-check__title">{{ t('partners.wizard.checklist.title') }}</h2>
        <p v-if="!errors.length && !warnings.length" class="wizard-check__ok">
            {{ t('partners.wizard.checklist.ready') }}
        </p>
        <ul v-if="errors.length" class="wizard-check__list">
            <li v-for="i in errors" :key="i.code" class="wizard-check__error">
                {{ t(`partners.wizard.issues.${i.code}`) }}
            </li>
        </ul>
        <ul v-if="warnings.length" class="wizard-check__list">
            <li v-for="i in warnings" :key="i.code" class="wizard-check__warning">
                {{ t(`partners.wizard.issues.${i.code}`) }}
            </li>
        </ul>
    </section>
</template>

<style scoped>
.wizard-check__title {
    margin: 0 0 6px;
    font-size: 16px;
}

.wizard-check__list {
    margin: 0 0 8px;
    padding-left: 20px;
    font-size: 13px;
}

.wizard-check__error {
    color: var(--app-danger-fg);
}

.wizard-check__warning,
.wizard-check__ok {
    color: var(--app-text-grey);
}
</style>
