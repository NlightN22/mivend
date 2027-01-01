import { CONTRACT_REGISTRATION_SHEET_KIND } from '../contract-forms/contract-form-kinds';
import { CONTRACT_DEFAULT_BODIES } from './default-bodies-contracts';
import { EQUIPMENT_DEFAULT_BODIES } from './default-bodies-equipment';
import { page, pairs } from './default-bodies-layout';
import { REBATE_DEFAULT_BODIES } from './default-bodies-rebate';
import type { TemplateLanguage } from './template-language';

const SHEET_RU = page(
    'Лист регистрации подписанного файла договора № {{documentNumber}}',
    `<p>Дата выпуска: {{issueDate}}</p>
${pairs([
    ['Договор', '№ {{contractNumber}} от {{contractDate}}'],
    ['Продавец', '{{organizationLegalName}}, ИНН {{organizationTaxId}}'],
    ['Покупатель', '{{counterpartyName}}, ИНН {{counterpartyTaxId}}'],
    ['Файл', '{{fileName}}'],
    ['Отпечаток SHA-256', '<code>{{fileSha256}}</code>'],
    ['Форма, на которой подписан файл', '{{fileOrigin}}'],
    ['Дата подписания', '{{fileSignedOn}}'],
    ['Подпись подтвердил', '{{fileConfirmedBy}}, {{fileConfirmedOn}}'],
])}
<p>Лист подтверждает, что получен файл с указанным отпечатком и подпись на нём проверена сотрудником продавца.</p>`,
);

const SHEET_EN = page(
    'Registration sheet of a signed contract file No. {{documentNumber}}',
    `<p>Issued on: {{issueDate}}</p>
${pairs([
    ['Contract', 'No. {{contractNumber}} of {{contractDate}}'],
    ['Seller', '{{organizationLegalName}}, tax id {{organizationTaxId}}'],
    ['Buyer', '{{counterpartyName}}, tax id {{counterpartyTaxId}}'],
    ['File', '{{fileName}}'],
    ['SHA-256 fingerprint', '<code>{{fileSha256}}</code>'],
    ['Form the file was signed on', '{{fileOrigin}}'],
    ['Signing date', '{{fileSignedOn}}'],
    ['Signature confirmed by', '{{fileConfirmedBy}}, {{fileConfirmedOn}}'],
])}
<p>This sheet confirms that the file with the fingerprint above was received and that its signature was checked by a seller employee. The Russian text is binding.</p>`,
);

export type BodySource = 'default' | 'uploaded';

type Bodies = Record<string, Partial<Record<TemplateLanguage, string>>>;

// Used only while no uploaded body exists for the kind and language; an approved uploaded body overrides it.
const DEFAULT_BODIES: Bodies = {
    [CONTRACT_REGISTRATION_SHEET_KIND]: { ru: SHEET_RU, en: SHEET_EN },
    ...CONTRACT_DEFAULT_BODIES,
    ...EQUIPMENT_DEFAULT_BODIES,
    ...REBATE_DEFAULT_BODIES,
};

export function defaultBody(kind: string, language: TemplateLanguage): string | null {
    return DEFAULT_BODIES[kind]?.[language] ?? null;
}
