<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { formatMoney } from '../../i18n/format';
import { MvDocumentCell, MvPanel, MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { NON_EDITABLE_ORDER_STATES } from '../../api/orderDetail';
import { isNotRegisteredInErp } from '../../composables/isNotRegisteredInErp';
import { useCustomerKpiData } from '../../composables/useCustomerKpiData';
import { useFindingConsequences } from '../../composables/useFindingConsequences';
import { useOrderApprovalRequests } from '../../composables/useOrderApprovalRequests';
import { useOrderApprovalCauses } from '../../composables/useOrderApprovalCauses';
import { useOrderBenefits } from '../../composables/useOrderBenefits';
import { useOrderPriceSteps } from '../../composables/useOrderPriceSteps';
import { useOrderChecks } from '../../composables/useOrderChecks';
import { useOrderDetail } from '../../composables/useOrderDetail';
import { useOrderHeaderCommands } from '../../composables/useOrderHeaderCommands';
import { useOrderRetroBonus } from '../../composables/useOrderRetroBonus';
import { useOrderLineEdit } from '../../composables/useOrderLineEdit';
import { useReservationActions } from '../../composables/useReservationActions';
import { contractBlockedSkus } from '../../utils/orderLineChecks';
import { toDocFlag } from '../../utils/orderDocFlags';
import {
    contractBlockedTone,
    contractMissingTone,
    orderLevelProblem,
} from '../../utils/orderLineProblems';
import { orderNotes, type PanelNotes } from '../../utils/orderPanelNotes';
import OrderReservationTerm from '../../components/order-detail/OrderReservationTerm.vue';
import OrderApprovalCauses from '../../components/order-detail/OrderApprovalCauses.vue';
import OrderRightsNote from '../../components/order-detail/OrderRightsNote.vue';
import OrderPriceNotes from '../../components/order-detail/OrderPriceNotes.vue';
import OrderErpTrace from '../../components/order-detail/OrderErpTrace.vue';
import OrderExternalApproval from '../../components/order-detail/OrderExternalApproval.vue';
import OrderPrepaymentRequest from '../../components/order-detail/OrderPrepaymentRequest.vue';
import OrderCustomerSummary from '../../components/order-detail/OrderCustomerSummary.vue';
import OrderHeader from '../../components/order-detail/OrderHeader.vue';
import OrderChangesPanel from '../../components/order-detail/OrderChangesPanel.vue';
import OrderHistory from '../../components/order-detail/OrderHistory.vue';
import OrderLinesTable from '../../components/order-detail/OrderLinesTable.vue';
import OrderLinesTotals from '../../components/order-detail/OrderLinesTotals.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const route = useRoute();
const data = useOrderDetail(() => route.params.code as string);
const { order, reservations } = data;
const orderId = computed(() => order.value?.id ?? '');
const checks = useOrderChecks(orderId);
const approvalCauses = useOrderApprovalCauses(orderId);
const orderBenefits = useOrderBenefits(orderId);
const benefitLines = computed(() =>
    (order.value?.lines ?? []).map(line => ({ id: line.id, name: line.productVariant.name })),
);
const canSeeChecks = computed(() => authStore.hasPermission('ReadCheckResults'));
const findings = computed(() => (canSeeChecks.value ? checks.findings.value : []));
const { consequences: policyConsequences } = useFindingConsequences(
    findings,
    () => canSeeChecks.value,
    () => order.value?.customFields.branchId ?? null,
);
const price = useOrderPriceSteps(
    () => orderId.value,
    () => order.value ?? null,
    () => orderBenefits.benefits.value?.applied ?? [],
    () => authStore.hasPermission('ReadOrder'),
);
const {
    items: approvalRequests,
    consequences,
    failed: approvalRequestsFailed,
    reload: reloadApprovalRequests,
} = useOrderApprovalRequests(
    () => orderId.value,
    () => order.value?.customFields.approvalState,
    () => findings.value,
    () => policyConsequences.value,
);
const counterpartyId = computed(() => order.value?.counterparty?.id ?? null);
const kpiData = useCustomerKpiData(counterpartyId);

// The staff form's starting value; the approvals service decides the term.
const DEFAULT_CONFIRM_DAYS = 3;
const reservation = useReservationActions({
    orderId: () => orderId.value,
    reservations,
    defaultDays: () => DEFAULT_CONFIRM_DAYS,
    onChanged: () => void data.reload(),
});
const editable = computed(
    () => !!order.value && !NON_EDITABLE_ORDER_STATES.includes(order.value.state),
);
const hasUpdateRight = computed(() => authStore.hasPermission('UpdateOrder'));
const linesEditableByState = computed(
    () => editable.value && !!order.value && isNotRegisteredInErp(order.value.customFields),
);
const canEditLines = computed(() => linesEditableByState.value && hasUpdateRight.value);
const retro = useOrderRetroBonus(orderId, () => order.value?.lines);
const edit = useOrderLineEdit(orderId, () => void data.reload());
const anyShort = computed(() =>
    [...edit.availability.value.values()].some(a => a.fitting < a.needed),
);
const commands = useOrderHeaderCommands({
    order,
    reservation,
    canSeeChecks: () => canSeeChecks.value,
    canCut: () => linesEditableByState.value && anyShort.value,
    cutAllowed: () => hasUpdateRight.value,
    onCancelled: () => void data.reload(),
});

const panelNotes = computed<PanelNotes>(() => {
    const f = order.value?.customFields;
    return {
        failure: f?.reservationFailureReason
            ? {
                  reason: f.reservationFailureReason,
                  detail: f.reservationFailureDetail ?? null,
                  failedAt: f.reservationFailedAt ?? null,
              }
            : null,
        shortfalls: data.shortfalls.value,
    };
});
const orderProblem = computed(() =>
    orderLevelProblem(
        findings.value,
        consequences.value,
        orderNotes(
            panelNotes.value,
            (order.value?.lines ?? []).map(l => l.productVariant.sku),
        ),
    ),
);

const orderFlag = computed(() =>
    orderProblem.value
        ? toDocFlag(orderProblem.value, {
              consequences: consequences.value,
              confirm: commands.confirm.value,
              canReject: commands.canCancel.value,
          })
        : null,
);

// The recompute stores new findings; the reload asks again whether the order can be confirmed.
async function recompute(): Promise<void> {
    await checks.recompute();
    await data.reload();
    await approvalCauses.refresh();
}

function onTotalFlagAction(action: string): void {
    if (action === 'confirm') commands.confirmOpen.value = true;
    else commands.cancelOpen.value = true;
}

watch(
    () => [
        orderId.value,
        order.value?.state,
        order.value?.lines.map(line => `${line.id}:${line.quantity}`).join(),
    ],
    () => void orderBenefits.refresh(),
);

watch([orderId, reservations], () => {
    if (orderId.value && canSeeChecks.value) void checks.load();
});
</script>

<template>
    <div v-if="data.notFound.value" class="order-detail__not-found">
        <h1>{{ t('orderDetail.page.notFound') }}</h1>
        <RouterLink to="/orders">{{ t('orderDetail.page.backToOrders') }}</RouterLink>
    </div>

    <div v-else-if="order" class="order-detail">
        <OrderHeader
            :order="order"
            :manager-name="data.managerName.value"
            :documents="data.documents.value"
            :commands="commands"
            :reservation="reservation"
            :contract-locked="reservations.some(r => r.status === 'active')"
            :blocked-skus="contractBlockedSkus(findings, order.lines)"
            :blocked-tone="contractBlockedTone(findings, consequences)"
            :missing-tone="contractMissingTone(findings, consequences)"
            :can-edit-delivery="linesEditableByState"
            :consequences="consequences"
            @recompute="recompute"
            @cut="edit.cutToStock"
            @changed="data.reload"
        />

        <MvNotice
            v-if="order.unpaidDifference"
            variant="warning"
            data-testid="order-unpaid-difference"
        >
            {{
                t('orderDetail.unpaidDifference', {
                    amount: formatMoney(order.unpaidDifference, order.currencyCode),
                })
            }}
        </MvNotice>

        <OrderCustomerSummary
            v-if="counterpartyId && kpiData.loaded.value"
            :orders="kpiData.orders.value"
            :credit="data.credit.value"
            :outstanding="kpiData.outstanding.value"
            :overdue="kpiData.overdue.value"
        />

        <OrderExternalApproval
            :order-id="order.id"
            :state="order.customFields.approvalState"
            :reason="order.customFields.approvalReason"
            :detail="order.customFields.approvalDetail"
            :items="approvalRequests"
            :load-failed="approvalRequestsFailed"
            @retry="reloadApprovalRequests"
            @changed="data.reload"
        />

        <OrderApprovalCauses
            :causes="approvalCauses.causes.value"
            :error="approvalCauses.error.value"
        />

        <OrderReservationTerm :reservation="reservation" />

        <OrderPrepaymentRequest
            :order-id="order.id"
            :approval-state="order.customFields.approvalState"
            @changed="data.reload"
        />

        <MvPanel>
            <OrderLinesTable
                :order-id="order.id"
                :edit="edit"
                :retro="retro.shown.value ? retro.byLine.value : null"
                :panel-notes="panelNotes"
                :secured="orderBenefits.benefits.value?.lines ?? []"
                :lines="order.lines"
                :currency-code="order.currencyCode"
                :editable="editable"
                :can-edit-lines="canEditLines"
                :packages-only="order.packagesOnlySales"
                :findings="findings"
                :consequences="consequences"
                :reservations="reservations"
                :order-reserved="order.customFields.reservationState === 'RESERVED'"
                :confirm="commands.confirm.value"
                :can-reject="commands.canCancel.value"
                @adjusted="data.reload"
                @confirm="commands.confirmOpen.value = true"
                @reject="commands.cancelOpen.value = true"
            >
                <template #totals>
                    <OrderLinesTotals
                        :order="order"
                        :retro-total="retro.shown.value ? retro.total.value : null"
                        :line-discounts="edit.lineDiscounts.value"
                        :findings="findings"
                        :consequences="consequences"
                        :price-steps="price.steps.value"
                    >
                        <template #flag>
                            <MvDocumentCell
                                v-if="orderFlag"
                                :flag="orderFlag"
                                @action="onTotalFlagAction"
                            />
                        </template>
                    </OrderLinesTotals>
                    <OrderRightsNote
                        v-if="editable && isNotRegisteredInErp(order.customFields)"
                        :lines="authStore.hasPermission('UpdateOrder')"
                        :price="authStore.hasPermission('AdjustPriceWithinLimit')"
                    />
                    <OrderPriceNotes
                        :gaps="price.gaps.value"
                        :failed="price.failed.value"
                        :next="orderBenefits.benefits.value?.next ?? []"
                        :benefits-failed="orderBenefits.failed.value"
                        :lines="benefitLines"
                    />
                </template>
            </OrderLinesTable>
        </MvPanel>

        <OrderChangesPanel :order="order" />

        <div class="order-detail__below">
            <OrderErpTrace
                :order-id="order.id"
                :entries="order.erpTrace"
                :note-active="order.erpRestoredNoteActive"
                @changed="data.reload"
            />
            <OrderHistory :history="order.statusHistory" />
        </div>
    </div>
</template>

<style scoped src="./OrderDetailPage.css"></style>
