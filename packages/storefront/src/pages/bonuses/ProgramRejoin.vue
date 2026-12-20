<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { formatDay } from './bonusView';
import ProgramApplyButton from './ProgramApplyButton.vue';
import type { BonusProgram } from './useProgramProgress';

defineProps<{ program: BonusProgram; busy: boolean; error: string | null }>();
const emit = defineEmits<{ apply: [comment: string] }>();
const { t } = useI18n();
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
        <ProgramApplyButton
            :label="t('bonuses.participation.apply')"
            :confirm-text="t('bonuses.participation.confirmText', { number: program.number })"
            :show="program.canRejoin"
            :busy="busy"
            :error="error"
            @apply="comment => emit('apply', comment)"
        />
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
</style>
