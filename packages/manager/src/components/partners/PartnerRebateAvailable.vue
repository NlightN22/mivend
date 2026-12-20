<script setup lang="ts">
import { reactive, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvTextarea } from '@mivend/ui-kit';
import { formatDate, formatMoney } from '../../i18n/format';
import type { PartnerRebateAvailableProgram } from '../../api/partnerRebateCard';
import { useRebateProgramOffer } from '../../composables/useRebateProgramOffer';
import { rebateProgramLink } from '../../utils/relatedDocuments';
import { emptyJoinGoal, joinGoalInput, type JoinGoalForm } from '../../utils/rebateJoinGoal';
import RebateJoinGoal from '../commercial-terms/RebateJoinGoal.vue';

const props = defineProps<{
    programs: PartnerRebateAvailableProgram[];
    partnerUuid: string;
    partnerId: string;
    canManage: boolean;
}>();
const emit = defineEmits<{ joined: [] }>();
const { t } = useI18n();
const { verdicts, busy, failure, check, join } = useRebateProgramOffer(
    toRef(props, 'partnerUuid'),
    () => emit('joined'),
);
const comments = reactive<Record<string, string>>({});
const goals = reactive<Record<string, JoinGoalForm>>({});
const goalOf = (uuid: string): JoinGoalForm => goals[uuid] ?? emptyJoinGoal();
const setGoal = (uuid: string, patch: Partial<JoinGoalForm>): void => {
    goals[uuid] = { ...goalOf(uuid), ...patch };
};
const submit = (p: PartnerRebateAvailableProgram): Promise<void> =>
    join(p.programUuid, {
        ...joinGoalInput(p.goalKind, goalOf(p.programUuid)),
        comment: p.rejoin ? comments[p.programUuid] : undefined,
    });
const topRate = (p: PartnerRebateAvailableProgram): number =>
    Math.max(0, ...p.scale.map(s => s.ratePercent));
</script>

<template>
    <p v-if="programs.length === 0" class="rebate-available__meta">
        {{ t('partners.rebate.noAvailable') }}
    </p>
    <article
        v-for="p in programs"
        :key="p.programUuid"
        class="rebate-available__item"
        data-testid="partner-rebate-available"
    >
        <RouterLink class="rebate-available__number" :to="rebateProgramLink(p.programUuid)">{{
            t('partners.rebate.program', { number: p.number })
        }}</RouterLink>
        <p class="rebate-available__meta">
            {{
                t('partners.rebate.programPeriod', {
                    from: formatDate(p.periodFrom),
                    to: formatDate(p.periodTo),
                })
            }}
            · {{ t('partners.rebate.scale.rate') }} {{ topRate(p) }}%
            <template v-if="p.goalAmount != null">
                · {{ t('partners.rebate.form.goal') }}:
                {{ formatMoney(p.goalAmount, p.currency) }}
            </template>
        </p>
        <template v-if="p.rejoin">
            <p class="rebate-available__meta">{{ t('partners.rebate.rejoinHint') }}</p>
            <MvTextarea
                v-if="canManage"
                v-model="comments[p.programUuid]"
                :placeholder="t('partners.rebate.rejoinComment')"
                :aria-label="t('partners.rebate.rejoinComment')"
                :maxlength="2000"
                data-testid="partner-rebate-comment"
            />
        </template>
        <RebateJoinGoal
            v-if="canManage"
            :goal-kind="p.goalKind"
            :partner-id="partnerId"
            :currency="p.currency"
            :period-from="p.periodFrom"
            :period-to="p.periodTo"
            :amount="goalOf(p.programUuid).amount"
            :commitment-uuid="goalOf(p.programUuid).commitmentUuid"
            @update:amount="setGoal(p.programUuid, { amount: $event })"
            @update:commitment-uuid="setGoal(p.programUuid, { commitmentUuid: $event })"
        />
        <div class="rebate-available__actions">
            <MvButton
                variant="secondary"
                native-type="button"
                :disabled="busy !== null"
                data-testid="partner-rebate-check"
                @click="check(p.programUuid)"
                >{{ t('partners.rebate.check') }}</MvButton
            >
            <MvButton
                v-if="canManage"
                native-type="button"
                :disabled="busy !== null"
                :loading="busy === p.programUuid"
                data-testid="partner-rebate-join"
                @click="submit(p)"
                >{{ t(p.rejoin ? 'partners.rebate.rejoin' : 'partners.rebate.join') }}</MvButton
            >
        </div>
        <MvNotice
            v-if="verdicts[p.programUuid]"
            :variant="verdicts[p.programUuid] === 'matched' ? 'info' : 'warning'"
            data-testid="partner-rebate-verdict"
            >{{ t(`partners.rebate.verdict.${verdicts[p.programUuid]}`) }}</MvNotice
        >
    </article>
    <MvNotice v-if="failure" variant="warning" data-testid="partner-rebate-join-error">{{
        failure
    }}</MvNotice>
</template>

<style scoped>
.rebate-available__item {
    padding: 8px 0;
    border-bottom: 1px solid var(--el-border-color);
}

.rebate-available__number {
    font-weight: 600;
}

.rebate-available__meta {
    margin: 4px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-available__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
}
</style>
