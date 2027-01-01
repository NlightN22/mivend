import {
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_DEFERRED_PAYMENT_KIND,
    CONTRACT_FRAMEWORK_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
} from '../contract-forms/contract-form-kinds';
import { grid, page, pairs } from './default-bodies-layout';

const PARTIES_RU = pairs([
    ['Продавец', '{{organizationLegalName}}, ИНН {{organizationTaxId}}, {{organizationAddress}}'],
    ['Покупатель', '{{counterpartyName}}, ИНН {{counterpartyTaxId}}, {{counterpartyAddress}}'],
]);
const PARTIES_EN = pairs([
    ['Seller', '{{organizationLegalName}}, tax id {{organizationTaxId}}, {{organizationAddress}}'],
    ['Buyer', '{{counterpartyName}}, tax id {{counterpartyTaxId}}, {{counterpartyAddress}}'],
]);

const SIGNATURES_RU = pairs([
    [
        'От продавца',
        '{{organizationSignerPosition}} {{organizationSignerName}}, {{organizationSignerBasis}}',
    ],
    ['От покупателя', '{{signerName}}, {{signerBasis}}'],
]);
const SIGNATURES_EN = pairs([
    [
        'For the seller',
        '{{organizationSignerPosition}} {{organizationSignerName}}, {{organizationSignerBasis}}',
    ],
    ['For the buyer', '{{signerName}}, {{signerBasis}}'],
]);

const head = (ru: boolean): string =>
    ru
        ? '<p>Дата печати: {{issueDate}}. Договор № {{contractNumber}} от {{contractDate}}.</p>'
        : '<p>Printed on: {{issueDate}}. Contract No. {{contractNumber}} of {{contractDate}}.</p>';

const FRAMEWORK_RU = page(
    'Рамочный договор поставки № {{contractNumber}}',
    `${head(true)}\n${PARTIES_RU}
<p>Период действия: с {{validFrom}} по {{validTo}}. Валюта: {{currency}}. Тип цен: {{priceTypeName}}. Ставка НДС: {{vatRatePercent}}%.</p>
<p>Условия поставки: {{deliveryTerms}}. Автоматическое продление: {{autoRenewalRu}}; уведомление за {{renewalNoticeDays}} дн. на {{noticeEmail}}. Способ подписания: {{signingModeRu}}.</p>
<p>Договор подписан {{signedOn}}, редакция текста {{templateVersion}}.</p>
${SIGNATURES_RU}`,
);
const FRAMEWORK_EN = page(
    'Framework supply contract No. {{contractNumber}}',
    `${head(false)}\n${PARTIES_EN}
<p>Term: {{validFrom}} to {{validTo}}. Currency: {{currency}}. Price type: {{priceTypeName}}. VAT rate: {{vatRatePercent}}%.</p>
<p>Delivery terms: {{deliveryTerms}}. Automatic renewal: {{autoRenewalEn}}; notice {{renewalNoticeDays}} days ahead to {{noticeEmail}}. Signing mode: {{signingModeEn}}.</p>
<p>Signed on {{signedOn}}, text version {{templateVersion}}. The Russian text is binding.</p>
${SIGNATURES_EN}`,
);

const DEFERRED_RU = page(
    'Приложение № {{documentNumber}} к договору: условия отсрочки платежа',
    `${head(true)}\n${PARTIES_RU}
<p>Покупателю предоставляется отсрочка платежа {{paymentDelayDays}} дн. с даты отгрузки.</p>
${SIGNATURES_RU}`,
);
const DEFERRED_EN = page(
    'Annex No. {{documentNumber}} to the contract: deferred payment terms',
    `${head(false)}\n${PARTIES_EN}
<p>The buyer is granted a payment deferral of {{paymentDelayDays}} days from the shipment date.</p>
${SIGNATURES_EN}`,
);

const COMMITMENT_RU = page(
    'Приложение № {{documentNumber}} к договору: обязательства по закупкам',
    `${head(true)}\n${PARTIES_RU}
${grid(['№', 'Показатель', 'Охват', 'Цель', 'Период'], 'commitmentRows')}
${SIGNATURES_RU}`,
);
const COMMITMENT_EN = page(
    'Annex No. {{documentNumber}} to the contract: purchase commitments',
    `${head(false)}\n${PARTIES_EN}
${grid(['No.', 'Measure', 'Scope', 'Target', 'Period'], 'commitmentRows')}
${SIGNATURES_EN}`,
);

const SUPPLEMENTARY_RU = page(
    'Дополнительное соглашение № {{amendmentNumber}} к договору № {{contractNumber}}',
    `${head(true)}\n${PARTIES_RU}
<p>Изменения вступают в силу с {{effectiveFrom}}. Причина: {{reason}}.</p>
${grid(['Условие', 'Было', 'Стало'], 'changeRows')}
${SIGNATURES_RU}`,
);
const SUPPLEMENTARY_EN = page(
    'Supplementary agreement No. {{amendmentNumber}} to contract No. {{contractNumber}}',
    `${head(false)}\n${PARTIES_EN}
<p>The changes take effect on {{effectiveFrom}}. Reason: {{reason}}.</p>
${grid(['Term', 'Before', 'After'], 'changeRows')}
${SIGNATURES_EN}`,
);

export const CONTRACT_DEFAULT_BODIES = {
    [CONTRACT_FRAMEWORK_KIND]: { ru: FRAMEWORK_RU, en: FRAMEWORK_EN },
    [CONTRACT_DEFERRED_PAYMENT_KIND]: { ru: DEFERRED_RU, en: DEFERRED_EN },
    [CONTRACT_COMMITMENT_ANNEX_KIND]: { ru: COMMITMENT_RU, en: COMMITMENT_EN },
    [CONTRACT_SUPPLEMENTARY_KIND]: { ru: SUPPLEMENTARY_RU, en: SUPPLEMENTARY_EN },
};
