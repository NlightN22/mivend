<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { toAlphaCurrency } from 'shared/src/currency-code';
import type { LimitChangeRequestView } from '../../../api/contractLimitChange';
import { MAX_JUSTIFICATION } from '../../../api/contractLimitRules';
import type { ContractView } from '../../../api/contracts';
import { useLimitChangeForm } from '../../../composables/useLimitChangeForm';
import { formatDecimal } from '../contractFormat';
import LimitChangeRow from './LimitChangeRow.vue';
import LimitViolations from './LimitViolations.vue';

const props = defineProps<{ contract: ContractView; siblings: ContractView[] }>();
const emit = defineEmits<{ close: []; sent: [request: LimitChangeRequestView] }>();
const { t } = useI18n();
const form = useLimitChangeForm(props.contract, props.siblings);

const currency = computed(() =>
    props.contract.currency ? toAlphaCurrency(props.contract.currency) : '',
);
const toAdd = ref('');
const titleOf = (id: string): string => {
    const c = id === props.contract.id ? props.contract : props.siblings.find(s => s.id === id);
    return c ? `${c.number} · ${c.name || t('contracts.untitled')}` : id;
};
const options = computed(() => [
    { value: '', label: t('contracts.limit.pickContract') },
    ...form.addable.value.map(c => ({ value: c.id, label: titleOf(c.id) })),
]);
const total = computed(() => form.preview.value?.lines.find(l => l.level === 'counterparty'));
const violations = computed(() => form.preview.value?.violations ?? []);

function add(id: string): void {
    if (id) form.addRow(id);
    toAdd.value = '';
}
async function send(): Promise<void> {
    const sent = await form.submit();
    if (sent) emit('sent', sent);
}
</script>

<template>
    <MvModal
        :close-label="t('contracts.card.close')"
        :title="t('contracts.limit.title', { number: contract.number })"
        @close="emit('close')"
    >
        <form class="limit-form" @submit.prevent="send">
            <p class="limit-form__intro">{{ t('contracts.limit.intro') }}</p>
            <template v-for="(row, i) in form.rows.value" :key="row.contractId">
                <LimitChangeRow
                    v-model:row="form.rows.value[i]"
                    :title="titleOf(row.contractId)"
                    :currency="currency"
                    :problems="form.problems.value[row.contractId] ?? []"
                    :removable="row.contractId !== contract.id"
                    @remove="form.removeRow(row.contractId)"
                />
            </template>
            <MvFormField v-if="form.addable.value.length" :label="t('contracts.limit.alsoChange')">
                <MvSelect
                    :model-value="toAdd"
                    :options="options"
                    data-testid="limit-add-contract"
                    @update:model-value="add"
                />
                <p class="limit-form__hint">{{ t('contracts.limit.alsoChangeHint') }}</p>
            </MvFormField>
            <div v-if="total" class="limit-form__total" data-testid="limit-total">
                <strong>{{ t('contracts.limit.totalTitle') }}</strong>
                <span>{{
                    t('contracts.limit.totalLimit', {
                        from: formatDecimal(String(total.currentLimit ?? ''), currency),
                        to: formatDecimal(String(total.requestedLimit ?? ''), currency),
                    })
                }}</span>
                <span>{{
                    t('contracts.limit.totalDays', {
                        from: total.currentDebtDays ?? '—',
                        to: total.requestedDebtDays ?? '—',
                    })
                }}</span>
            </div>
            <LimitViolations
                v-if="violations.length"
                :violations="violations"
                :currency="currency"
                :can-add-contract="form.addable.value.length > 0"
            />
            <MvNotice v-else-if="form.previewFailed.value" variant="warning">{{
                t('contracts.limit.previewFailed')
            }}</MvNotice>
            <p v-else-if="form.previewing.value" class="limit-form__hint">
                {{ t('contracts.limit.checking') }}
            </p>
            <p v-else-if="!form.changed.value" class="limit-form__hint">
                {{ t('contracts.limit.nothingChanged') }}
            </p>
            <label class="limit-form__justification">
                <span>{{ t('contracts.limit.justification') }}</span>
                <textarea
                    v-model="form.justification.value"
                    rows="3"
                    :maxlength="MAX_JUSTIFICATION"
                    :placeholder="t('contracts.limit.justificationHint')"
                    data-testid="limit-justification"
                />
            </label>
            <MvNotice v-if="form.failure.value" variant="error">{{ form.failure.value }}</MvNotice>
            <div class="limit-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('contracts.limit.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :disabled="!form.canSend.value"
                    :loading="form.saving.value"
                    data-testid="limit-send"
                    >{{ t('contracts.limit.send') }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.limit-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.limit-form__intro,
.limit-form__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.limit-form__total {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    font-size: 14px;
}

.limit-form__justification {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 14px;
    font-weight: 600;
}

.limit-form__justification textarea {
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 10px 12px;
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    font-family: inherit;
    font-size: 14px;
    font-weight: 400;
    resize: vertical;
}

.limit-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
