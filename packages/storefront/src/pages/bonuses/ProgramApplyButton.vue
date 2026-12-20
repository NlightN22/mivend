<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice, MvTextarea } from '@mivend/ui-kit';
import { useActingMode } from '../../composables/useActingMode';

defineProps<{
    label: string;
    confirmText: string;
    show: boolean;
    busy: boolean;
    error: string | null;
}>();
const emit = defineEmits<{ apply: [comment: string] }>();
const { t, te } = useI18n();
const acting = useActingMode();
const open = ref(false);
const comment = ref('');

function confirm(): void {
    emit('apply', comment.value);
    open.value = false;
}

const errorText = (code: string): string =>
    te(`bonuses.participation.errors.${code}`)
        ? t(`bonuses.participation.errors.${code}`)
        : t('bonuses.participation.errors.UNAVAILABLE');
</script>

<template>
    <MvButton
        v-if="show && !acting.isActing.value"
        :loading="busy"
        data-testid="program-apply"
        @click="open = true"
        >{{ label }}</MvButton
    >
    <MvNotice v-if="error" variant="error" data-testid="program-apply-error">{{
        errorText(error)
    }}</MvNotice>
    <MvModal v-if="open" :title="label" @close="open = false">
        <p>{{ confirmText }}</p>
        <MvTextarea
            v-model="comment"
            :placeholder="t('bonuses.participation.comment')"
            :aria-label="t('bonuses.participation.comment')"
            :maxlength="2000"
        />
        <div class="apply__buttons">
            <MvButton variant="secondary" @click="open = false">{{
                t('bonuses.acceptance.cancel')
            }}</MvButton>
            <MvButton data-testid="program-apply-confirm" @click="confirm">{{
                t('bonuses.participation.send')
            }}</MvButton>
        </div>
    </MvModal>
</template>

<style scoped>
.apply__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 12px;
}
</style>
