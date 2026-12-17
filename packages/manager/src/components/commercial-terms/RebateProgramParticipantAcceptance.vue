<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvStatusBadge } from '@mivend/ui-kit';
import type { RebateProgramParticipation } from '../../api/rebateProgram';

defineProps<{
    participation: RebateProgramParticipation;
    termsVersion: number;
    canRecord: boolean;
}>();
const emit = defineEmits<{ accept: [note: string] }>();
const { t } = useI18n();
const open = ref(false);
const note = ref('');

function confirm(): void {
    emit('accept', note.value);
    open.value = false;
    note.value = '';
}
</script>

<template>
    <div class="participant-acceptance" data-testid="participant-acceptance">
        <MvStatusBadge :variant="participation.needsAcceptance ? 'warning' : 'success'">{{
            participation.needsAcceptance
                ? t('commercialTerms.programs.acceptance.waiting')
                : t('commercialTerms.programs.acceptance.accepted')
        }}</MvStatusBadge>
        <span class="participant-acceptance__meta">
            {{
                participation.acceptedTermsVersion === null
                    ? t('commercialTerms.programs.acceptance.neverAccepted')
                    : t('commercialTerms.programs.acceptance.acceptedVersion', {
                          version: participation.acceptedTermsVersion,
                      })
            }}
        </span>
        <template v-if="participation.needsAcceptance && canRecord">
            <MvButton
                v-if="!open"
                variant="secondary"
                native-type="button"
                data-testid="acceptance-record-open"
                @click="open = true"
                >{{ t('commercialTerms.programs.acceptance.record') }}</MvButton
            >
            <div v-else class="participant-acceptance__form" data-testid="acceptance-record-form">
                <p>
                    {{
                        t('commercialTerms.programs.acceptance.recordConfirm', {
                            version: termsVersion,
                        })
                    }}
                </p>
                <MvFormField :label="t('commercialTerms.programs.acceptance.note')">
                    <MvInput v-model="note" :maxlength="500" />
                </MvFormField>
                <div class="participant-acceptance__buttons">
                    <MvButton
                        native-type="button"
                        data-testid="acceptance-record-confirm"
                        @click="confirm"
                        >{{ t('commercialTerms.programs.actions.confirm') }}</MvButton
                    >
                    <MvButton variant="secondary" native-type="button" @click="open = false">{{
                        t('commercialTerms.programs.actions.cancel')
                    }}</MvButton>
                </div>
            </div>
        </template>
    </div>
</template>

<style scoped>
.participant-acceptance {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
}

.participant-acceptance__meta {
    font-size: 13px;
    color: var(--app-text-grey);
}

.participant-acceptance__form {
    display: grid;
    gap: 8px;
    width: min(520px, 100%);
}

.participant-acceptance__form p {
    margin: 0;
}

.participant-acceptance__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
</style>
