import { equipmentSettlementRules } from './request-equipment-rules';
import {
    rebateParticipationRules,
    rebateProgramRules,
    rebateRules,
    rebateSettlementRules,
} from './request-rebate-rules';

type Rec = Record<string, unknown>;

const isRec = (value: unknown): value is Rec =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): Rec[] => (Array.isArray(value) ? value.filter(isRec) : []);
const num = (value: unknown): number => (typeof value === 'number' ? value : Number.NaN);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const PERCENT_TOLERANCE = 0.01;
const MS_PER_DAY = 86_400_000;

function duplicates(values: string[]): boolean {
    return new Set(values).size !== values.length;
}

function dayOf(date: unknown): number {
    return Date.parse(`${text(date)}T00:00:00Z`);
}

function discountRules(body: Rec): string[] {
    const lines = list(body.discountLines);
    const problems: string[] = [];
    if (duplicates(lines.map(l => text(l.lineId)))) problems.push('discountLines repeats a lineId');
    for (const line of lines) {
        const reference = num(line.referencePrice);
        const effective = num(line.effectivePrice);
        if (effective > reference)
            problems.push(
                `discount line ${text(line.lineId)}: effectivePrice exceeds referencePrice`,
            );
        const derived = Math.round(((reference - effective) / reference) * 10000) / 100;
        if (Math.abs(num(line.percent) - derived) > PERCENT_TOLERANCE) {
            problems.push(`discount line ${text(line.lineId)}: percent does not match the prices`);
        }
    }
    return problems;
}

function grantRules(body: Rec, now: Date): string[] {
    const grant = isRec(body.discountGrant) ? body.discountGrant : {};
    const problems: string[] = [];
    const validTo = dayOf(grant.validTo);
    const year = new Date(validTo).getUTCFullYear();
    if (validTo < now.getTime() - 2 * MS_PER_DAY)
        problems.push('discountGrant.validTo is in the past');
    if (year < 2000 || year > 2200) problems.push('discountGrant.validTo is outside 2000..2200');
    const percent = num(grant.percent);
    if (grant.benefitKind === 'markup' && percent > 0) {
        problems.push('discountGrant.percent must be negative for the benefitKind markup');
    }
    if (grant.benefitKind !== 'markup' && grant.benefitKind !== 'fixed-price' && percent < 0) {
        problems.push(
            'discountGrant.percent may be negative only for the benefitKind markup or fixed-price',
        );
    }
    if ((grant.fixedPrice != null) !== (grant.benefitKind === 'fixed-price')) {
        problems.push('discountGrant.fixedPrice goes with the benefitKind fixed-price only');
    }
    if (duplicates(list(grant.counterparties).map(c => text(c.id)))) {
        problems.push('discountGrant.counterparties repeats a counterparty');
    }
    const facts = isRec(grant.facts) ? grant.facts : {};
    const signedLink = list(body.links).some(link => link.kind === 'signed-commitment');
    if (facts.commitmentLevel === 'customer-signed' && !signedLink) {
        problems.push(
            'links needs a signed-commitment link for the commitmentLevel customer-signed',
        );
    }
    if (
        grant.supersedesDiscountRuleId !== undefined &&
        grant.supersedesDiscountRuleId === grant.discountRuleId
    ) {
        problems.push('discountGrant.supersedesDiscountRuleId equals discountRuleId');
    }
    return problems;
}

function termRules(body: Rec): string[] {
    const term = isRec(body.creditTermExtension) ? body.creditTermExtension : {};
    return num(term.requestedTermDays) > num(term.currentTermDays)
        ? []
        : ['creditTermExtension.requestedTermDays must exceed currentTermDays'];
}

function limitChangeRules(body: Rec): string[] {
    const change = isRec(body.contractCreditChange) ? body.contractCreditChange : {};
    const lines = list(change.limitChanges);
    const problems: string[] = [];
    if (lines.filter(l => l.level === 'counterparty').length !== 1) {
        problems.push('contractCreditChange needs exactly one counterparty line');
    }
    if (!lines.some(l => l.level === 'contract')) {
        problems.push('contractCreditChange needs at least one contract line');
    }
    if (duplicates(lines.map(l => `${text(l.level)}:${text(l.subjectId)}`))) {
        problems.push('contractCreditChange.limitChanges repeats a subject');
    }
    if (
        !lines.some(
            l => l.currentLimit !== l.requestedLimit || l.currentDebtDays !== l.requestedDebtDays,
        )
    ) {
        problems.push('contractCreditChange changes nothing');
    }
    return problems;
}

function partnerLineRules(change: Rec): string[] {
    const counterparties = list(change.counterpartyLines);
    const contracts = list(change.contractLines);
    const problems: string[] = [];
    if (contracts.length > 0 && counterparties.length === 0) {
        problems.push('partnerCreditChange.contractLines need counterpartyLines');
    }
    if (
        duplicates(counterparties.map(l => text(l.id))) ||
        duplicates(contracts.map(l => text(l.id)))
    ) {
        problems.push('partnerCreditChange lines repeat an id');
    }
    const ids = new Set(counterparties.map(l => text(l.id)));
    if (contracts.some(l => !ids.has(text(l.counterpartyId)))) {
        problems.push('partnerCreditChange.contractLines name a counterparty that is not listed');
    }
    return problems;
}

function partnerCreditRules(body: Rec): string[] {
    const change = isRec(body.partnerCreditChange) ? body.partnerCreditChange : {};
    const limit = isRec(change.creditLimit) ? change.creditLimit : {};
    const term = isRec(change.termDays) ? change.termDays : {};
    const problems: string[] = [];
    const levelLines = [...list(change.counterpartyLines), ...list(change.contractLines)];
    const lineChanged = levelLines.some(
        l =>
            isRec(l.creditLimit) &&
            isRec(l.termDays) &&
            (l.creditLimit.current !== l.creditLimit.requested ||
                l.termDays.current !== l.termDays.requested),
    );
    if (limit.current === limit.requested && term.current === term.requested && !lineChanged) {
        problems.push('partnerCreditChange changes nothing');
    }
    problems.push(...partnerLineRules(change));
    if (num(change.counterpartiesTotal) < list(change.counterparties).length) {
        problems.push(
            'partnerCreditChange.counterpartiesTotal is less than the listed counterparties',
        );
    }
    return problems;
}

function planFactRules(name: string, plan: Rec): string[] {
    const period = isRec(plan.period) ? plan.period : {};
    const problems: string[] = [];
    const from = dayOf(period.from);
    const to = dayOf(period.to);
    if (to < from) problems.push(`${name}.period ends before it starts`);
    for (const edge of [from, to]) {
        const year = new Date(edge).getUTCFullYear();
        if (year < 2000 || year > 2100) problems.push(`${name}.period is outside 2000..2100`);
    }
    const totals = list(plan.totals);
    if (duplicates(totals.map(t => text(t.metric))))
        problems.push(`${name}.totals repeats a metric`);
    if (totals.some(t => t.metric === 'turnover' && text(t.amount).startsWith('-'))) {
        problems.push(`${name} turnover is negative`);
    }
    if (
        plan.planKind !== 'distribution' &&
        totals.some(t => t.metric === 'distribution-positions')
    ) {
        problems.push(`${name}.distribution-positions needs planKind distribution`);
    }
    return problems;
}

function planRules(body: Rec): string[] {
    return planFactRules('salesPlan', isRec(body.salesPlan) ? body.salesPlan : {});
}

function cancellationRules(body: Rec): string[] {
    const plan = isRec(body.salesPlanCancellation) ? body.salesPlanCancellation : {};
    const problems = planFactRules('salesPlanCancellation', plan);
    const counts = ['active-customers', 'distribution-positions'];
    const moneyTotals = list(plan.totals).filter(t => !counts.includes(text(t.metric)));
    if (moneyTotals.length > 0 && body.currency === undefined) {
        problems.push('currency is required when salesPlanCancellation.totals is sent');
    }
    return problems;
}

function reservationRules(body: Rec): string[] {
    const term = isRec(body.reservationExtension) ? body.reservationExtension : {};
    const problems: string[] = [];
    if (num(term.totalDays) < num(term.requestedDays)) {
        problems.push('reservationExtension.totalDays is below requestedDays');
    }
    if (term.currentExpiry !== undefined) {
        const year = new Date(dayOf(term.currentExpiry)).getUTCFullYear();
        if (!(year >= 2000 && year <= 2200)) {
            problems.push('reservationExtension.currentExpiry is outside 2000..2200');
        }
    }
    return problems;
}

function belowFloorRules(body: Rec): string[] {
    const counterparties = list(body.counterparties);
    const problems: string[] = [];
    if (body.counterparty !== undefined && counterparties.length > 0) {
        problems.push('counterparty and counterparties must not be sent together');
    }
    if (duplicates(counterparties.map(c => text(c.id)))) {
        problems.push('counterparties repeats a counterparty');
    }
    return problems;
}

function transferRules(body: Rec): string[] {
    const transfer = isRec(body.territoryTransfer) ? body.territoryTransfer : {};
    const from = isRec(transfer.fromTerritory) ? transfer.fromTerritory : {};
    const to = isRec(transfer.toTerritory) ? transfer.toTerritory : {};
    const counterparties = list(transfer.counterparties);
    const problems: string[] = [];
    if (from.id === to.id) problems.push('territoryTransfer moves a territory into itself');
    if (duplicates(counterparties.map(c => text(c.id)))) {
        problems.push('territoryTransfer.counterparties repeats a counterparty');
    }
    if (transfer.counterpartiesCount !== counterparties.length) {
        problems.push('territoryTransfer.counterpartiesCount differs from the list size');
    }
    return problems;
}

function productTransferRules(body: Rec): string[] {
    const transfer = isRec(body.territoryProductTransfer) ? body.territoryProductTransfer : {};
    const problems: string[] = [];
    if (list(transfer.products).length > num(transfer.productsCount)) {
        problems.push('territoryProductTransfer.products has more items than productsCount');
    }
    const year = new Date(dayOf(transfer.effectiveDate)).getUTCFullYear();
    if (!(year >= 2000 && year <= 2200)) {
        problems.push('territoryProductTransfer.effectiveDate is outside 2000..2200');
    }
    return problems;
}

// What bean validation of the approvals service cannot express per field: ids, sums and dates across fields.
export function crossFieldProblems(body: unknown, now: Date = new Date()): string[] {
    if (!isRec(body)) return [];
    switch (body.approvalType) {
        case 'price.below-floor':
            return belowFloorRules(body);
        case 'discount.above-limit':
            return discountRules(body);
        case 'discount.grant':
            return grantRules(body, now);
        case 'credit.term-extension':
            return termRules(body);
        case 'contract.credit-change':
            return limitChangeRules(body);
        case 'partner.credit-change':
            return partnerCreditRules(body);
        case 'rebate.agreement':
            return rebateRules(body);
        case 'rebate.program':
            return rebateProgramRules(body);
        case 'rebate.settlement':
            return rebateSettlementRules(body);
        case 'rebate.participation':
            return rebateParticipationRules(body);
        case 'equipment.settlement':
            return equipmentSettlementRules(body);
        case 'sales-plan.approval':
            return planRules(body);
        case 'sales-plan.cancellation':
            return cancellationRules(body);
        case 'reservation.extension':
            return reservationRules(body);
        case 'territory.transfer':
            return transferRules(body);
        case 'territory.product-transfer':
            return productTransferRules(body);
        default:
            return [];
    }
}
