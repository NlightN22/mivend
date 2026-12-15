<script setup lang="ts">
// The applicability scope editor with preview and check; contract in the props and `defineExpose`.
import { computed, onMounted, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { fetchScopeSlices, type SettingsScopeSlice } from '../../api/commercialSettings';
import type { ScopePreviewResult } from '../../api/scopeBuilder';
import {
    scopeFailure,
    useScopeEvaluation,
    type ScopeFailure,
} from '../../composables/useScopeEvaluation';
import { useScopeModel } from '../../composables/useScopeModel';
import { useAuthStore } from '../../stores/auth';
import type { DraftIssue, ScopeDraft, ScopeTree } from '../../utils/scopeDraft';
import { inputOf, type ScopeSubject } from '../../utils/scopeSlices';
import ScopeCheckPanel from './ScopeCheckPanel.vue';
import ScopeConditions from './ScopeConditions.vue';
import ScopePreviewPanel from './ScopePreviewPanel.vue';
import { seesScopeSubjects } from '../../utils/scopeIdentity';

const props = withDefaults(
    defineProps<{
        subjectType: ScopeSubject;
        // v-model: the tree to save, null while the scope is not complete.
        modelValue?: ScopeTree | null;
        // Optional v-model:draft, for a host that keeps unfinished conditions.
        draft?: ScopeDraft;
        ownerType?: string;
        ownerUuid?: string;
        purpose?: string;
        withCheck?: boolean;
    }>(),
    {
        modelValue: undefined,
        draft: undefined,
        ownerType: undefined,
        ownerUuid: undefined,
        purpose: undefined,
        withCheck: true,
    },
);
const emit = defineEmits<{
    'update:modelValue': [tree: ScopeTree | null];
    'update:draft': [draft: ScopeDraft];
    'update:issue': [issue: DraftIssue | null];
    previewed: [preview: ScopePreviewResult | null];
}>();
const { t, te } = useI18n();
const auth = useAuthStore();

const model = useScopeModel({
    subjectType: () => props.subjectType,
    modelValue: () => props.modelValue,
    draft: () => props.draft,
    owner: () =>
        props.ownerType && props.ownerUuid
            ? { ownerType: props.ownerType, ownerUuid: props.ownerUuid, purpose: props.purpose }
            : null,
    emitTree: tree => emit('update:modelValue', tree),
    emitDraft: next => emit('update:draft', next),
});
const { draft, frozen, loadFailure } = model;
const evaluation = useScopeEvaluation(() => props.subjectType, draft);
const { preview, previewing, check, checking, issue, failure } = evaluation;
watch(issue, value => emit('update:issue', value), { immediate: true });
watch(preview, value => emit('previewed', value));

const named = computed(() =>
    seesScopeSubjects(name => auth.hasPermission(name), props.subjectType),
);
const slices = shallowRef<SettingsScopeSlice[]>([]);
const slicesFailure = shallowRef<ScopeFailure | null>(null);
const offered = computed(() =>
    slices.value.filter(
        s =>
            s.subject === props.subjectType &&
            inputOf(s.key) &&
            (!s.access || auth.hasPermission(s.access)),
    ),
);
onMounted(async () => {
    try {
        slices.value = await fetchScopeSlices();
    } catch (e) {
        slicesFailure.value = scopeFailure(e);
    }
});

const failureText = computed(() => {
    const shown = failure.value ?? loadFailure.value ?? slicesFailure.value;
    if (!shown) return '';
    const id = `scopeBuilder.error.${shown.code}`;
    return te(id) ? t(id) : t('scopeBuilder.error.generic');
});

// The stored conditions use an attribute the caller may not see; the host must not overwrite them.
const locked = computed(() => loadFailure.value?.code === 'SCOPE_SLICE_FORBIDDEN');

defineExpose({ save: model.save, issue, locked });
</script>

<template>
    <div class="scope-builder" data-testid="scope-builder">
        <MvNotice v-if="failureText" variant="error" role="alert">{{ failureText }}</MvNotice>
        <MvNotice v-if="frozen" variant="warning">{{ t('scopeBuilder.frozen') }}</MvNotice>
        <div class="scope-builder__layout">
            <fieldset class="scope-builder__conditions" :disabled="frozen">
                <ScopeConditions
                    :key="subjectType"
                    v-model:draft="draft"
                    :subject="subjectType"
                    :slices="offered"
                />
            </fieldset>
            <div class="scope-builder__side">
                <ScopePreviewPanel
                    :subject="subjectType"
                    :preview="preview"
                    :issue="issue"
                    :loading="previewing"
                    :counts-only="!named"
                    @run="evaluation.runPreview"
                    @more="evaluation.loadMore"
                />
                <ScopeCheckPanel
                    v-if="withCheck && named"
                    :key="subjectType"
                    :subject="subjectType"
                    :result="check"
                    :issue="issue"
                    :loading="checking"
                    @run="evaluation.runCheck"
                    @clear="evaluation.clearCheck"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
.scope-builder {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}

.scope-builder__layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-items: start;
}

.scope-builder__conditions {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
}

.scope-builder__side {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
}

@container (min-width: 900px) {
    .scope-builder__layout {
        grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    }
}
</style>
