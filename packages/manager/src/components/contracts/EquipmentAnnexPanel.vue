<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { MvButton, MvDateTimeCell, MvNotice, MvPanel, formatDocumentNumber } from '@mivend/ui-kit';
import { equipmentAnnexBlock } from '../../api/contractEquipment';
import type { ContractView } from '../../api/contracts';
import { useEquipmentAnnex } from '../../composables/useEquipmentAnnex';
import { permissionReason } from '../../utils/permissionReason';
import EquipmentAnnexModal from './EquipmentAnnexModal.vue';

const props = defineProps<{
    contract: ContractView;
    canIssue: boolean;
    canOpenTemplates: boolean;
}>();
const { t, te } = useI18n();
const state = useEquipmentAnnex(toRef(() => props.contract.id));
const open = ref(false);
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
</script>

<template>
    <MvPanel :title="t('contracts.equipment.annex.title')" data-testid="equipment-annex">
        <p class="annex__hint">
            {{ t('contracts.equipment.annex.hint') }}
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
