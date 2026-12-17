<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice } from '@mivend/ui-kit';
import { formatMinor } from '../account/balanceFormat';
import { formatDay, formatPeriod } from './bonusView';
import type { BonusProgram } from './useProgramProgress';

const props = defineProps<{
    program: BonusProgram;
    acceptedAt: string | null;
    busy: boolean;
    error: string | null;
}>();
const emit = defineEmits<{ accept: [] }>();
const { t, te } = useI18n();
const confirmOpen = ref(false);

function confirm(): void {
    emit('accept');
    confirmOpen.value = false;
}

const errorText = (code: string): string =>
    te(`bonuses.acceptance.errors.${code}`)
        ? t(`bonuses.acceptance.errors.${code}`)
        : t('bonuses.acceptance.errors.FAILED');
</script>

<template>
    <div class="acc" data-testid="program-acceptance">
        <template v-if="props.program.needsAcceptance">
            <MvNotice variant="warning" data-testid="program-needs-acceptance">
                <strong>{{ t('bonuses.acceptance.needs') }}</strong>
                <span class="acc__text">{{ t('bonuses.acceptance.accrualStarts') }}</span>
            </MvNotice>
            <MvButton :loading="busy" data-testid="program-accept" @click="confirmOpen = true">{{
                t('bonuses.acceptance.accept')
            }}</MvButton>
        </template>
        <p v-else class="acc__done" data-testid="program-accepted">
            {{
                acceptedAt
                    ? t('bonuses.acceptance.acceptedOn', {
                          date: formatDay(acceptedAt),
                          version: props.program.acceptedTermsVersion,
                      })
                    : t('bonuses.acceptance.accepted', {
                          version: props.program.acceptedTermsVersion,
                      })
            }}
        </p>
        <MvNotice v-if="error" variant="error" data-testid="program-accept-error">{{
            errorText(error)
        }}</MvNotice>
        <MvModal
            v-if="confirmOpen"
            :title="t('bonuses.acceptance.confirmTitle')"
            @close="confirmOpen = false"
        >
            <p>
                {{
                    t('bonuses.acceptance.confirmText', {
                        number: props.program.number,
                        version: props.program.termsVersion,
                    })
                }}
            </p>
            <ul class="acc__terms" data-testid="program-accept-terms">
                <li>
                    {{
                        t('bonuses.acceptance.termsPeriod', {
                            period: formatPeriod(props.program.periodFrom, props.program.periodTo),
                        })
                    }}
                </li>
                <li v-if="props.program.goalAmount != null">
                    {{
                        t('bonuses.acceptance.termsGoal', {
                            amount: formatMinor(props.program.goalAmount, props.program.currency),
                        })
                    }}
                </li>
                <li v-if="props.program.limitAmount != null">
                    {{
                        t('bonuses.acceptance.termsLimit', {
                            amount: formatMinor(props.program.limitAmount, props.program.currency),
                        })
                    }}
                </li>
            </ul>
            <div class="acc__buttons">
                <MvButton variant="secondary" @click="confirmOpen = false">{{
                    t('bonuses.acceptance.cancel')
                }}</MvButton>
                <MvButton data-testid="program-accept-confirm" @click="confirm">{{
                    t('bonuses.acceptance.confirm')
                }}</MvButton>
            </div>
        </MvModal>
    </div>
</template>

<style scoped>
.acc {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    margin: 10px 0;
}
.acc__text {
    display: block;
    margin-top: 4px;
}
.acc__done {
    margin: 0;
    font-weight: 700;
    color: var(--app-nav-text-strong);
}
.acc__terms {
    margin: 0 0 12px;
    padding-left: 20px;
}
.acc__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
}
</style>
