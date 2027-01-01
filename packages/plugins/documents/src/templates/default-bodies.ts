import { CONTRACT_REGISTRATION_SHEET_KIND } from '../contract-forms/contract-form-kinds';
import type { TemplateLanguage } from './template-language';

const STYLE =
    '<style>body{font-family:Arial,sans-serif;font-size:13px}td{padding:4px 8px;vertical-align:top}td:first-child{color:#555;width:38%}code{word-break:break-all}</style>';

const SHEET_RU = `<html><head><meta charset="utf-8">${STYLE}</head><body>
<h2>Лист регистрации подписанного файла договора № {{documentNumber}}</h2>
<p>Дата выпуска: {{issueDate}}</p>
<table>
<tr><td>Договор</td><td>№ {{contractNumber}} от {{contractDate}}</td></tr>
<tr><td>Продавец</td><td>{{organizationLegalName}}, ИНН {{organizationTaxId}}</td></tr>
<tr><td>Покупатель</td><td>{{counterpartyName}}, ИНН {{counterpartyTaxId}}</td></tr>
<tr><td>Файл</td><td>{{fileName}}</td></tr>
<tr><td>Отпечаток SHA-256</td><td><code>{{fileSha256}}</code></td></tr>
<tr><td>Форма, на которой подписан файл</td><td>{{fileOrigin}}</td></tr>
<tr><td>Дата подписания</td><td>{{fileSignedOn}}</td></tr>
<tr><td>Подпись подтвердил</td><td>{{fileConfirmedBy}}, {{fileConfirmedOn}}</td></tr>
</table>
<p>Лист подтверждает, что получен файл с указанным отпечатком и подпись на нём проверена сотрудником продавца.</p>
</body></html>`;

const SHEET_EN = `<html><head><meta charset="utf-8">${STYLE}</head><body>
<h2>Registration sheet of a signed contract file No. {{documentNumber}}</h2>
<p>Issued on: {{issueDate}}</p>
<table>
<tr><td>Contract</td><td>No. {{contractNumber}} of {{contractDate}}</td></tr>
<tr><td>Seller</td><td>{{organizationLegalName}}, tax id {{organizationTaxId}}</td></tr>
<tr><td>Buyer</td><td>{{counterpartyName}}, tax id {{counterpartyTaxId}}</td></tr>
<tr><td>File</td><td>{{fileName}}</td></tr>
<tr><td>SHA-256 fingerprint</td><td><code>{{fileSha256}}</code></td></tr>
<tr><td>Form the file was signed on</td><td>{{fileOrigin}}</td></tr>
<tr><td>Signing date</td><td>{{fileSignedOn}}</td></tr>
<tr><td>Signature confirmed by</td><td>{{fileConfirmedBy}}, {{fileConfirmedOn}}</td></tr>
</table>
<p>This sheet confirms that the file with the fingerprint above was received and that its signature was checked by a seller employee. The Russian text is binding.</p>
</body></html>`;

// Used only while no approved uploaded body exists for the kind and language; an uploaded approved body overrides it.
const DEFAULT_BODIES: Record<string, Partial<Record<TemplateLanguage, string>>> = {
    [CONTRACT_REGISTRATION_SHEET_KIND]: { ru: SHEET_RU, en: SHEET_EN },
};

export function defaultBody(kind: string, language: TemplateLanguage): string | null {
    return DEFAULT_BODIES[kind]?.[language] ?? null;
}
