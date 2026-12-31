<script setup lang="ts">
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvInput,
    MvModal,
    MvNotice,
    MvSkeleton,
    MvEntityActionButton,
} from '@mivend/ui-kit';
import { useChildrenEditor } from '../../composables/useChildrenEditor';
import { minorToInputText, parseMajorToMinor } from '../../utils/salesPlanAmounts';
import type { SalesPlanLine } from '../../api/salesPlans';

const props = defineProps<{
    versionId: string;
    metric: string;
    parent: SalesPlanLine;
    childKind: 'partner';
}>();
const emit = defineEmits<{ close: []; saved: [] }>();

const { t } = useI18n();
const editor = useChildrenEditor(props.versionId, props.metric, props.parent, props.childKind);
onMounted(() => void editor.load());

const typed = ref<Record<string, string>>({});
const invalid = ref<Record<string, boolean>>({});
const shown = (key: string, minor: number): string => typed.value[key] ?? minorToInputText(minor);
function commit(key: string): void {
    const text = typed.value[key];
    if (text === undefined) return;
    const minor = parseMajorToMinor(text);
    invalid.value = { ...invalid.value, [key]: minor === null };
    if (minor === null) return;
    delete typed.value[key];
    editor.setAmount(key, minor);
}

async function save(): Promise<void> {
    if (await editor.save()) emit('saved');
}
</script>

<template>
    <MvModal
        :title="
            t(`salesPlans.editor.title.${childKind}`, {
                name: subjectLabel(parent),
            })
        "
        @close="emit('close')"
    >
        <MvErrorState
            :retry-label="t('common.retry')"
            v-if="editor.loadFailed.value"
            :title="t('salesPlans.editor.loadFailedTitle')"
            :message="t('salesPlans.editor.loadFailedMessage')"
            @retry="editor.load"
        />
        <MvSkeleton v-else-if="editor.loading.value" />
        <div v-else class="sales-plan-editor">
            <MvInput
                v-model="editor.term.value"
                :placeholder="t(`salesPlans.editor.search.${childKind}`)"
            />
            <MvNotice
                v-if="
                    editor.term.value.trim() &&
                    !editor.searching.value &&
                    !editor.matches.value.length
                "
                variant="info"
                >{{ t('salesPlans.editor.noMatches') }}</MvNotice
            >
            <ul v-if="editor.matches.value.length" class="sales-plan-editor__matches">
                <li v-for="option in editor.matches.value" :key="option.subjectId">
                    <button type="button" @click="editor.add(option)">{{ option.name }}</button>
                </li>
            </ul>
            <MvNotice v-if="!editor.rows.value.length" variant="info">{{
                t(`salesPlans.editor.empty.${childKind}`)
            }}</MvNotice>
            <ul v-else class="sales-plan-editor__rows">
                <li v-for="row in editor.rows.value" :key="row.key" class="sales-plan-editor__row">
                    <span class="sales-plan-editor__name">{{ row.name }}</span>
                    <MvInput
                        class="sales-plan-editor__amount"
                        size="sm"
                        inputmode="numeric"
                        :model-value="shown(row.key, row.amount)"
                        :error="invalid[row.key]"
                        @update:model-value="typed[row.key] = $event"
                        @change="commit(row.key)"
                    />
                    <MvEntityActionButton
                        size="sm"
                        @click="editor.remove(row.key)"
                        action="remove"
                        :label="t('salesPlans.editor.remove')"
                    />
                </li>
            </ul>
            <MvNotice v-if="editor.saveFailed.value" variant="warning">{{
                t('salesPlans.editor.saveFailed')
            }}</MvNotice>
            <MvNotice v-if="editor.outsideComposition.value" variant="warning">{{
                t('salesPlans.composition.outside')
            }}</MvNotice>
            <MvNotice v-if="editor.repeatedPartner.value" variant="warning">{{
                t('salesPlans.composition.repeated')
            }}</MvNotice>
            <MvButton
                v-if="editor.hasMore.value"
                variant="ghost"
                :loading="editor.loading.value"
                @click="editor.loadMore"
                >{{ t('salesPlans.lines.loadMore') }}</MvButton
            >
            <div class="sales-plan-editor__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton
                    :loading="editor.saving.value"
                    :disabled="!editor.dirty.value"
                    @click="save"
                    >{{ t('common.save') }}</MvButton
                >
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.sales-plan-editor {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    min-width: 0;
}
.sales-plan-editor__matches,
.sales-plan-editor__rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 280px;
    overflow-y: auto;
}
.sales-plan-editor__matches button {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--app-nav-border);
    border-radius: 8px;
    background: var(--app-surface);
    color: var(--app-text-body2);
    text-align: left;
    cursor: pointer;
}
.sales-plan-editor__row {
    display: flex;
    align-items: center;
    gap: 8px;
}
.sales-plan-editor__name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}
@media (max-width: 480px) {
    .sales-plan-editor__row {
        flex-wrap: wrap;
    }
    .sales-plan-editor__name {
        flex-basis: 100%;
    }
}
.sales-plan-editor__amount {
    flex: none;
    width: 120px;
}
.sales-plan-editor__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
