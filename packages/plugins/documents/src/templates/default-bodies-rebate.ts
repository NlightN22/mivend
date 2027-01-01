import {
    REBATE_ACCRUAL_REPORT_KIND,
    REBATE_AGREEMENT_ANNEX_KIND,
    REBATE_AGREEMENT_SUPPLEMENT_KIND,
    SPECIAL_TERMS_COMMITMENT_FORM_KIND,
} from '@mivend/plugin-rebate';

import { grid, page, pairs } from './default-bodies-layout';

const PARTIES_RU = pairs([
    [
        'Организация',
        '{{organizationLegalName}}, ИНН {{organizationTaxId}}, {{organizationAddress}}',
    ],
    ['Партнёр', '{{partnerName}}, ИНН {{partnerTaxId}}'],
]);
const PARTIES_EN = pairs([
    [
        'Organization',
        '{{organizationLegalName}}, tax id {{organizationTaxId}}, {{organizationAddress}}',
    ],
    ['Partner', '{{partnerName}}, tax id {{partnerTaxId}}'],
]);

const SUPPLEMENT_RU = page(
    'Дополнение к соглашению о вознаграждении № {{agreementNumber}}',
    `<p>Дата соглашения: {{agreementDate}}. Период: с {{periodFrom}} по {{periodTo}}. Валюта: {{currency}}.</p>
${PARTIES_RU}
<p>Расчёт: {{settlementIntervalRu}}. {{scaleMethodTextRu}}</p>
${grid(['Порог', 'Процент'], 'rateScaleRows')}`,
);
const SUPPLEMENT_EN = page(
    'Supplement to the rebate agreement No. {{agreementNumber}}',
    `<p>Agreement date: {{agreementDate}}. Period: {{periodFrom}} to {{periodTo}}. Currency: {{currency}}.</p>
${PARTIES_EN}
<p>Settlement: {{settlementIntervalEn}}. {{scaleMethodTextEn}}</p>
${grid(['Threshold', 'Percent'], 'rateScaleRows')}`,
);

const ANNEX_RU = page(
    'Приложение № {{documentNumber}} к соглашению № {{agreementNumber}}: параметры начисления',
    `<p>Версия соглашения: {{agreementVersion}}. Дата: {{agreementDate}}. Период: с {{periodFrom}} по {{periodTo}}. Валюта: {{currency}}.</p>
${PARTIES_RU}
<p>Правило начисления: {{accrualRuleTextRu}}</p>
<p>Применение шкалы: {{scaleMethodTextRu}}</p>
<p>Товары: {{goodsTextRu}}</p>
<p>Контрагенты: {{counterpartiesTextRu}}</p>
<p>Предел выплаты: {{payoutLimitTextRu}}</p>
${grid(['Порог', 'Процент'], 'rateScaleRows')}`,
);
const ANNEX_EN = page(
    'Annex No. {{documentNumber}} to agreement No. {{agreementNumber}}: accrual parameters',
    `<p>Agreement version: {{agreementVersion}}. Date: {{agreementDate}}. Period: {{periodFrom}} to {{periodTo}}. Currency: {{currency}}.</p>
${PARTIES_EN}
<p>Accrual rule: {{accrualRuleTextEn}}</p>
<p>How the scale applies: {{scaleMethodTextEn}}</p>
<p>Goods: {{goodsTextEn}}</p>
<p>Counterparties: {{counterpartiesTextEn}}</p>
<p>Payout limit: {{payoutLimitTextEn}}</p>
${grid(['Threshold', 'Percent'], 'rateScaleRows')}`,
);

const REPORT_RU = page(
    'Отчёт о начислении вознаграждения № {{documentNumber}} за {{reportMonth}}',
    `<p>Соглашение № {{agreementNumber}}, период с {{periodFrom}} по {{periodTo}}. Валюта: {{currency}}. Данные на {{dataDate}}.</p>
${PARTIES_RU}
<p>Начислено за месяц: {{accruedInMonth}}. Начислено с начала периода: {{accruedToDate}}.</p>
${grid(['Даты', 'Учтённые продажи', 'Килограммы', 'Процент', 'Начислено'], 'accrualRows')}`,
);
const REPORT_EN = page(
    'Rebate accrual report No. {{documentNumber}} for {{reportMonth}}',
    `<p>Agreement No. {{agreementNumber}}, period {{periodFrom}} to {{periodTo}}. Currency: {{currency}}. Data as of {{dataDate}}.</p>
${PARTIES_EN}
<p>Accrued in the month: {{accruedInMonth}}. Accrued since the start of the period: {{accruedToDate}}.</p>
${grid(['Dates', 'Sales counted', 'Kilograms', 'Percent', 'Accrued'], 'accrualRows')}`,
);

const FORM_RU = page(
    'Форма обязательства № {{documentNumber}}: {{termsTitle}}',
    `<p>Дата печати: {{issueDate}}. Период: с {{periodFrom}} по {{periodTo}}. Договор № {{contractNumber}}.</p>
${pairs([
    [
        'Организация',
        '{{organizationLegalName}}, ИНН {{organizationTaxId}}, {{organizationAddress}}',
    ],
    ['Партнёр', '{{partnerName}}, ИНН {{partnerTaxId}}'],
    ['Контрагенты', '{{counterpartiesText}}'],
    ['Товары', '{{goodsTextRu}}'],
    ['Условие', '{{benefitTextRu}}'],
    ['Обязательство № {{commitmentNumber}}', '{{commitmentGoalTextRu}}'],
    ['Если не выполнено', '{{consequenceTextRu}}'],
])}`,
);
const FORM_EN = page(
    'Commitment form No. {{documentNumber}}: {{termsTitle}}',
    `<p>Printed on: {{issueDate}}. Period: {{periodFrom}} to {{periodTo}}. Contract No. {{contractNumber}}.</p>
${pairs([
    [
        'Organization',
        '{{organizationLegalName}}, tax id {{organizationTaxId}}, {{organizationAddress}}',
    ],
    ['Partner', '{{partnerName}}, tax id {{partnerTaxId}}'],
    ['Counterparties', '{{counterpartiesText}}'],
    ['Goods', '{{goodsTextEn}}'],
    ['Benefit', '{{benefitTextEn}}'],
    ['Commitment No. {{commitmentNumber}}', '{{commitmentGoalTextEn}}'],
    ['If not met', '{{consequenceTextEn}}'],
])}`,
);

export const REBATE_DEFAULT_BODIES = {
    [REBATE_AGREEMENT_SUPPLEMENT_KIND]: { ru: SUPPLEMENT_RU, en: SUPPLEMENT_EN },
    [REBATE_AGREEMENT_ANNEX_KIND]: { ru: ANNEX_RU, en: ANNEX_EN },
    [REBATE_ACCRUAL_REPORT_KIND]: { ru: REPORT_RU, en: REPORT_EN },
    [SPECIAL_TERMS_COMMITMENT_FORM_KIND]: { ru: FORM_RU, en: FORM_EN },
};
