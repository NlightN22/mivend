<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvSwitch } from '@mivend/ui-kit';

defineProps<{ error?: string }>();
const auto = defineModel<boolean>('auto', { required: true });
const noticeDays = defineModel<string>('noticeDays', { required: true });
const { t } = useI18n();
</script>

<template>
    <MvSwitch
        v-model="auto"
        :label="t('contracts.terms.autoRenewal')"
        data-testid="contract-auto-renewal"
    />
    <MvFormField
        v-if="auto"
        :label="t('contracts.terms.renewalNoticeDays')"
        :error="error"
        required
    >
        <MvInput v-model="noticeDays" inputmode="numeric" />
    </MvFormField>
</template>
