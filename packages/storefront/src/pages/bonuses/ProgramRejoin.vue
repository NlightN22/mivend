<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice, MvTextarea } from '@mivend/ui-kit';
import { useActingMode } from '../../composables/useActingMode';
import { formatDate } from '../../i18n/format';
import { formatDay } from './bonusView';
import type { BonusProgram } from './useProgramProgress';

const props = defineProps<{ program: BonusProgram; busy: boolean; error: string | null }>();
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
    <div class="rejoin">
        <p
            v-if="program.participation === 'exited' && program.exitedOn"
            data-testid="program-exited"
        >
            {{ t('bonuses.participation.exitedOn', { date: formatDay(program.exitedOn) }) }}
        </p>
        <MvNotice
            v-else-if="program.participation === 'approval'"
            variant="info"
            data-testid="program-in-review"
            >{{ t('bonuses.participation.inReview') }}</MvNotice
        >
        <p v-else-if="program.participation === 'declined'" data-testid="program-declined">
            {{ t('bonuses.participation.declined') }}
        </p>
        <p v-if="program.rejoinFrom" class="bon-muted">
            {{ t('bonuses.participation.rejoinFrom', { date: formatDay(program.rejoinFrom) }) }}
        </p>
        <p v-if="program.reapplyAfter" class="bon-muted">
            {{
                t('bonuses.participation.reapplyAfter', {
                    date: formatDate(program.reapplyAfter, {
                        day: 'numeric',
                        month: 'long',
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                })
            }}
        </p>
        <MvButton
            v-if="program.canRejoin && !acting.isActing.value"
            :loading="props.busy"
            data-testid="program-apply"
            @click="open = true"
            >{{ t('bonuses.participation.apply') }}</MvButton
        >
        <MvNotice v-if="error" variant="error" data-testid="program-apply-error">{{
            errorText(error)
        }}</MvNotice>
        <MvModal v-if="open" :title="t('bonuses.participation.apply')" @close="open = false">
            <p>{{ t('bonuses.participation.confirmText', { number: program.number }) }}</p>
            <MvTextarea
                v-model="comment"
                :placeholder="t('bonuses.participation.comment')"
                :aria-label="t('bonuses.participation.comment')"
                :maxlength="2000"
            />
            <div class="rejoin__buttons">
                <MvButton variant="secondary" @click="open = false">{{
                    t('bonuses.acceptance.cancel')
                }}</MvButton>
                <MvButton data-testid="program-apply-confirm" @click="confirm">{{
                    t('bonuses.participation.send')
                }}</MvButton>
            </div>
        </MvModal>
    </div>
</template>

<style scoped>
.rejoin {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
    gap: 8px;
    margin: 10px 0;
}
.rejoin p {
    margin: 0;
}
.rejoin__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 12px;
}
</style>
