<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFilterChips, useUrlState, type FilterChip } from '@mivend/ui-kit';
import type { ScopePreviewResult } from '../../api/scopeBuilder';
import ScopeBuilder from '../../components/scope-builder/ScopeBuilder.vue';
import { useFormAutosave } from '../../composables/useFormAutosave';
import { useAuthStore } from '../../stores/auth';
import { emptyDraft, type ScopeDraft } from '../../utils/scopeDraft';
import { SCOPE_SUBJECTS, type ScopeSubject } from '../../utils/scopeSlices';

const { t } = useI18n();
const auth = useAuthStore();
const { filters } = useUrlState({ subject: 'partner' });
const subject = computed<ScopeSubject>(() =>
    SCOPE_SUBJECTS.includes(filters.subject as ScopeSubject)
        ? (filters.subject as ScopeSubject)
        : 'partner',
);

// One unsaved draft per subject, kept in this browser tab.
const drafts = ref(
    Object.fromEntries(SCOPE_SUBJECTS.map(s => [s, emptyDraft()])) as Record<
        ScopeSubject,
        ScopeDraft
    >,
);
useFormAutosave({
    form: drafts,
    userId: () => auth.administrator?.id ?? null,
    slot: 'scope-builder',
    settle: () => undefined,
});
const setDraft = (draft: ScopeDraft): void => {
    drafts.value = { ...drafts.value, [subject.value]: draft };
};

const counted = ref<Partial<Record<ScopeSubject, ScopePreviewResult | null>>>({});
const chips = computed<FilterChip[]>(() =>
    SCOPE_SUBJECTS.map(key => ({
        key,
        label: t(`scopeBuilder.subject.${key}`),
        count: counted.value[key]?.total,
        countCapped: counted.value[key]?.totalCapped,
    })),
);
</script>

<template>
    <div>
        <CommercialTermsTabs />
        <h1 class="scope-title">
            {{ t('scopeBuilder.title') }}
            <GlossaryHint term="scopeBuilder" />
        </h1>
        <p class="scope-hint">{{ t('scopeBuilder.hint') }}</p>
        <div class="scope-toolbar">
            <MvFilterChips :chips="chips" :active="subject" @select="filters.subject = $event" />
            <MvButton
                variant="secondary"
                size="sm"
                native-type="button"
                @click="setDraft(emptyDraft())"
                >{{ t('scopeBuilder.clear') }}</MvButton
            >
        </div>
        <ScopeBuilder
            :key="subject"
            :subject-type="subject"
            :draft="drafts[subject]"
            @update:draft="setDraft"
            @previewed="counted = { ...counted, [subject]: $event }"
        />
    </div>
</template>

<style scoped>
.scope-title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}

.scope-hint {
    margin: 0 0 14px;
    max-width: 720px;
    font-size: 14px;
    color: var(--app-text-body2);
}

.scope-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
}
</style>
