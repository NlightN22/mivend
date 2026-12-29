import {
    SPECIAL_TERMS_FORM_CODES,
    type LadderScale,
    type RebateDocumentValue,
} from '@mivend/plugin-rebate';

export const BLANK_LINE = '______________________________';

export interface FormCommitment {
    number: string;
    kind: string;
    target: string;
    currency: string | null;
    validTo: string | null;
}

export interface FormSource {
    number: string;
    issueDate: string;
    title: string | null;
    validFrom: string | null;
    validTo: string | null;
    benefitType: string;
    percent: number | null;
    ladder?: LadderScale | null;
    fixedPrice: number | null;
    currencyCode: string | null;
    goods: { ru: string; en: string };
    counterpartyNames: string[];
    partnerName: string | null;
    partnerTaxId: string | null;
    contractNumber: string | null;
    commitment: FormCommitment | null;
    commitmentExceptionReason: string | null;
    missAction: string | null;
    organization: { legalName: string; inn: string | null; legalAddress: string | null } | null;
}

type Pair = { ru: string; en: string };

const MISS: Record<string, Pair> = {
    do_not_renew: { ru: 'условия не продлеваются', en: 'the terms are not renewed' },
    stop: { ru: 'условия прекращаются', en: 'the terms stop' },
    recalculate: {
        ru: 'условия пересчитываются без скидки',
        en: 'the terms are recalculated without the discount',
    },
    target_only: {
        ru: 'условия действуют только на достигнутый объём',
        en: 'the terms apply only to the volume reached',
    },
};

const number = (value: number | string): string =>
    new Intl.NumberFormat('en-US', { maximumFractionDigits: 3, useGrouping: false }).format(
        Number(value),
    );

function ladderText(ladder: LadderScale, currency: string | null): Pair {
    const code = currency ?? '';
    const unit: Pair = ladder.metric === 'weight' ? { ru: 'кг', en: 'kg' } : { ru: code, en: code };
    const from = (v: number): string => number(ladder.metric === 'amount' ? v / 100 : v);
    const steps = (word: 'ru' | 'en'): string =>
        ladder.steps
            .map(st =>
                `${word === 'ru' ? 'от' : 'from'} ${from(st.threshold)} ${unit[word]} ${number(st.percent)}%`.replace(
                    / +/g,
                    ' ',
                ),
            )
            .join('; ');
    return {
        ru: `дополнительная скидка по ступеням в одном заказе: ${steps('ru')}`,
        en: `an additional discount by steps within one order: ${steps('en')}`,
    };
}

export function benefitText(s: FormSource): Pair {
    const p = s.percent === null ? '' : number(s.percent);
    if (s.ladder && s.benefitType === 'additional-discount')
        return ladderText(s.ladder, s.currencyCode);
    switch (s.benefitType) {
        case 'additional-discount':
            return { ru: `дополнительная скидка ${p}%`, en: `an additional discount of ${p}%` };
        case 'final-discount':
            return {
                ru: `итоговая скидка ${p}% от прайс-листа`,
                en: `a final discount of ${p}% from the price list`,
            };
        case 'fixed-price': {
            const price =
                `${s.fixedPrice === null ? '' : number(s.fixedPrice / 100)} ${s.currencyCode ?? ''}`.trim();
            return {
                ru: `фиксированная цена ${price} за единицу`,
                en: `a fixed price of ${price} per unit`,
            };
        }
        case 'markup':
            return {
                ru: `наценка ${number(Math.abs(s.percent ?? 0))}%`,
                en: `a markup of ${number(Math.abs(s.percent ?? 0))}%`,
            };
        default:
            return { ru: 'особые условия по согласованию', en: 'special terms as agreed' };
    }
}

export function goalText(s: FormSource): Pair {
    const c = s.commitment;
    if (!c) {
        const why = s.commitmentExceptionReason;
        return {
            ru: `обязательство не установлено${why ? `: ${why}` : ''}`,
            en: `no commitment is set${why ? `: ${why}` : ''}`,
        };
    }
    const unit: Pair =
        c.kind === 'amount'
            ? { ru: c.currency ?? '', en: c.currency ?? '' }
            : c.kind === 'weight'
              ? { ru: 'кг', en: 'kg' }
              : { ru: 'ед.', en: 'units' };
    const until = c.validTo ?? s.validTo ?? '';
    return {
        ru: `закупить не менее ${number(c.target)} ${unit.ru} до ${until}`.replace(/ +/g, ' '),
        en: `buy at least ${number(c.target)} ${unit.en} by ${until}`.replace(/ +/g, ' '),
    };
}

export function consequenceText(missAction: string | null): Pair {
    return (
        (missAction && MISS[missAction]) || {
            ru: 'последствия не указаны',
            en: 'the consequence is not stated',
        }
    );
}

// A source without data leaves its value out, so a template that uses it is refused at print.
export function formValues(s: FormSource): Record<string, RebateDocumentValue> {
    const benefit = benefitText(s);
    const goal = goalText(s);
    const miss = consequenceText(s.missAction);
    return {
        documentNumber: s.number,
        issueDate: s.issueDate,
        organizationLegalName: s.organization?.legalName,
        organizationTaxId: s.organization?.inn,
        organizationAddress: s.organization?.legalAddress,
        partnerName: s.partnerName,
        partnerTaxId: s.partnerTaxId,
        counterpartiesText: s.counterpartyNames.join('; '),
        termsTitle: s.title,
        periodFrom: s.validFrom,
        periodTo: s.validTo,
        goodsTextRu: s.goods.ru,
        goodsTextEn: s.goods.en,
        benefitTextRu: benefit.ru,
        benefitTextEn: benefit.en,
        contractNumber: s.contractNumber,
        commitmentNumber: s.commitment?.number ?? '—',
        commitmentGoalTextRu: goal.ru,
        commitmentGoalTextEn: goal.en,
        consequenceTextRu: miss.ru,
        consequenceTextEn: miss.en,
    };
}

// The empty form: every value is a line to fill in by hand.
export function blankValues(): Record<string, RebateDocumentValue> {
    return Object.fromEntries(SPECIAL_TERMS_FORM_CODES.map(code => [code, BLANK_LINE]));
}
