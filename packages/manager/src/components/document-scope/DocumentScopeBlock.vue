<script setup lang="ts">
// The optional applicability scope of a commercial document: it narrows who gets the terms.
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvCheckbox, MvNotice } from '@mivend/ui-kit';
import { fetchTermsScopeUuid } from '../../api/documentScope';
import { draftOfTree, fetchSavedScope, type ScopeOwner } from '../../api/scopeSaved';
import { useAuthStore } from '../../stores/auth';
import { everyoneDraft, scopeActive, type DocumentScopeState } from '../../utils/documentScope';
import ScopeBuilder from '../scope-builder/ScopeBuilder.vue';

// A draft of special terms keeps its own scope; a renewal starts from the scope of `sourceId`.
// A document without drafts sends its scope when it is created.
const props = defineProps<{ state: DocumentScopeState; entryId?: string; sourceId?: string }>();
const { t } = useI18n();
const auth = useAuthStore();
const allowed = computed(() => auth.hasPermission('ManageCommercialScope'));
const builder = useTemplateRef<InstanceType<typeof ScopeBuilder>>('builder');
const owner = shallowRef<ScopeOwner | null>(null);
const failed = ref(false);

const ownerOf = async (entryId: string): Promise<ScopeOwner> => ({
    ownerType: 'special-terms',
    ownerUuid: await fetchTermsScopeUuid(entryId),
});
// True once the editor knows the version of the stored scope.
let synced = false;

onMounted(async () => {
    const from = props.entryId ?? props.sourceId;
    if (!from || !allowed.value) return;
    try {
        const found = await ownerOf(from);
        const saved = await fetchSavedScope(found);
        if (props.entryId) {
            owner.value = found;
            synced = !!saved;
        } else if (saved) {
            Object.assign(props.state, { draft: await draftOfTree(saved.tree) });
        }
        if (saved) Object.assign(props.state, { enabled: true, hasSaved: true });
    } catch {
        failed.value = true;
    }
});

// Called by the form after the draft is saved and before it is sent.
async function save(entryId: string): Promise<void> {
    if (!allowed.value || !scopeActive(props.state)) return;
    const target = await ownerOf(entryId);
    if (!props.state.enabled) {
        Object.assign(props.state, { draft: everyoneDraft() });
        await nextTick();
    }
    // A renewal draft already holds the copy the server made.
    const known = synced ? undefined : ((await fetchSavedScope(target))?.version ?? null);
    if (!(await builder.value?.save(target, known))) {
        throw new Error(t('scopeBuilder.document.incomplete'));
    }
    synced = true;
    Object.assign(props.state, { hasSaved: true });
}

const setEnabled = (value: boolean): void => {
    Object.assign(props.state, { enabled: value });
};
const setIssue = (issue: DocumentScopeState['issue']): void => {
    Object.assign(props.state, { issue });
};
const setDraft = (draft: DocumentScopeState['draft']): void => {
    Object.assign(props.state, { draft });
};

defineExpose({ save });
</script>

<template>
    <section v-if="allowed" class="document-scope" data-testid="document-scope">
        <MvCheckbox :model-value="state.enabled" @update:model-value="setEnabled">
            {{ t('scopeBuilder.document.enable') }}
        </MvCheckbox>
        <MvNotice v-if="failed" variant="error">{{ t('scopeBuilder.error.generic') }}</MvNotice>
        <template v-if="state.enabled || state.hasSaved">
            <div v-show="state.enabled" class="document-scope__body">
                <p class="document-scope__hint">{{ t('scopeBuilder.document.hint') }}</p>
                <ScopeBuilder
                    ref="builder"
                    subject-type="counterparty"
                    :draft="state.draft"
                    :owner-type="owner?.ownerType"
                    :owner-uuid="owner?.ownerUuid"
                    @update:draft="setDraft"
                    @update:issue="setIssue"
                />
            </div>
        </template>
    </section>
</template>

<style scoped>
.document-scope,
.document-scope__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.document-scope__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}
</style>
