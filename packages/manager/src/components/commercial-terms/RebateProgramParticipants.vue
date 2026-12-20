<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvStatusBadge } from '@mivend/ui-kit';
import type { RebateProgramParticipation, RebateProgramProgress } from '../../api/rebateProgram';
import { formatDate, formatMoney } from '../../i18n/format';
import { codeLabel } from '../../utils/rebateProgramView';
import RebateJoinGoal from './RebateJoinGoal.vue';
import {
    emptyJoinGoal,
    joinGoalInput,
    type JoinGoalForm,
    type JoinGoalInput,
} from '../../utils/rebateJoinGoal';
import RebateParticipationParties from './RebateParticipationParties.vue';
import RebateProgramParticipantAcceptance from './RebateProgramParticipantAcceptance.vue';
import RebatePartnerPicker, { type PickedPartner } from './RebatePartnerPicker.vue';

const props = defineProps<{
    // Set for a caller who does not see partners: the number is all there is to show.
    count: number | null;
    participants: RebateProgramParticipation[];
    progress: Record<string, RebateProgramProgress | null>;
    outside: string[];
    currency: string;
    goalKind: string;
    periodFrom: string;
    periodTo: string;
    canJoin: boolean;
    canManage: boolean;
    requiresAcceptance: boolean;
    termsVersion: number;
    canRecordAcceptance: boolean;
}>();
const emit = defineEmits<{
    join: [partnerUuid: string, goal: JoinGoalInput];
    exit: [partnerUuid: string];
    progress: [partnerUuid: string];
    accept: [partnerUuid: string, note: string];
}>();
const { t, te } = useI18n();
const picked = ref<PickedPartner | null>(null);
const exiting = ref<string | null>(null);
const goal = ref<JoinGoalForm>(emptyJoinGoal());
watch(picked, () => (goal.value = emptyJoinGoal()));

// An exited row beside a later application of the same partner keeps no progress of its own.
const reapplied = computed(
    () => new Set(props.participants.filter(p => p.status !== 'exited').map(p => p.partnerUuid)),
);
const superseded = (p: RebateProgramParticipation): boolean =>
    p.status === 'exited' && reapplied.value.has(p.partnerUuid);

function join(): void {
    if (!picked.value) return;
    emit('join', picked.value.uuid, joinGoalInput(props.goalKind, goal.value));
    picked.value = null;
}

function confirmExit(partnerUuid: string): void {
    emit('exit', partnerUuid);
    exiting.value = null;
}
</script>

<template>
    <section class="program-participants" data-testid="program-participants">
        <h2>{{ t('commercialTerms.programs.participants.title') }}</h2>
        <p v-if="count !== null" data-testid="program-participant-count">
            {{ t('commercialTerms.programs.participants.countOnly', { n: count }) }}
        </p>
        <div v-if="count === null && canManage" class="program-participants__join">
            <RebatePartnerPicker v-model="picked" />
            <RebateJoinGoal
                v-if="picked"
                v-model:amount="goal.amount"
                v-model:commitment-uuid="goal.commitmentUuid"
                :goal-kind="goalKind"
                :partner-id="picked.id"
                :currency="currency"
                :period-from="periodFrom"
                :period-to="periodTo"
            />
            <MvButton
                native-type="button"
                :disabled="!picked || !canJoin"
                data-testid="program-join"
                @click="join"
                >{{ t('commercialTerms.programs.participants.join') }}</MvButton
            >
            <p v-if="!canJoin" class="program-participants__hint">
                {{ t('commercialTerms.programs.participants.notRunning') }}
            </p>
        </div>
        <p v-if="count === null && participants.length === 0">
            {{ t('commercialTerms.programs.participants.empty') }}
        </p>
        <ul v-else-if="count === null" class="program-participants__list">
            <li v-for="p in participants" :key="p.uuid" class="program-participants__row">
                <div class="program-participants__main">
                    <RouterLink v-if="p.partnerId" :to="`/partners/${p.partnerId}`">{{
                        p.partnerName ?? p.partnerId
                    }}</RouterLink>
                    <span v-else>{{ p.partnerName ?? '—' }}</span>
                    <MvStatusBadge
                        :variant="
                            p.status === 'joined'
                                ? 'success'
                                : p.status === 'approval'
                                  ? 'warning'
                                  : 'neutral'
                        "
                        >{{
                            codeLabel(
                                t,
                                te,
                                'commercialTerms.programs.participants.status',
                                p.status,
                            )
                        }}</MvStatusBadge
                    >
                    <span class="program-participants__meta">
                        {{
                            t('commercialTerms.programs.participants.joinedOn', {
                                date: formatDate(p.joinedAt),
                            })
                        }}
                        <template v-if="p.exitedOn">
                            ·
                            {{
                                t('commercialTerms.programs.participants.exitedOn', {
                                    date: formatDate(p.exitedOn),
                                })
                            }}
                        </template>
                    </span>
                </div>
                <div class="program-participants__actions">
                    <MvButton
                        v-if="!superseded(p)"
                        variant="secondary"
                        native-type="button"
                        @click="emit('progress', p.partnerUuid)"
                        >{{ t('commercialTerms.programs.participants.showProgress') }}</MvButton
                    >
                    <template
                        v-if="canManage && (p.status === 'joined' || p.status === 'approval')"
                    >
                        <MvButton
                            v-if="exiting !== p.partnerUuid"
                            variant="secondary"
                            native-type="button"
                            @click="exiting = p.partnerUuid"
                            >{{
                                p.status === 'approval'
                                    ? t('commercialTerms.programs.participants.withdraw')
                                    : t('commercialTerms.programs.participants.exit')
                            }}</MvButton
                        >
                        <template v-else>
                            <span>{{
                                p.status === 'approval'
                                    ? t('commercialTerms.programs.confirm.withdraw')
                                    : t('commercialTerms.programs.confirm.exit')
                            }}</span>
                            <MvButton native-type="button" @click="confirmExit(p.partnerUuid)">{{
                                t('commercialTerms.programs.actions.confirm')
                            }}</MvButton>
                            <MvButton
                                variant="secondary"
                                native-type="button"
                                @click="exiting = null"
                                >{{ t('commercialTerms.programs.actions.cancel') }}</MvButton
                            >
                        </template>
                    </template>
                </div>
                <RebateProgramParticipantAcceptance
                    v-if="requiresAcceptance && p.status === 'joined'"
                    :participation="p"
                    :terms-version="termsVersion"
                    :can-record="canRecordAcceptance"
                    @accept="note => emit('accept', p.partnerUuid, note)"
                />
                <RebateParticipationParties :participation="p" :can-manage="canManage" />
                <p
                    v-if="!superseded(p) && p.partnerUuid in progress"
                    class="program-participants__progress"
                    data-testid="program-progress"
                >
                    <template v-if="progress[p.partnerUuid]">
                        {{
                            t('commercialTerms.programs.progress.rate', {
                                rate: progress[p.partnerUuid]!.ratePercent,
                            })
                        }}
                        ·
                        {{
                            t('commercialTerms.programs.progress.base', {
                                amount: formatMoney(progress[p.partnerUuid]!.factBase, currency),
                            })
                        }}
                        <template v-if="progress[p.partnerUuid]!.goalPercent !== null">
                            ·
                            {{
                                t('commercialTerms.programs.progress.goal', {
                                    percent: progress[p.partnerUuid]!.goalPercent,
                                })
                            }}
                        </template>
                        ·
                        {{
                            t('commercialTerms.programs.progress.dataDate', {
                                date: formatDate(progress[p.partnerUuid]!.dataDate),
                            })
                        }}
                    </template>
                    <template v-else-if="outside.includes(p.partnerUuid)">{{
                        t('commercialTerms.programs.progress.outside')
                    }}</template>
                    <template v-else>{{ t('commercialTerms.programs.progress.unknown') }}</template>
                </p>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.program-participants__join {
    display: grid;
    gap: 8px;
    max-width: 520px;
    margin-bottom: 16px;
}

.program-participants__hint,
.program-participants__meta {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.program-participants__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.program-participants__row {
    display: grid;
    gap: 6px;
    padding: 10px 0;
}

.program-participants__main,
.program-participants__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
}

.program-participants__progress {
    margin: 0;
    font-size: 13px;
}
</style>
