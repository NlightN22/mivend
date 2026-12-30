import type { RebateDocumentValue } from '@mivend/plugin-rebate';
import type { Contract, ContractAmendment, ContractCommitment } from '@mivend/plugin-counterparty';

import type { OrganizationSignatory } from '../entities/organization-requisites.entity';
import { headSigner } from './organization-signer';
import {
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_DEFERRED_PAYMENT_KIND,
    CONTRACT_FRAMEWORK_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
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

export interface ContractFormSource {
    contract: Contract;
    counterparty: FormParty;
    organization: FormOrganization | null;
    commitments: FormCommitment[];
    amendment: ContractAmendment | null;
    priceTypeName?: string | null;
    number: string;
    issueDate: string;
}

type Values = Record<string, RebateDocumentValue>;

const clean = (v: string | number | null | undefined): string | null =>
    v === null || v === undefined || v === '' ? null : String(v);

function commonValues(s: ContractFormSource): Values {
    const { contract: c, organization: o, counterparty: p } = s;
    const head = headSigner({
        signatories: o?.signatories ?? null,
        signatoryName: o?.signatoryName ?? null,
        signatoryTitle: o?.signatoryTitle ?? null,
    });
    return {
        documentNumber: s.number,
        issueDate: s.issueDate,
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
        contractDate: clean(c.contractDate),
        validFrom: clean(c.validFrom) ?? clean(c.contractDate),
        validTo: clean(c.validTo),
        currency: clean(c.currency),
        priceTypeName: clean(s.priceTypeName),
    };
}

const SIGNING_MODE: Record<string, { ru: string; en: string }> = {
    paper: { ru: 'на бумаге', en: 'on paper' },
    portal: { ru: 'в личном кабинете', en: 'in the client portal' },
};

function frameworkValues(c: Contract, p: FormParty): Values {
    return {
        signerName: clean(c.signerName),
        signerBasis: clean(c.signerBasis),
        signedOn: clean(c.signedOn),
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

const MEASURE: Record<string, string> = { volume: 'volume', amount: 'amount', weight: 'weight' };

function commitmentRows(items: FormCommitment[]): string[][] {
    return items.map(({ row, scopeName }) => [
        row.number,
        MEASURE[row.kind] ?? row.kind,
        row.scope === 'contract'
            ? '-'
            : (scopeName ?? row.brandManufacturerId ?? row.productCategoryId ?? ''),
        row.target,
        [row.validFrom, row.validTo].filter(Boolean).join(' - ') || '-',
    ]);
}

const show = (v: unknown): string => (v === null || v === undefined ? '-' : String(v));

export function changeRows(a: ContractAmendment): string[][] {
    const keys = new Set([...Object.keys(a.beforeValues), ...Object.keys(a.afterValues)]);
    return [...keys]
        .filter(k => JSON.stringify(a.beforeValues[k]) !== JSON.stringify(a.afterValues[k]))
        .sort()
        .map(k => [k, show(a.beforeValues[k]), show(a.afterValues[k])]);
}

export function contractFormValues(kind: ContractFormKind, s: ContractFormSource): Values {
    const values = commonValues(s);
    switch (kind) {
        case CONTRACT_FRAMEWORK_KIND:
            return { ...values, ...frameworkValues(s.contract, s.counterparty) };
        case CONTRACT_DEFERRED_PAYMENT_KIND:
            return { ...values, paymentDelayDays: clean(s.contract.paymentDelayDays) };
        case CONTRACT_COMMITMENT_ANNEX_KIND:
            return { ...values, commitmentRows: { rows: commitmentRows(s.commitments) } };
        case CONTRACT_SUPPLEMENTARY_KIND: {
            const a = s.amendment;
            return {
                ...values,
                amendmentNumber: clean(a?.number),
                effectiveFrom: clean(a?.effectiveFrom),
                reason: clean(a?.reason),
                changeRows: { rows: a ? changeRows(a) : [] },
            };
        }
    }
}
