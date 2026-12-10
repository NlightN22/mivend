<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvFormField, MvInput, MvModal, MvNotice } from '@mivend/ui-kit';
import type { StructureKind } from '../../api/partnerStructure';
import {
    usePartnerStructureDialog,
    type PartnerRef,
} from '../../composables/usePartnerStructureDialog';
import PartnerPicker from './PartnerPicker.vue';

const props = defineProps<{ kind: StructureKind; partner: PartnerRef }>();
const emit = defineEmits<{ close: []; done: [kind: StructureKind] }>();
const { t } = useI18n();
const form = usePartnerStructureDialog(props.kind, props.partner);

const confirmText = computed(() =>
    t(`partners.structure.confirm.${props.kind}`, {
        from: props.partner.name,
        to: form.target.value?.name ?? '',
        name: form.newName.value.trim(),
        counterparties: form.selected.value.map(c => c.name).join(', '),
        n: form.selected.value.length,
    }),
);

async function submit(): Promise<void> {
    if (await form.submit()) emit('done', props.kind);
}
</script>

<template>
    <MvModal
        :title="t(`partners.structure.titles.${kind}`)"
        :close-label="t('partners.structure.close')"
        @close="emit('close')"
    >
        <form class="structure-dialog" novalidate @submit.prevent="form.toConfirm">
            <template v-if="form.step.value === 'form'">
                <p class="structure-dialog__hint">{{ t(`partners.structure.hints.${kind}`) }}</p>
                <MvFormField
                    v-if="form.needsCounterparties"
                    :label="t(`partners.structure.counterpartiesLabel.${kind}`)"
                >
                    <MvInput
                        v-model="form.term.value"
                        :placeholder="t('partners.structure.searchPlaceholder')"
                    />
                    <ul class="structure-dialog__list">
                        <li v-for="c in form.counterparties.value" :key="c.counterpartyId">
                            <MvCheckbox
                                :model-value="form.selectedIds.value.includes(c.counterpartyId)"
                                :label="`${c.name} (${c.inn || '—'})`"
                                @update:model-value="form.toggle(c.counterpartyId)"
                            />
                        </li>
                    </ul>
                    <p
                        v-if="!form.searching.value && !form.counterparties.value.length"
                        class="structure-dialog__meta"
                    >
                        {{ t('partners.structure.noMatches') }}
                    </p>
                    <p
                        v-else-if="form.totalMatches.value > form.counterparties.value.length"
                        class="structure-dialog__meta"
                    >
                        {{
                            t('partners.structure.moreMatches', {
                                shown: form.counterparties.value.length,
                                total: form.totalMatches.value,
                            })
                        }}
                    </p>
                    <p
                        v-if="kind === 'split' && form.selectedIds.value.length"
                        class="structure-dialog__meta"
                    >
                        {{
                            t('partners.structure.selectedCount', {
                                n: form.selectedIds.value.length,
                            })
                        }}
                    </p>
                </MvFormField>
                <MvFormField v-if="kind === 'split'" :label="t('partners.structure.newName')">
                    <MvInput v-model="form.newName.value" />
                </MvFormField>
                <PartnerPicker
                    v-if="form.needsTarget"
                    v-model="form.target.value"
                    :label="t(`partners.structure.targetLabel.${kind}`)"
                    :exclude-id="partner.id"
                />
                <MvFormField :label="t('partners.structure.reason')">
                    <MvInput v-model="form.reason.value" />
                </MvFormField>
                <MvNotice v-if="form.error.value" variant="warning">{{
                    t(form.error.value)
                }}</MvNotice>
                <div class="structure-dialog__actions">
                    <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                        t('common.cancel')
                    }}</MvButton>
                    <MvButton native-type="submit" :disabled="!form.canContinue.value">{{
                        t('partners.structure.next')
                    }}</MvButton>
                </div>
            </template>
            <template v-else>
                <MvNotice variant="info">
                    <p class="structure-dialog__line">{{ confirmText }}</p>
                    <p class="structure-dialog__line">{{ t('partners.structure.fromToday') }}</p>
                    <p class="structure-dialog__line">
                        {{ t('partners.structure.reasonIs', { reason: form.reason.value.trim() }) }}
                    </p>
                </MvNotice>
                <div class="structure-dialog__actions">
                    <MvButton variant="secondary" native-type="button" @click="form.back">{{
                        t('partners.structure.back')
                    }}</MvButton>
                    <MvButton native-type="button" :loading="form.saving.value" @click="submit">{{
                        t(`partners.structure.submit.${kind}`)
                    }}</MvButton>
                </div>
            </template>
        </form>
    </MvModal>
</template>

<style scoped>
.structure-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.structure-dialog__hint,
.structure-dialog__line {
    margin: 0;
}

.structure-dialog__hint,
.structure-dialog__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}

.structure-dialog__list {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 240px;
    overflow-y: auto;
}

.structure-dialog__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
