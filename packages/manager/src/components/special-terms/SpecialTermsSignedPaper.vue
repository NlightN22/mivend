<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvNotice,
    MvPanel,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { useSpecialTermsSignedPaper } from '../../composables/useSpecialTermsSignedPaper';

const props = defineProps<{ entryId: string; canUpload: boolean; filed?: boolean }>();
const { t } = useI18n();
const state = useSpecialTermsSignedPaper(toRef(props, 'entryId'));
const input = ref<HTMLInputElement | null>(null);
const KIND = 'signed-commitment';
const complete = computed(() => !!state.paper.value && state.paper.value.missing.length === 0);

function picked(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (file) void state.upload(KIND, file);
}
</script>

<template>
    <MvPanel :title="t('specialTermsSignedPaper.title')" data-testid="special-terms-signed-paper">
        <p class="paper__hint">{{ t('specialTermsSignedPaper.hint') }}</p>
        <MvSkeleton v-if="state.loading.value && !state.paper.value" />
        <MvErrorState
            v-else-if="state.failed.value"
            :retry-label="t('common.retry')"
            :title="t('specialTermsSignedPaper.loadFailed')"
            :message="t('specialTermsSignedPaper.loadFailedHint')"
            @retry="state.reload"
        />
        <p v-else-if="!state.paper.value" class="paper__hint">
            {{ t('specialTermsSignedPaper.noCommitment') }}
        </p>
        <template v-else>
            <MvStatusBadge :variant="complete ? 'success' : 'warning'">{{
                complete
                    ? t('specialTermsSignedPaper.attached')
                    : t('specialTermsSignedPaper.missing')
            }}</MvStatusBadge>
            <p class="paper__hint">
                {{
                    t('specialTermsSignedPaper.onContract', {
                        number: state.paper.value.contractNumber,
                    })
                }}
            </p>
            <ul class="paper__list">
                <li v-for="file in state.paper.value.attached" :key="file.uuid">
                    <a :href="file.downloadUrl">{{ file.fileName }}</a>
                </li>
            </ul>
            <template v-if="canUpload">
                <input
                    ref="input"
                    type="file"
                    class="paper__input"
                    :aria-label="t('specialTermsSignedPaper.attach')"
                    @change="picked"
                />
                <MvButton
                    size="sm"
                    native-type="button"
                    :variant="complete ? 'secondary' : 'primary'"
                    :loading="state.uploading.value"
                    @click="input?.click()"
                    >{{
                        complete
                            ? t('specialTermsSignedPaper.replace')
                            : t('specialTermsSignedPaper.attach')
                    }}</MvButton
                >
            </template>
            <p v-else-if="!complete && !filed" class="paper__hint">
                {{ t('specialTermsSignedPaper.needsRight') }}
            </p>
            <MvNotice v-if="state.uploadError.value" variant="error">{{
                state.uploadError.value
            }}</MvNotice>
        </template>
    </MvPanel>
</template>

<style scoped>
.paper__hint {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.paper__list {
    margin: 8px 0;
    padding: 0;
    list-style: none;
    overflow-wrap: anywhere;
}

.paper__input {
    display: none;
}
</style>
