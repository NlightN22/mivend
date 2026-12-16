<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvInput, MvNotice, MvTextarea } from '@mivend/ui-kit';
import type { RebateSettlementCard } from '../../api/rebate';
import type { RebateReviewAction } from '../../api/rebateReview';
import { useRebateReview } from '../../composables/useRebateReview';
import { formatDate, formatMoney } from '../../i18n/format';

const props = defineProps<{ card: RebateSettlementCard; canReview: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { pending, text, amount, rereadBase, busy, failure, open, submit } = useRebateReview(() =>
    emit('changed'),
);

const actions = computed<RebateReviewAction[]>(() => {
    if (!props.canReview) return [];
    if (props.card.status === 'confirmed') {
        return props.card.erpTransferStatus === 'rejected' ? ['resend'] : [];
    }
    if (props.card.status !== 'created' && props.card.status !== 'returned') return [];
    if (props.card.kind === 'recovery') return [];
    return props.card.canRecalculate ? ['submit', 'adjust', 'recalculate'] : ['submit', 'adjust'];
});

const GATED: RebateReviewAction[] = ['submit', 'resend'];
const blocks = (action: RebateReviewAction): boolean =>
    Boolean(props.card.sendBlockedReason) && GATED.includes(action);
</script>

<template>
    <section class="rebate-review" data-testid="rebate-review">
        <h2 class="rebate-review__title">{{ t('rebatePages.review.title') }}</h2>
        <MvNotice v-if="card.reviewNote" variant="warning">{{
            t('rebatePages.review.returnedWith', { comment: card.reviewNote })
        }}</MvNotice>
        <MvNotice
            v-if="card.sendBlockedReason"
            variant="warning"
            data-testid="rebate-send-blocked"
            >{{ t(`rebatePages.review.blocked.${card.sendBlockedReason}`) }}</MvNotice
        >
        <MvNotice
            v-if="card.kind === 'recovery'"
            variant="info"
            data-testid="rebate-recovery-auto"
            >{{ t('rebatePages.review.recoveryAuto') }}</MvNotice
        >
        <MvNotice v-if="card.status === 'approval'" variant="info">{{
            t('rebatePages.review.onApproval')
        }}</MvNotice>
        <p
            v-if="card.status === 'confirmed' && card.reviewedAt && card.kind !== 'recovery'"
            class="rebate-review__meta"
        >
            {{ t('rebatePages.review.confirmedOn', { date: formatDate(card.reviewedAt) }) }}
        </p>
        <p v-if="card.baseFigure" class="rebate-review__meta" data-testid="rebate-growth-base">
            {{ t('rebateGrowth.settlementBase') }}:
            {{
                t('rebateGrowth.settlementBaseValue', {
                    base: formatMoney(card.baseFigure.base, card.currency),
                    from: formatDate(card.baseFigure.baseFrom),
                    to: formatDate(card.baseFigure.baseTo),
                    date: formatDate(card.baseFigure.dataDate),
                })
            }}
            ·
            {{
                t('rebateGrowth.settlementEffective', {
                    base: formatMoney(card.baseFigure.effective, card.currency),
                })
            }}
        </p>
        <template v-if="card.adjustments.length">
            <h3 class="rebate-review__sub">{{ t('rebatePages.review.adjustments') }}</h3>
            <ul class="rebate-review__list">
                <li v-for="row in card.adjustments" :key="row.uuid">
                    {{ formatDate(row.createdAt) }} ·
                    <b>{{ formatMoney(row.amount, card.currency) }}</b> · {{ row.reason }}
                </li>
            </ul>
        </template>
        <div v-if="actions.length && !pending" class="rebate-review__bar">
            <MvButton
                v-for="action in actions"
                :key="action"
                :variant="action === 'submit' || action === 'resend' ? 'primary' : 'secondary'"
                native-type="button"
                :disabled="blocks(action)"
                :data-testid="`rebate-review-${action}`"
                @click="open(action)"
                >{{ t(`rebatePages.review.actions.${action}`) }}</MvButton
            >
        </div>
        <form
            v-else-if="pending"
            class="rebate-review__form"
            @submit.prevent="submit(card.uuid, card.revision)"
        >
            <MvNotice variant="info">{{ t(`rebatePages.review.hints.${pending}`) }}</MvNotice>
            <MvCheckbox
                v-if="pending === 'recalculate' && card.baseFigure"
                v-model="rereadBase"
                data-testid="rebate-review-reread"
            >
                {{ t('rebateGrowth.reread') }}
            </MvCheckbox>
            <p v-if="pending === 'recalculate' && card.baseFigure" class="rebate-review__meta">
                {{ t('rebateGrowth.rereadHint') }}
            </p>
            <label v-if="pending === 'adjust'" class="rebate-review__field">
                {{ t('rebatePages.review.amount', { currency: card.currency }) }}
                <MvInput v-model="amount" inputmode="decimal" data-testid="rebate-review-amount" />
            </label>
            <label v-if="pending === 'adjust'" class="rebate-review__field">
                {{ t('rebatePages.review.text.adjust') }}
                <MvTextarea v-model="text" :maxlength="500" data-testid="rebate-review-text" />
            </label>
            <div class="rebate-review__bar">
                <MvButton
                    variant="secondary"
                    native-type="button"
                    :disabled="busy"
                    @click="open(null)"
                    >{{ t('rebatePages.review.cancel') }}</MvButton
                >
                <MvButton native-type="submit" :loading="busy" data-testid="rebate-review-submit">{{
                    t(`rebatePages.review.actions.${pending}`)
                }}</MvButton>
            </div>
        </form>
        <MvNotice v-if="failure" variant="warning" data-testid="rebate-review-error">{{
            failure
        }}</MvNotice>
    </section>
</template>

<style scoped>
.rebate-review__title {
    margin: 16px 0 8px;
    font-size: 16px;
}

.rebate-review__sub {
    margin: 12px 0 4px;
    font-size: 14px;
}

.rebate-review__meta,
.rebate-review__list {
    margin: 8px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-review__list {
    padding-left: 18px;
}

.rebate-review__bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 12px 0;
}

.rebate-review__form,
.rebate-review__field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 480px;
}
</style>
