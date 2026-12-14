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

function partnerCreditRules(body: Rec): string[] {
    const change = isRec(body.partnerCreditChange) ? body.partnerCreditChange : {};
    const limit = isRec(change.creditLimit) ? change.creditLimit : {};
    const term = isRec(change.termDays) ? change.termDays : {};
    const problems: string[] = [];
    if (limit.current === limit.requested && term.current === term.requested) {
        problems.push('partnerCreditChange changes nothing');
    }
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
    return problems;
}

function planRules(body: Rec): string[] {
    return planFactRules('salesPlan', isRec(body.salesPlan) ? body.salesPlan : {});
}

function cancellationRules(body: Rec): string[] {
    const plan = isRec(body.salesPlanCancellation) ? body.salesPlanCancellation : {};
    const problems = planFactRules('salesPlanCancellation', plan);
    const moneyTotals = list(plan.totals).filter(t => t.metric !== 'active-customers');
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

function rebateRules(body: Rec): string[] {
    const rebate = isRec(body.rebateAgreement) ? body.rebateAgreement : {};
    const facts = isRec(rebate.facts) ? rebate.facts : {};
    const period = isRec(rebate.period) ? rebate.period : {};
    const scale = list(rebate.scale);
    const problems: string[] = [];
    if (dayOf(period.to) < dayOf(period.from))
        problems.push('rebateAgreement.period ends before it starts');
    if (rebate.goalAmount != null && rebate.goalCommitmentId != null) {
        problems.push('rebateAgreement has both goalAmount and goalCommitmentId');
    }
    const thresholds = scale.map(step => num(step.threshold));
    if (thresholds.some((value, i) => i > 0 && value <= thresholds[i - 1])) {
        problems.push('rebateAgreement.scale thresholds must be strictly ascending');
    }
    if (num(facts.maxRatePercent) !== Math.max(...scale.map(step => num(step.ratePercent)))) {
        problems.push('rebateAgreement.facts.maxRatePercent must equal the highest scale rate');
    }
    return problems;
}

function rebateProgramRules(body: Rec): string[] {
    const program = isRec(body.rebateProgram) ? body.rebateProgram : {};
    const facts = isRec(program.facts) ? program.facts : {};
    const period = isRec(program.period) ? program.period : {};
    const scale = list(program.scale);
    const problems: string[] = [];
    if (dayOf(period.to) < dayOf(period.from))
        problems.push('rebateProgram.period ends before it starts');
    const thresholds = scale.map(step => num(step.threshold));
    if (thresholds.some((value, i) => i > 0 && value <= thresholds[i - 1])) {
        problems.push('rebateProgram.scale thresholds must be strictly ascending');
    }
    if (num(facts.maxRatePercent) !== Math.max(...scale.map(step => num(step.ratePercent)))) {
        problems.push('rebateProgram.facts.maxRatePercent must equal the highest scale rate');
    }
    return problems;
}

// What bean validation of the approvals service cannot express per field: ids, sums and dates across fields.
export function crossFieldProblems(body: unknown, now: Date = new Date()): string[] {
    if (!isRec(body)) return [];
    switch (body.approvalType) {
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
