<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvSelect } from '@mivend/ui-kit';
import type { PositionRoleRuleRow } from '../../api/positionRoleRules';
import type { PositionRoleRuleInput } from '../../api/generated/graphql';
import { useRoleLabels } from '../../composables/useRoleLabels';

const props = defineProps<{
    rule: PositionRoleRuleRow | null;
    draft?: Partial<PositionRoleRuleInput>;
    roles: { code: string }[];
    positions: { erpId: string; name: string }[];
    saving: boolean;
}>();
const emit = defineEmits<{ close: []; save: [input: PositionRoleRuleInput] }>();
const { t } = useI18n();
const { roleName } = useRoleLabels();

const kind = ref(props.rule?.kind ?? props.draft?.kind ?? 'keyword');
const positionErpId = ref(props.rule?.positionErpId ?? props.draft?.positionErpId ?? '');
const keyword = ref(props.rule?.keyword ?? props.draft?.keyword ?? '');
const roleCode = ref(props.rule?.roleCode ?? props.draft?.roleCode ?? '');
const priority = ref(String(props.rule?.priority ?? props.draft?.priority ?? 100));

const kindOptions = computed(() =>
    ['position', 'keyword'].map(k => ({ value: k, label: t(`positionRoles.kind.${k}`) })),
);
const roleOptions = computed(() => [
    { value: '', label: t('positionRoles.form.choose') },
    ...props.roles.map(r => ({ value: r.code, label: roleName(r.code) })),
]);
const positionOptions = computed(() => [
    { value: '', label: t('positionRoles.form.choose') },
    ...props.positions.map(p => ({ value: p.erpId, label: p.name })),
]);
const valid = computed(
    () =>
        !!roleCode.value &&
        (kind.value === 'position' ? !!positionErpId.value : !!keyword.value.trim()) &&
        Number.isInteger(Number(priority.value)),
);

function submit(): void {
    if (!valid.value) return;
    emit('save', {
        id: props.rule?.id,
        kind: kind.value,
        positionErpId: kind.value === 'position' ? positionErpId.value : null,
        keyword: kind.value === 'keyword' ? keyword.value : null,
        roleCode: roleCode.value,
        priority: Number(priority.value),
    });
}
</script>

<template>
    <MvModal
        :title="t(rule ? 'positionRoles.form.editTitle' : 'positionRoles.form.addTitle')"
        @close="emit('close')"
    >
        <form class="rule-form" novalidate @submit.prevent="submit">
            <MvFormField v-if="!rule" :label="t('positionRoles.form.kind')">
                <MvSelect v-model="kind" :options="kindOptions" />
            </MvFormField>
            <MvFormField
                v-if="kind === 'position'"
                :label="t('positionRoles.form.position')"
                required
            >
                <MvSelect v-model="positionErpId" :options="positionOptions" :disabled="!!rule" />
            </MvFormField>
            <MvFormField v-else :label="t('positionRoles.form.keyword')" required>
                <MvInput v-model="keyword" :maxlength="100" />
                <p class="rule-form__hint">{{ t('positionRoles.form.keywordHint') }}</p>
            </MvFormField>
            <MvFormField :label="t('positionRoles.form.role')" required>
                <MvSelect v-model="roleCode" :options="roleOptions" />
            </MvFormField>
            <MvFormField v-if="kind === 'keyword'" :label="t('positionRoles.form.priority')">
                <MvInput v-model="priority" inputmode="numeric" />
            </MvFormField>
            <div class="rule-form__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('positionRoles.form.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="saving" :disabled="!valid">{{
                    t('positionRoles.form.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.rule-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
}
.rule-form__hint {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--app-text-body2);
}
.rule-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
