import type { ScaleMethod } from '../rebate-scale';
import type { RebateDocumentValue } from './rebate-document-render.port';
import { intervalText } from './rebate-interval-text';

// The wording of a signed document, in the language of the blank that names the placeholder.
const SCALE_METHOD_TEXT: Record<ScaleMethod, { ru: string; en: string }> = {
    'whole-turnover': {
        ru: 'ставка достигнутой ступени применяется ко всему обороту',
        en: 'the rate of the step reached applies to the whole turnover',
    },
    progressive: {
        ru: 'ставка каждой ступени применяется только к своей части оборота',
        en: 'the rate of each step applies only to its own part of the turnover',
    },
};

export interface SupplementAgreement {
    number: string;
    createdAt: Date;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    currency: string;
    metric: string;
    scale: Array<{ threshold: number; ratePercent: number }>;
    scaleMethod: ScaleMethod;
}

export interface SupplementOrganization {
    legalName: string;
    inn: string | null;
    legalAddress: string | null;
    bankName: string | null;
    bankAccount: string | null;
    bankBik: string | null;
    correspondentAccount: string | null;
}

export interface SupplementSources {
    agreement: SupplementAgreement;
    partnerName: string | null;
    partnerTaxId: string | null;
    organization: SupplementOrganization | null;
}

// Turnover thresholds are minor units, shown as major units; growth and assortment thresholds are plain figures.
export function thresholdText(metric: string, threshold: number): string {
    if (metric !== 'turnover') return String(threshold);
    const sign = threshold < 0 ? '-' : '';
    const abs = Math.abs(threshold);
    return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// A source without data leaves its placeholder without a value, so a template that uses it is refused at print.
export function supplementValues(source: SupplementSources): Record<string, RebateDocumentValue> {
    const { agreement: a, organization: o } = source;
    return {
        partnerName: source.partnerName,
        partnerTaxId: source.partnerTaxId,
        organizationLegalName: o?.legalName,
        organizationTaxId: o?.inn,
        organizationAddress: o?.legalAddress,
        organizationBankName: o?.bankName,
        organizationBankAccount: o?.bankAccount,
        organizationBankBik: o?.bankBik,
        organizationCorrespondentAccount: o?.correspondentAccount,
        agreementNumber: a.number,
        agreementDate: a.createdAt.toISOString().slice(0, 10),
        periodFrom: a.periodFrom,
        periodTo: a.periodTo,
        settlementInterval: a.settlementInterval,
        settlementIntervalRu: intervalText(a.settlementInterval, 'ru'),
        settlementIntervalEn: intervalText(a.settlementInterval, 'en'),
        currency: a.currency,
        scaleMethodTextRu: SCALE_METHOD_TEXT[a.scaleMethod].ru,
        scaleMethodTextEn: SCALE_METHOD_TEXT[a.scaleMethod].en,
        rateScaleRows: {
            rows: a.scale.map(s => [thresholdText(a.metric, s.threshold), String(s.ratePercent)]),
        },
    };
}
