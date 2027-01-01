import type { RebateDocumentValue } from '@mivend/plugin-rebate';
import type { Contract, ContractAmendment, ContractCommitment } from '@mivend/plugin-counterparty';

import type { OrganizationSignatory } from '../entities/organization-requisites.entity';
import { formatDocumentDate, type DocumentLanguage } from './contract-date-format';
import { equipmentAnnexValues, type EquipmentAnnexSource } from './contract-equipment-annex';
import { settlementActValues, type SettlementActSource } from './contract-equipment-settlement';
import { headSigner } from './organization-signer';
import {
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_DEFERRED_PAYMENT_KIND,
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
    CONTRACT_FRAMEWORK_KIND,
    CONTRACT_REGISTRATION_SHEET_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
    CONTRACT_FORM_PLACEHOLDERS,
    type ContractFormKind,
} from './contract-form-kinds';

export interface FormParty {
    legalName: string | null;
    inn: string | null;
    legalAddress: string | null;
    kpp?: string | null;
    edoId?: string | null;
    email?: string | null;
    bankName?: string | null;
    bankAccount?: string | null;
    bankBik?: string | null;
    correspondentAccount?: string | null;
}

export interface FormOrganization extends FormParty {
    bankName: string | null;
    bankAccount: string | null;
    bankBik: string | null;
    correspondentAccount: string | null;
    edoId?: string | null;
    signerBasis?: string | null;
    signatories?: string | OrganizationSignatory[] | null;
    signatoryName?: string | null;
    signatoryTitle?: string | null;
}

export interface FormCommitment {
    row: ContractCommitment;
    scopeName: string | null;
}

export interface RegisteredFile {
    fileName: string;
    sha256: string | null;
    origin: string | null;
    signedOn: string | null;
    confirmedBy: string | null;
    confirmedAt: Date | null;
}

export interface ContractFormSource {
    contract: Contract;
    counterparty: FormParty;
    organization: FormOrganization | null;
    commitments: FormCommitment[];
    amendment: ContractAmendment | null;
    file?: RegisteredFile | null;
    equipment?: EquipmentAnnexSource | null;
    settlement?: SettlementActSource | null;
    priceTypeName?: string | null;
    number: string;
    issueDate: string;
}

type Values = Record<string, RebateDocumentValue>;

const clean = (v: string | number | null | undefined): string | null =>
    v === null || v === undefined || v === '' ? null : String(v);

function commonValues(s: ContractFormSource, lang: DocumentLanguage): Values {
    const { contract: c, organization: o, counterparty: p } = s;
    const date = (v: string | null | undefined): string | null =>
        formatDocumentDate(clean(v), lang);
    const head = headSigner({
        signatories: o?.signatories ?? null,
        signatoryName: o?.signatoryName ?? null,
        signatoryTitle: o?.signatoryTitle ?? null,
    });
    return {
        documentNumber: s.number,
        issueDate: date(s.issueDate),
        organizationLegalName: clean(o?.legalName),
        organizationTaxId: clean(o?.inn),
        organizationAddress: clean(o?.legalAddress),
        organizationEdoId: clean(o?.edoId),
        organizationKpp: clean(o?.kpp),
        organizationEmail: clean(o?.email),
        organizationSignerName: clean(head.name),
        organizationSignerPosition: clean(head.title),
        organizationSignerBasis: clean(o?.signerBasis),
        organizationBankName: clean(o?.bankName),
        organizationBankAccount: clean(o?.bankAccount),
        organizationBankBik: clean(o?.bankBik),
        organizationCorrespondentAccount: clean(o?.correspondentAccount),
        counterpartyName: clean(p.legalName),
        counterpartyTaxId: clean(p.inn),
        counterpartyAddress: clean(p.legalAddress),
        counterpartyEdoId: clean(p.edoId),
        counterpartyKpp: clean(p.kpp),
        counterpartyEmail: clean(p.email),
        counterpartyBankName: clean(p.bankName),
        counterpartyBankAccount: clean(p.bankAccount),
        counterpartyBankBik: clean(p.bankBik),
        counterpartyCorrespondentAccount: clean(p.correspondentAccount),
        contractNumber: c.number,
        contractDate: date(c.contractDate),
        validFrom: date(c.validFrom) ?? date(c.contractDate),
        validTo: date(c.validTo),
        currency: clean(c.currency),
        priceTypeName: clean(s.priceTypeName),
        signerName: clean(c.signerName),
        signerBasis: clean(c.signerBasis),
    };
}

const SIGNING_MODE: Record<string, { ru: string; en: string }> = {
    paper: { ru: 'на бумаге', en: 'on paper' },
    portal: { ru: 'в личном кабинете', en: 'in the client portal' },
};

function frameworkValues(c: Contract, p: FormParty, lang: DocumentLanguage): Values {
    return {
        signedOn: formatDocumentDate(clean(c.signedOn), lang),
        templateVersion: clean(c.templateVersion),
        vatRatePercent: clean(c.vatRatePercent),
        deliveryTerms: clean(c.deliveryTerms),
        noticeEmail: clean(c.noticeEmail) ?? clean(p.email),
        renewalNoticeDays: c.autoRenewal ? clean(c.renewalNoticeDays) : '-',
        signingModeRu: SIGNING_MODE[c.signingChannel ?? '']?.ru ?? null,
        signingModeEn: SIGNING_MODE[c.signingChannel ?? '']?.en ?? null,
        autoRenewalRu: c.autoRenewal ? 'Да' : 'Нет',
        autoRenewalEn: c.autoRenewal ? 'Yes' : 'No',
    };
}

const ORIGIN: Record<string, Record<DocumentLanguage, string>> = {
    'own-form': { ru: 'форма продавца', en: 'our form' },
    'client-form': { ru: 'форма клиента', en: 'client form' },
};

const MEASURE: Record<string, Record<DocumentLanguage, string>> = {
    volume: { ru: 'объём', en: 'volume' },
    amount: { ru: 'сумма', en: 'amount' },
    weight: { ru: 'вес', en: 'weight' },
};

function commitmentRows(items: FormCommitment[], lang: DocumentLanguage): string[][] {
    return items.map(({ row, scopeName }) => [
        row.number,
        MEASURE[row.kind]?.[lang] ?? row.kind,
        row.scope === 'contract'
            ? '-'
            : (scopeName ?? row.brandManufacturerId ?? row.productCategoryId ?? ''),
        row.target,
        [row.validFrom, row.validTo]
            .map(d => formatDocumentDate(d, lang))
            .filter(Boolean)
            .join(' - ') || '-',
    ]);
}

const show = (v: unknown, lang: DocumentLanguage): string =>
    v === null || v === undefined ? '-' : (formatDocumentDate(String(v), lang) ?? '-');

export function changeRows(a: ContractAmendment, lang: DocumentLanguage = 'ru'): string[][] {
    const keys = new Set([...Object.keys(a.beforeValues), ...Object.keys(a.afterValues)]);
    return [...keys]
        .filter(k => JSON.stringify(a.beforeValues[k]) !== JSON.stringify(a.afterValues[k]))
        .sort()
        .map(k => [k, show(a.beforeValues[k], lang), show(a.afterValues[k], lang)]);
}

const declaredOnly = (kind: ContractFormKind, values: Values): Values =>
    Object.fromEntries(
        Object.entries(values).filter(([code]) =>
            CONTRACT_FORM_PLACEHOLDERS[kind].some(p => p.code === code),
        ),
    );

export function contractFormValues(
    kind: ContractFormKind,
    s: ContractFormSource,
    lang: DocumentLanguage = 'ru',
): Values {
    const values = commonValues(s, lang);
    switch (kind) {
        case CONTRACT_FRAMEWORK_KIND:
            return { ...values, ...frameworkValues(s.contract, s.counterparty, lang) };
        case CONTRACT_DEFERRED_PAYMENT_KIND:
            return { ...values, paymentDelayDays: clean(s.contract.paymentDelayDays) };
        case CONTRACT_COMMITMENT_ANNEX_KIND:
            return { ...values, commitmentRows: { rows: commitmentRows(s.commitments, lang) } };
        case CONTRACT_EQUIPMENT_ANNEX_KIND:
            return {
                ...declaredOnly(kind, values),
                ...equipmentAnnexValues(s.equipment, lang),
            };
        case CONTRACT_EQUIPMENT_SETTLEMENT_KIND:
            return {
                ...declaredOnly(kind, values),
                ...settlementActValues(s.settlement, lang),
            };
        case CONTRACT_REGISTRATION_SHEET_KIND: {
            const f = s.file;
            return {
                ...declaredOnly(kind, values),
                fileName: clean(f?.fileName),
                fileSha256: clean(f?.sha256),
                fileOrigin: f?.origin ? (ORIGIN[f.origin]?.[lang] ?? f.origin) : null,
                fileSignedOn: formatDocumentDate(clean(f?.signedOn), lang),
                fileConfirmedBy: clean(f?.confirmedBy),
                fileConfirmedOn: formatDocumentDate(
                    f?.confirmedAt?.toISOString().slice(0, 10),
                    lang,
                ),
            };
        }
        case CONTRACT_SUPPLEMENTARY_KIND: {
            const a = s.amendment;
            return {
                ...values,
                amendmentNumber: clean(a?.number),
                effectiveFrom: formatDocumentDate(clean(a?.effectiveFrom), lang),
                reason: clean(a?.reason),
                changeRows: { rows: a ? changeRows(a, lang) : [] },
            };
        }
    }
}
