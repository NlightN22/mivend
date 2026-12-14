<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvFormField, MvInput, MvNotice } from '@mivend/ui-kit';
import { savePolicyDraft } from '../../../api/commercialPolicies';
import {
    inputOfForm,
    policyIssues,
    type PolicyForm,
    type PolicyKind,
} from '../../../utils/commercialPolicyForm';
import PolicyRulesFields from './PolicyRulesFields.vue';
import PolicyScopeFields from './PolicyScopeFields.vue';

const props = defineProps<{
    kind: PolicyKind;
    initial: PolicyForm;
    uuid: string | null;
    // The revision of the draft being edited; null when the policy has no draft yet.
    revision: number | null;
}>();
const emit = defineEmits<{ saved: [uuid: string]; cancel: [] }>();
const { t, te } = useI18n();

const form = ref<PolicyForm>({ ...props.initial, names: { ...props.initial.names } });
const errors = ref<Record<string, string>>({});
const failure = ref('');
const busy = ref(false);
const summary = computed(() => Object.values(errors.value));

async function save(): Promise<void> {
    busy.value = true;
    errors.value = {};
    failure.value = '';
    try {
        const input = inputOfForm(props.kind, form.value, {
            uuid: props.uuid,
            expectedRevision: props.revision,
        });
        emit('saved', await savePolicyDraft(input));
    } catch (e) {
        const refused = policyIssues(e instanceof Error ? e.message : '');
        errors.value = Object.fromEntries(
            (refused?.issues ?? []).map(({ field, code }) => [
                field,
                `${t(`commercialPolicies.field.${field}`)}: ${t(`commercialPolicies.issue.${code}`)}`,
            ]),
        );
        const key = `commercialPolicies.error.${refused?.code}`;
        failure.value = te(key) ? t(key) : t('commercialPolicies.error.generic');
        console.warn('[commercial-policies] could not save the draft:', e);
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <form class="policy-form" data-testid="policy-form" @submit.prevent="save">
        <MvNotice v-if="failure" variant="error" data-testid="policy-errors">
            {{ failure }}
            <ul v-if="summary.length">
                <li v-for="line in summary" :key="line">{{ line }}</li>
            </ul>
        </MvNotice>
        <MvFormField :label="t('commercialPolicies.field.name')" :error="errors.name">
            <MvInput v-model="form.name" :error="!!errors.name" />
        </MvFormField>
        <div class="policy-form__row">
            <MvFormField :label="t('commercialPolicies.field.validFrom')" :error="errors.validFrom">
                <MvDateField v-model="form.validFrom" :error="!!errors.validFrom" />
            </MvFormField>
            <MvFormField :label="t('commercialPolicies.field.validTo')" :error="errors.validTo">
                <MvDateField v-model="form.validTo" :error="!!errors.validTo" />
            </MvFormField>
            <MvFormField
                v-if="kind === 'compatibility'"
                :label="t('commercialPolicies.field.precedence')"
                :error="errors.precedence"
            >
                <MvInput v-model="form.precedence" :error="!!errors.precedence" />
            </MvFormField>
        </div>
        <PolicyScopeFields v-model="form" :errors="errors" />
        <PolicyRulesFields v-model="form" :kind="kind" :errors="errors" />
        <div class="policy-form__actions">
            <MvButton native-type="submit" :loading="busy">{{
                t('commercialPolicies.actions.saveDraft')
            }}</MvButton>
            <MvButton variant="secondary" native-type="button" @click="emit('cancel')">{{
                t('commercialPolicies.actions.cancel')
            }}</MvButton>
        </div>
    </form>
</template>

<style scoped>
.policy-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 720px;
}

.policy-form__row,
.policy-form__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
}
</style>
