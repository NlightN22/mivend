<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { MvButton, MvDateTimeCell, MvNotice, MvPanel, formatDocumentNumber } from '@mivend/ui-kit';
import { equipmentAnnexBlock, settlementBlock } from '../../api/contractEquipment';
import type { ContractView } from '../../api/contracts';
import { useEquipmentAnnex } from '../../composables/useEquipmentAnnex';
import { permissionReason } from '../../utils/permissionReason';
import type { ContractDocumentRow } from '../../api/contractDocuments';
import type { SettleInput } from '../../composables/useEquipmentAnnex';
import EquipmentAnnexModal from './EquipmentAnnexModal.vue';
import EquipmentSettlementModal from './EquipmentSettlementModal.vue';

const props = defineProps<{
    contract: ContractView;
    canIssue: boolean;
    canOpenTemplates: boolean;
}>();
const { t, te } = useI18n();
const state = useEquipmentAnnex(toRef(() => props.contract.id));
const open = ref(false);
const settling = ref<ContractDocumentRow | null>(null);
const today = new Date().toISOString().slice(0, 10);
const block = computed(() => equipmentAnnexBlock(props.contract));
const reason = computed(() =>
    !props.canIssue
        ? permissionReason({ t, te }, ['ManageContracts'])
        : block.value
          ? t(`contracts.equipment.annex.block.${block.value}`)
          : '',
);

async function submit(description: string, language: string): Promise<void> {
    if (await state.issue(description, language)) open.value = false;
}

const pendingAnnexes = computed(
    () =>
        new Set(
            state.acts.value.filter(a => a.actState === 'pending').map(a => a.actAnnexUuid ?? ''),
        ),
);

const settleReason = (annex: ContractDocumentRow): string => {
    if (!props.canIssue) return permissionReason({ t, te }, ['ManageContracts']);
    const block = settlementBlock(annex, today, pendingAnnexes.value.has(annex.uuid));
    return block ? t(`contracts.equipment.annex.settlement.block.${block}`) : '';
};

const withdrawReason = (act: ContractDocumentRow): string => {
    if (!props.canIssue) return permissionReason({ t, te }, ['ManageContracts']);
    return act.actState === 'pending'
        ? ''
        : t('contracts.equipment.annex.settlement.withdrawBlock.notPending');
};

async function settle(input: SettleInput): Promise<void> {
    if (await state.settle(input)) settling.value = null;
}
</script>

<template>
    <MvPanel :title="t('contracts.equipment.annex.title')" data-testid="equipment-annex">
        <p class="annex__hint">
            {{ t('contracts.equipment.annex.hint') }}
            {{ t('contracts.equipment.annex.settlement.actHint') }}
        </p>
        <span :title="reason || undefined">
            <MvButton
                variant="secondary"
                native-type="button"
                :disabled="!!reason"
                data-testid="annex-open"
                @click="open = true"
                >{{ t('contracts.equipment.annex.issue') }}</MvButton
            >
        </span>
        <p v-if="reason" class="annex__hint" data-testid="annex-reason">{{ reason }}</p>
        <MvNotice v-if="state.error.value && !open" variant="error">
            {{ state.error.value }}
            <RouterLink
                v-if="state.needsTemplate.value && canOpenTemplates"
                to="/commercial-terms/print-templates"
                >{{ t('contracts.forms.openTemplates') }}</RouterLink
            >
        </MvNotice>
        <MvNotice v-if="state.failed.value" variant="warning">{{
            t('contracts.forms.loadFailed')
        }}</MvNotice>
        <ul v-if="state.annexes.value.length" class="annex__list">
            <li v-for="doc in state.annexes.value" :key="doc.uuid" class="annex__item">
                <strong>{{ formatDocumentNumber(doc.number) }}</strong>
                <span class="annex__hint">
                    {{ t('contracts.forms.issued', { name: doc.issuedByName, at: '' }) }}
                    <MvDateTimeCell :value="doc.issuedAt as string" />
                </span>
                <a :href="doc.downloadUrl">{{ t('contracts.forms.download') }}</a>
                <span v-if="doc.settlement" class="annex__hint">
                    {{
                        t('contracts.equipment.annex.settlement.settled', {
                            outcome: t(
                                `contracts.equipment.annex.settlement.outcomes.${doc.settlement}`,
                            ),
                            at: '',
                        })
                    }}
                    <MvDateTimeCell :value="doc.settledAt as string" />
                </span>
                <template v-else>
                    <span :title="settleReason(doc) || undefined">
                        <MvButton
                            variant="secondary"
                            native-type="button"
                            :disabled="!!settleReason(doc)"
                            :data-testid="`annex-settle-${doc.uuid}`"
                            @click="settling = doc"
                            >{{ t('contracts.equipment.annex.settlement.settle') }}</MvButton
                        >
                    </span>
                    <span v-if="settleReason(doc)" class="annex__hint">{{
                        settleReason(doc)
                    }}</span>
                </template>
            </li>
        </ul>
        <ul v-if="state.acts.value.length" class="annex__list" data-testid="settlement-acts">
            <li v-for="doc in state.acts.value" :key="doc.uuid" class="annex__item">
                <strong>{{
                    t('contracts.equipment.annex.settlement.act', {
                        number: formatDocumentNumber(doc.number),
                    })
                }}</strong>
                <span class="annex__hint">{{
                    t(`contracts.equipment.annex.settlement.outcomes.${doc.actOutcome}`)
                }}</span>
                <span class="annex__hint" :data-testid="`act-state-${doc.uuid}`">{{
                    t(`contracts.equipment.annex.settlement.actState.${doc.actState ?? 'approved'}`)
                }}</span>
                <a :href="doc.downloadUrl">{{ t('contracts.forms.download') }}</a>
                <span :title="withdrawReason(doc) || undefined">
                    <MvButton
                        variant="secondary"
                        native-type="button"
                        :disabled="!!withdrawReason(doc) || state.issuing.value"
                        :data-testid="`act-withdraw-${doc.uuid}`"
                        @click="state.withdraw(doc.uuid)"
                        >{{ t('contracts.equipment.annex.settlement.withdraw') }}</MvButton
                    >
                </span>
                <span v-if="withdrawReason(doc)" class="annex__hint">{{
                    withdrawReason(doc)
                }}</span>
            </li>
        </ul>
        <p v-else-if="!state.failed.value" class="annex__hint">
            {{ t('contracts.equipment.annex.empty') }}
        </p>
        <EquipmentAnnexModal
            v-if="open"
            :issuing="state.issuing.value"
            :error="state.error.value"
            :term-end="contract.validTo ?? null"
            @close="open = false"
            @submit="submit"
        />
        <EquipmentSettlementModal
            v-if="settling"
            :annex="settling"
            :issuing="state.issuing.value"
            :error="state.error.value"
            @close="settling = null"
            @submit="settle"
        />
    </MvPanel>
</template>

<style scoped>
.annex__hint {
    margin: 8px 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.annex__list {
    display: grid;
    gap: 10px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}

.annex__item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
