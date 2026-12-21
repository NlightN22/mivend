import { CategoryStreamHandler } from './handlers/category.handler';
import { PriceStreamHandler } from './handlers/price.handler';
import { PriceTypeStreamHandler } from './handlers/price-type.handler';
import { ProductStreamHandler } from './handlers/product.handler';
import { StockStreamHandler } from './handlers/stock.handler';
import { WarehouseStreamHandler } from './handlers/warehouse.handler';
import { OrganizationStreamHandler } from './handlers/organization.handler';
import { DepartmentStreamHandler } from './handlers/department.handler';
import { EmployeeManagerStreamHandler } from './handlers/employee-manager.handler';
import { PositionStreamHandler } from './handlers/position.handler';
import { CounterpartyStreamHandler } from './handlers/counterparty.handler';
import { CounterpartyCreditBalanceStreamHandler } from './handlers/counterparty-credit-balance.handler';
import { StockOrganizationStreamHandler } from './handlers/stock-organization.handler';
import { StorageLocationStreamHandler } from './handlers/storage-location.handler';
import { UserStreamHandler } from './handlers/user.handler';
import { OrderRegistrationResultHandler } from './handlers/order-registration-result.handler';
import { OrderCancelResultHandler } from './handlers/order-cancel-result.handler';
import { OrderChangedStreamHandler } from './handlers/order-changed.handler';
import { PromoRuleStreamHandler } from './handlers/promo-rule.handler';
import { DiscountSetupStreamHandler } from './handlers/discount-setup.handler';
import { GrantedDiscountStreamHandler } from './handlers/granted-discount.handler';
import { RetroBonusSetupStreamHandler } from './handlers/retro-bonus-setup.handler';
import { GrantedRetroBonusStreamHandler } from './handlers/granted-retro-bonus.handler';
import { VatRateStreamHandler } from './handlers/vat-rate.handler';
import { PointOfSaleStreamHandler } from './handlers/point-of-sale.handler';
import { ContractStreamHandler } from './handlers/contract.handler';
import { UnitStreamHandler } from './handlers/unit.handler';
import { ManufacturerStreamHandler } from './handlers/manufacturer.handler';
import { RegionStreamHandler } from './handlers/region.handler';
import { CounterpartyContactStreamHandler } from './handlers/counterparty-contact.handler';
import { CounterpartyGroupStreamHandler } from './handlers/counterparty-group.handler';
import { PointOfSaleTypeStreamHandler } from './handlers/point-of-sale-type.handler';
import { ProductGroupStreamHandler } from './handlers/product-group.handler';
import { SettingStreamHandler } from './handlers/setting.handler';
import { LegalFormStreamHandler } from './handlers/legal-form.handler';
import { BankStreamHandler } from './handlers/bank.handler';
import { BankAccountStreamHandler } from './handlers/bank-account.handler';
import { ProductPhotoStreamHandler } from './handlers/product-photo.handler';
import { ContractFileStreamHandler } from './handlers/contract-file.handler';
import { SettlementDocumentStreamHandler } from './handlers/settlement-document.handler';
import { SettlementDocumentTypeStreamHandler } from './handlers/settlement-document-type.handler';
import { OrderStatusStreamHandler } from './handlers/order-status.handler';
import { SettlementBalanceStreamHandler } from './handlers/settlement-balance.handler';
import { CustomerClaimStreamHandler } from './handlers/customer-claim.handler';
import { OrderChangeResultStreamHandler } from './handlers/order-change-result.handler';
import { OrderCorrectionStreamHandler } from './handlers/order-correction.handler';
import { SalesDocumentStreamHandler } from './handlers/sales-document.handler';
import { SalesCorrectionStreamHandler } from './handlers/sales-correction.handler';
import { OrderStateStreamHandler } from './handlers/order-state.handler';
import { CurrencyStreamHandler } from './handlers/currency.handler';
import { ContactInfoStreamHandler } from './handlers/contact-info.handler';
import { ObjectPropertyStreamHandler } from './handlers/object-property.handler';
import {
    MultiplePropertyValueStreamHandler,
    ObjectPropertyValueStreamHandler,
} from './handlers/object-property-value.handler';
import { RebateSettlementHandler } from './handlers/rebate-settlement.handler';
import { PropertyValuesStreamHandler } from './handlers/property-values.handler';

import { IndividualStreamHandler } from './handlers/individual.handler';
import { ContactPersonStreamHandler } from './handlers/contact-person.handler';
import { PersonalContactStreamHandler } from './handlers/personal-contact.handler';

// One provider per inbound stream; IntegrationInboxProcessorService maps stream -> handler.
export const STREAM_HANDLERS = [
    CategoryStreamHandler,
    PriceStreamHandler,
    PriceTypeStreamHandler,
    ProductStreamHandler,
    StockStreamHandler,
    WarehouseStreamHandler,
    OrganizationStreamHandler,
    DepartmentStreamHandler,
    PositionStreamHandler,
    CounterpartyStreamHandler,
    CounterpartyCreditBalanceStreamHandler,
    StorageLocationStreamHandler,
    StockOrganizationStreamHandler,
    UserStreamHandler,
    OrderRegistrationResultHandler,
    OrderChangedStreamHandler,
    OrderCancelResultHandler,
    PromoRuleStreamHandler,
    DiscountSetupStreamHandler,
    GrantedDiscountStreamHandler,
    RetroBonusSetupStreamHandler,
    GrantedRetroBonusStreamHandler,
    VatRateStreamHandler,
    PointOfSaleStreamHandler,
    ContractStreamHandler,
    UnitStreamHandler,
    ManufacturerStreamHandler,
    RegionStreamHandler,
    CounterpartyContactStreamHandler,
    IndividualStreamHandler,
    ContactPersonStreamHandler,
    PersonalContactStreamHandler,
    CounterpartyGroupStreamHandler,
    EmployeeManagerStreamHandler,
    PointOfSaleTypeStreamHandler,
    ProductGroupStreamHandler,
    SettingStreamHandler,
    LegalFormStreamHandler,
    BankStreamHandler,
    BankAccountStreamHandler,
    ProductPhotoStreamHandler,
    SettlementDocumentStreamHandler,
    SettlementBalanceStreamHandler,
    SettlementDocumentTypeStreamHandler,
    OrderStatusStreamHandler,
    CustomerClaimStreamHandler,
    SalesCorrectionStreamHandler,
    SalesDocumentStreamHandler,
    OrderCorrectionStreamHandler,
    OrderChangeResultStreamHandler,
    OrderStateStreamHandler,
    CurrencyStreamHandler,
    ContactInfoStreamHandler,
    PropertyValuesStreamHandler,
    ObjectPropertyStreamHandler,
    ObjectPropertyValueStreamHandler,
    MultiplePropertyValueStreamHandler,
    RebateSettlementHandler,
    ContractFileStreamHandler,
];
