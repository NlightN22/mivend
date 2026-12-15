<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { scopeFailure } from '../../composables/useScopeEvaluation';
import { useAuthStore } from '../../stores/auth';
import type { DraftIssue } from '../../utils/scopeDraft';
import type { ScopeSubject } from '../../utils/scopeSlices';
import ScopeBuilder from '../scope-builder/ScopeBuilder.vue';

const props = defineProps<{
    title: string;
    subjectType: ScopeSubject;
    ownerType: string;
    // Set only for a stored document, whose saved conditions are loaded.
    ownerUuid?: string;
    purpose?: string;
}>();
const { t, te } = useI18n();
const auth = useAuthStore();
const allowed = computed(() => auth.hasPermission('ManageCommercialScope'));
const builder = ref<InstanceType<typeof ScopeBuilder> | null>(null);
const failure = ref('');

const issue = (): DraftIssue | null => builder.value?.issue ?? null;
const chosen = computed(() => !!builder.value && builder.value.issue === null);

// Nothing chosen means no conditions; half-typed ones stop the save.
function check(): boolean {
    if (builder.value?.locked) return true;
    const found = builder.value ? issue() : null;
    const unfinished = found === 'empty' || found === 'incomplete';
    failure.value = unfinished ? t('rebateTerms.scope.incomplete') : '';
    return !unfinished;
}

async function save(ownerUuid: string): Promise<boolean> {
    if (!builder.value || builder.value.locked || issue() !== null) return true;
    const owner = { ownerType: props.ownerType, ownerUuid, purpose: props.purpose };
    try {
        await builder.value.save(owner);
        return true;
    } catch (e) {
        const key = `scopeBuilder.error.${scopeFailure(e).code}`;
        failure.value = `${t('rebateTerms.scope.saveFailed')} ${te(key) ? t(key) : ''}`;
        return false;
    }
}

defineExpose({ check, save, chosen });
</script>

<template>
    <section class="rebate-scope" :data-testid="`rebate-scope-${subjectType}`">
        <h3 class="rebate-scope__title">{{ title }}</h3>
        <MvNotice v-if="failure" variant="error" role="alert">{{ failure }}</MvNotice>
        <MvNotice v-if="!allowed" variant="info">{{ t('rebateTerms.scope.noAccess') }}</MvNotice>
        <ScopeBuilder
            v-else
            ref="builder"
            :subject-type="subjectType"
            :owner-type="ownerUuid ? ownerType : undefined"
            :owner-uuid="ownerUuid"
            :purpose="purpose"
        />
    </section>
</template>

<style scoped>
.rebate-scope {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
}

.rebate-scope__title {
    margin: 0;
    font-size: 15px;
}
</style>
