type Rec = Record<string, unknown>;

const isRec = (value: unknown): value is Rec =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): Rec[] => (Array.isArray(value) ? value.filter(isRec) : []);
const rec = (value: unknown): Rec => (isRec(value) ? value : {});
const size = (value: unknown): number => (Array.isArray(value) ? value.length : 0);
const num = (value: unknown): number => (typeof value === 'number' ? value : Number.NaN);
const dayOf = (date: unknown): number =>
    Date.parse(`${typeof date === 'string' ? date : ''}T00:00:00Z`);

function targetProblems(rebate: Rec): string[] {
    if (!isRec(rebate.goalCommitmentTarget)) return [];
    const { value, currency, unit } = rebate.goalCommitmentTarget;
    const problems: string[] = [];
    if (rebate.goalCommitmentId == null) {
        problems.push('rebateAgreement.goalCommitmentTarget needs a goalCommitmentId');
    }
    if ((currency == null) === (unit == null)) {
        problems.push(
            'rebateAgreement.goalCommitmentTarget must have a currency or a unit, not both',
        );
    }
    if (currency != null && !Number.isInteger(value)) {
        problems.push(
            'rebateAgreement.goalCommitmentTarget.value of money must be whole minor units',
        );
    }
    return problems;
}

function fulfilmentProblems(rebate: Rec): string[] {
    if (rebate.metric !== 'commitment-fulfilment') return [];
    const steps = list(rebate.scale);
    return steps.length === 1 && steps[0].threshold === 100
        ? []
        : ['rebateAgreement.scale of commitment-fulfilment must be one step at 100 percent'];
}

function goodsProblems(rebate: Rec): string[] {
    const goods = rec(rebate.productConditions);
    const conditions = [...list(goods.include), ...list(goods.exclude)];
    const problems: string[] = [];
    if (conditions.some(c => !size(c.brands) && !size(c.categories) && !size(c.products))) {
        problems.push('rebateAgreement.productConditions: a condition lists nothing');
    }
    if (conditions.some(c => c.productsTotal != null && num(c.productsTotal) < size(c.products))) {
        problems.push('rebateAgreement.productConditions.productsTotal is less than the list');
    }
    return problems;
}

function conditionProblems(program: Rec): string[] {
    const conditions = rec(rec(program.participantScope).conditions);
    const criteria = [
        ...list(conditions.criteria),
        ...list(conditions.groups).flatMap(g => list(g.criteria)),
    ];
    return criteria.some(c => c.valuesTotal != null && num(c.valuesTotal) < size(c.values))
        ? ['rebateProgram.participantScope.conditions valuesTotal is less than the values']
        : [];
}

function assortmentProblems(rebate: Rec, at: string): string[] {
    const items = rebate.assortmentItems == null ? null : list(rebate.assortmentItems);
    const target = rebate.assortmentTarget ?? null;
    if (rebate.metric !== 'assortment') {
        return items === null && target === null
            ? []
            : [`${at}.assortmentItems and assortmentTarget need the metric assortment`];
    }
    if (items === null || target === null) {
        return [`${at} with the metric assortment needs assortmentItems and assortmentTarget`];
    }
    const problems: string[] = [];
    if (num(target) > items.length) {
        problems.push(`${at}.assortmentTarget must not exceed the number of assortmentItems`);
    }
    if (new Set(items.map(i => `${i.kind}:${i.id}`)).size !== items.length) {
        problems.push(`${at}.assortmentItems must not repeat a position`);
    }
    return problems;
}

function growthProblems(rebate: Rec): string[] {
    if (rebate.growth == null) return [];
    const growth = rec(rebate.growth);
    const problems: string[] = [];
    if (rebate.metric !== 'growth') problems.push('rebateAgreement.growth needs the metric growth');
    const hasBase = growth.base != null;
    const hasPeriod = growth.basePeriod != null;
    if (hasBase === hasPeriod) {
        problems.push('rebateAgreement.growth needs exactly one of base and basePeriod');
    }
    if (hasBase && (growth.baseFixedAfterPeriod != null || growth.minimumBase != null)) {
        problems.push(
            'rebateAgreement.growth.baseFixedAfterPeriod and minimumBase need basePeriod, not base',
        );
    }
    if (growth.judgedPerInterval === false) {
        problems.push('rebateAgreement.growth.judgedPerInterval is true or absent');
    }
    const target = growth.target == null ? null : rec(growth.target);
    const steps = growth.stepsPercent == null ? null : list(growth.stepsPercent);
    if (target === null && steps === null) {
        problems.push('rebateAgreement.growth needs a target or stepsPercent');
    }
    if (target && (target.percent == null) === (target.increment == null)) {
        problems.push(
            'rebateAgreement.growth.target must have a percent or an increment, not both',
        );
    }
    const percents = (steps ?? []).map(step => num(step.growthPercent));
    if (percents.some((value, i) => i > 0 && value <= percents[i - 1])) {
        problems.push('rebateAgreement.growth.stepsPercent must be strictly ascending');
    }
    if (growth.baseFixedAfterPeriod === true && rec(rebate.facts).concessionEstimate != null) {
        problems.push(
            'rebateAgreement.facts.concessionEstimate must be null when the base is fixed after the period',
        );
    }
    const period = rec(rebate.period);
    const baseTo = rec(rec(growth.base).period).to;
    if (hasBase && dayOf(baseTo) < dayOf(period.from)) {
        problems.push('rebateAgreement.growth.base.period.to must not be before period.from');
    }
    return problems;
}

export function rebateRules(body: Rec): string[] {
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
    problems.push(
        ...targetProblems(rebate),
        ...goodsProblems(rebate),
        ...fulfilmentProblems(rebate),
    );
    problems.push(...assortmentProblems(rebate, 'rebateAgreement'), ...growthProblems(rebate));
    const thresholds = scale.map(step => num(step.threshold));
    if (thresholds.some((value, i) => i > 0 && value <= thresholds[i - 1])) {
        problems.push('rebateAgreement.scale thresholds must be strictly ascending');
    }
    const ladder = list(rec(rebate.growth).stepsPercent);
    const rates = [...scale, ...ladder].map(step => num(step.ratePercent));
    if (num(facts.maxRatePercent) !== Math.max(...rates)) {
        problems.push(
            'rebateAgreement.facts.maxRatePercent must equal the highest rate of the scale and the ladder',
        );
    }
    return problems;
}

export function rebateProgramRules(body: Rec): string[] {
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
    problems.push(...conditionProblems(program));
    problems.push(...assortmentProblems(program, 'rebateProgram'));
    return problems;
}

export function rebateSettlementRules(body: Rec): string[] {
    const settlement = rec(body.rebateSettlement);
    const period = rec(settlement.period);
    const adjustment = rec(settlement.adjustment);
    const problems: string[] = [];
    if (dayOf(period.to) < dayOf(period.from))
        problems.push('rebateSettlement.period ends before it starts');
    const counts = rec(settlement.assortment);
    if (
        settlement.assortment != null &&
        (num(counts.met) > num(counts.total) || num(counts.target) > num(counts.total))
    ) {
        problems.push('rebateSettlement.assortment met and target must not exceed total');
    }
    const adjusted = settlement.adjustment == null ? 0 : num(adjustment.amount);
    if (num(settlement.totalAmount) !== num(settlement.calculatedAmount) + adjusted) {
        problems.push('rebateSettlement.totalAmount must equal calculatedAmount plus adjustment');
    }
    return problems;
}

export function rebateParticipationRules(body: Rec): string[] {
    const part = rec(body.rebateParticipation);
    const problems: string[] = [];
    if (part.previousExitDate != null && dayOf(part.rejoinDate) < dayOf(part.previousExitDate)) {
        problems.push('rebateParticipation.rejoinDate must not be before previousExitDate');
    }
    if (part.goal != null) {
        const goal = rec(part.goal);
        if ((goal.currency == null) === (goal.unit == null)) {
            problems.push('rebateParticipation.goal must have a currency or a unit, not both');
        } else if (goal.currency != null) {
            if (goal.currency !== body.currency) {
                problems.push('rebateParticipation.goal.currency must equal the request currency');
            }
            if (!Number.isInteger(goal.value)) {
                problems.push('rebateParticipation.goal.value of money must be a whole number');
            }
        }
    }
    return problems;
}

const refKey = (ref: Rec): string => `${String(ref.kind)}:${String(ref.documentUuid)}`;

export function rebateOverlapRules(body: Rec): string[] {
    const overlap = rec(body.rebateOverlap);
    const period = rec(overlap.period);
    const documents = list(overlap.documents).map(refKey);
    const problems: string[] = [];
    if (overlap.overlapUuid !== body.documentId) {
        problems.push('rebateOverlap.overlapUuid must equal documentId');
    }
    if (dayOf(period.to) < dayOf(period.from)) {
        problems.push('rebateOverlap.period ends before it starts');
    }
    if ((overlap.policy === 'cap') !== (overlap.capPercent != null)) {
        problems.push(
            'rebateOverlap.capPercent is required for the policy cap and refused for the others',
        );
    }
    if ((overlap.policy === 'priority') !== (overlap.priority != null)) {
        problems.push(
            'rebateOverlap.priority is required for the policy priority and refused for the others',
        );
    }
    if (new Set(documents).size !== documents.length) {
        problems.push('rebateOverlap.documents must not repeat a document');
    }
    if (list(overlap.priority).some(ref => !documents.includes(refKey(ref)))) {
        problems.push('rebateOverlap.priority must list documents of rebateOverlap.documents');
    }
    return problems;
}
