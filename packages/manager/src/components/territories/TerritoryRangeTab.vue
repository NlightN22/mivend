<script setup lang="ts">
import { onMounted, toRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvDateField,
    MvErrorState,
    MvFormField,
    MvNotice,
    MvSkeleton,
} from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { draftFromRule } from '../../api/territoryProductRules';
import { useRangeLabels } from '../../composables/useRangeLabels';
import { useTerritoryRangeEditor } from '../../composables/useTerritoryRangeEditor';
import TerritoryRangePreview from './TerritoryRangePreview.vue';
import TerritoryRuleEditor from './TerritoryRuleEditor.vue';
import TerritoryRuleSummary from './TerritoryRuleSummary.vue';

const props = defineProps<{ territoryId: string; canEdit: boolean }>();
const { t } = useI18n();
const editor = useTerritoryRangeEditor(toRef(props, 'territoryId'));
const labels = useRangeLabels();

watch(editor.saved, rules => void labels.resolve(rules.map(draftFromRule)));
onMounted(async () => {
    await editor.load();
    await labels.resolve(editor.saved.value.map(draftFromRule));
});

async function startEdit(): Promise<void> {
    editor.startEdit();
    await labels.resolve(editor.drafts.value);
}
</script>

<template>
    <MvErrorState
        v-if="editor.loadFailed.value"
        :title="t('territoryProduct.range.loadFailedTitle')"
        :message="t('territoryProduct.range.loadFailedMessage')"
        @retry="editor.load"
    />
    <MvSkeleton v-else-if="editor.loading.value && !editor.saved.value.length" />
    <div v-else-if="!editor.editing.value" class="range-tab">
        <p class="range-tab__hint">{{ t('territoryProduct.range.hint') }}</p>
        <MvButton v-if="canEdit" class="range-tab__edit" @click="startEdit">{{
            t('territoryProduct.range.edit')
        }}</MvButton>
        <ul v-if="editor.saved.value.length" class="range-tab__rules">
            <TerritoryRuleSummary
                v-for="rule in editor.saved.value"
                :key="rule.id"
                :rule="rule"
                :labels="labels"
            />
        </ul>
        <p v-else class="range-tab__empty">{{ t('territoryProduct.range.noRules') }}</p>
    </div>
    <form v-else class="range-tab" novalidate @submit.prevent="editor.save">
        <p class="range-tab__hint">{{ t('territoryProduct.range.editHint') }}</p>
        <TerritoryRuleEditor
            v-for="(draft, index) in editor.drafts.value"
            :key="draft.key"
            :draft="draft"
            :labels="labels"
            :valid-from="editor.validFrom.value"
            :index="index"
            @update:draft="
                editor.drafts.value = editor.drafts.value.map(d =>
                    d.key === draft.key ? $event : d,
                )
            "
            @remove="editor.removeRule(draft.key)"
        />
        <div class="range-tab__add">
            <MvButton variant="secondary" native-type="button" @click="editor.addRule(false)">{{
                t('territoryProduct.range.addInclude')
            }}</MvButton>
            <MvButton variant="secondary" native-type="button" @click="editor.addRule(true)">{{
                t('territoryProduct.range.addExclude')
            }}</MvButton>
        </div>
        <MvFormField
            :label="t('territoryProduct.range.validFrom')"
            :error="editor.dateInvalid.value ? t('territories.dateInvalid') : undefined"
        >
            <MvDateField v-model="editor.validFrom.value" />
        </MvFormField>
        <TerritoryRangePreview
            :preview="editor.preview.value"
            :pending="editor.previewPending.value"
            :failed="editor.previewFailed.value"
            :gate="editor.gate.value"
        />
        <MvNotice v-if="editor.clearsRange.value" variant="warning">
            <MvCheckbox
                v-model="editor.emptyConfirmed.value"
                :label="
                    t('territoryProduct.range.confirmClear', {
                        day: editor.validFrom.value
                            ? formatDate(editor.validFrom.value)
                            : t('territoryProduct.range.today'),
                    })
                "
            />
        </MvNotice>
        <MvNotice v-if="editor.saveError.value" variant="warning">
            {{ t('territoryProduct.range.saveFailed') }}
            <span class="range-tab__detail">{{ editor.saveError.value }}</span>
        </MvNotice>
        <div class="range-tab__actions">
            <MvButton variant="secondary" native-type="button" @click="editor.cancel">{{
                t('common.cancel')
            }}</MvButton>
            <MvButton
                native-type="submit"
                :loading="editor.saving.value"
                :disabled="!editor.gate.value.allowed"
                >{{ t('territoryProduct.range.save') }}</MvButton
            >
        </div>
        <p
            v-if="!editor.gate.value.allowed && editor.gate.value.reason !== 'pending'"
            class="range-tab__why"
        >
            {{ t(`territoryProduct.range.blocked.${editor.gate.value.reason}`) }}
        </p>
    </form>
</template>

<style scoped>
.range-tab {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 720px;
}

.range-tab__hint,
.range-tab__empty,
.range-tab__why {
    margin: 0;
    color: var(--app-text-body2);
    font-size: 14px;
}

.range-tab__edit {
    align-self: flex-start;
}

.range-tab__rules {
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.range-tab__add,
.range-tab__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.range-tab__actions {
    justify-content: flex-end;
}

.range-tab__detail {
    display: block;
    font-size: 12px;
}
</style>
