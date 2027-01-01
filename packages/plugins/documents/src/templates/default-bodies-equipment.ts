import {
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
} from '../contract-forms/contract-form-kinds';
import { page } from './default-bodies-layout';

const SIGN = '____________';

const RU = page(
    'Приложение № {{documentNumber}} от {{issueDate}}<br>к договору № {{contractNumber}} от {{contractDate}}',
    `<h3>Передача оборудования на условиях погашения оборотом по бренду</h3>
<p><b>1. Стороны.</b> {{organizationLegalName}} (далее — Поставщик) и {{counterpartyName}} (далее — Покупатель), заключившие договор № {{contractNumber}} от {{contractDate}} (далее — Договор), подписали настоящее Приложение о нижеследующем.</p>
<p><b>2. Оборудование.</b> Поставщик передаёт Покупателю, а Покупатель принимает следующее оборудование: {{equipmentDescription}}. Стоимость оборудования составляет {{equipmentValue}} {{currency}} (далее — Стоимость).</p>
<p><b>3. Порядок погашения.</b> Стоимость погашается не денежными платежами по графику, а закупками Покупателем продукции бренда {{brandName}} по Договору. Часть Стоимости, равная {{writeOffPercent}} % от оборота Покупателя по этому бренду, списывается в счёт погашения. График платежей по оборудованию не устанавливается.</p>
<p><b>4. Срок.</b> Срок погашения — с {{termStart}} по {{termEnd}} включительно.</p>
<p><b>5. Недопогашенная часть.</b> Недопогашенная часть Стоимости на дату окончания срока ({{shortfall}} {{currency}}) урегулируется Актом урегулирования по оборудованию, подписываемым сторонами, в котором стороны выбирают одно из: списание недопогашенной части; перенос недопогашенной части в новое приложение к Договору на оборудование, стоимость которого равна недопогашенной части и которое содержит ссылку на настоящее Приложение № {{documentNumber}}; возврат оборудования Поставщику. Настоящее Приложение считается урегулированным с даты подписания Акта.</p>
<p><b>6. Прочее.</b> Приложение является неотъемлемой частью Договора. В остальном действуют условия Договора.</p>
<p><b>7. Подписи сторон.</b></p>
<p>Поставщик: ${SIGN} / {{organizationSignerName}} /<br>Покупатель: ${SIGN} / {{signerName}} /</p>`,
);

const EN = page(
    'Annex No. {{documentNumber}} dated {{issueDate}}<br>to Contract No. {{contractNumber}} dated {{contractDate}}',
    `<h3>Transfer of equipment repaid by turnover of a brand</h3>
<p><b>1. Parties.</b> {{organizationLegalName}} (the Supplier) and {{counterpartyName}} (the Buyer), parties to Contract No. {{contractNumber}} dated {{contractDate}} (the Contract), sign this Annex as follows.</p>
<p><b>2. Equipment.</b> The Supplier transfers and the Buyer accepts the following equipment: {{equipmentDescription}}. The value of the equipment is {{equipmentValue}} {{currency}} (the Value).</p>
<p><b>3. Repayment.</b> The Value is repaid not by scheduled cash payments but by the Buyer's purchases of the products of the brand {{brandName}} under the Contract. The part of the Value equal to {{writeOffPercent}} % of the Buyer's turnover in that brand is written off against the Value. No payment schedule is set for the equipment.</p>
<p><b>4. Term.</b> The repayment term runs from {{termStart}} to {{termEnd}} inclusive.</p>
<p><b>5. Unrepaid part.</b> The part of the Value unrepaid at the end of the term ({{shortfall}} {{currency}}) is settled by an Equipment Settlement Act signed by the parties, in which they choose one of: a write-off of the unrepaid part; a carry-over of the unrepaid part into a new annex to the Contract for equipment whose value equals the unrepaid part and which refers to this Annex No. {{documentNumber}}; a return of the equipment to the Supplier. This Annex is settled from the date the Act is signed.</p>
<p><b>6. General.</b> This Annex is an integral part of the Contract. In all other respects the Contract applies.</p>
<p><b>7. Signatures.</b></p>
<p>Supplier: ${SIGN} / {{organizationSignerName}} /<br>Buyer: ${SIGN} / {{signerName}} /</p>`,
);

const ACT_RU = page(
    'Акт урегулирования по оборудованию № {{documentNumber}} от {{issueDate}}<br>к Приложению № {{annexNumber}} от {{annexDate}} к договору № {{contractNumber}} от {{contractDate}}',
    `<p><b>1. Стороны.</b> {{organizationLegalName}} (далее — Поставщик) и {{counterpartyName}} (далее — Покупатель) подписали настоящий Акт о нижеследующем.</p>
<p><b>2. Итоги срока.</b> Срок погашения по Приложению № {{annexNumber}} истёк {{termEnd}}. Стоимость оборудования — {{equipmentValue}} {{currency}}, погашено — {{repaid}} {{currency}}, недопогашенная часть — {{shortfall}} {{currency}}.</p>
<p><b>3. Решение сторон.</b> Стороны согласовали следующее урегулирование недопогашенной части: {{outcomeText}}</p>
<p><b>4. Прочее.</b> С даты подписания настоящего Акта Приложение № {{annexNumber}} считается урегулированным. Акт является неотъемлемой частью Договора.</p>
<p><b>5. Подписи сторон.</b></p>
<p>Поставщик: ${SIGN} / {{organizationSignerName}} /<br>Покупатель: ${SIGN} / {{signerName}} /</p>`,
);

const ACT_EN = page(
    'Equipment Settlement Act No. {{documentNumber}} dated {{issueDate}}<br>to Annex No. {{annexNumber}} dated {{annexDate}} to Contract No. {{contractNumber}} dated {{contractDate}}',
    `<p><b>1. Parties.</b> {{organizationLegalName}} (the Supplier) and {{counterpartyName}} (the Buyer) sign this Act as follows.</p>
<p><b>2. Result of the term.</b> The repayment term under Annex No. {{annexNumber}} ended on {{termEnd}}. The value of the equipment is {{equipmentValue}} {{currency}}, repaid {{repaid}} {{currency}}, unrepaid part {{shortfall}} {{currency}}.</p>
<p><b>3. Decision of the parties.</b> The parties agree on the following settlement of the unrepaid part: {{outcomeText}}</p>
<p><b>4. General.</b> From the date this Act is signed, Annex No. {{annexNumber}} is settled. The Act is an integral part of the Contract.</p>
<p><b>5. Signatures.</b></p>
<p>Supplier: ${SIGN} / {{organizationSignerName}} /<br>Buyer: ${SIGN} / {{signerName}} /</p>`,
);

export const EQUIPMENT_DEFAULT_BODIES = {
    [CONTRACT_EQUIPMENT_ANNEX_KIND]: { ru: RU, en: EN },
    [CONTRACT_EQUIPMENT_SETTLEMENT_KIND]: { ru: ACT_RU, en: ACT_EN },
};
