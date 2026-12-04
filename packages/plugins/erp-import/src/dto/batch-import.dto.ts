import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';
import {
    ProductRecordDto,
    CrossReferenceRecordDto,
    PriceRecordDto,
    PriceTypeRecordDto,
    StockRecordDto,
    CustomerRecordDto,
    CounterpartyRecordDto,
    CustomerCounterpartyRecordDto,
    TradingPointRecordDto,
    CategoryRecordDto,
    DiscountRuleRecordDto,
    CounterpartyDiscountRuleRecordDto,
    DocumentRecordDto,
    OrganizationRequisitesRecordDto,
    DepartmentRecordDto,
    PositionRecordDto,
    BranchRecordDto,
    DepartmentBranchRecordDto,
    EmployeeRecordDto,
    ErpUserRecordDto,
    ApprovedReservationTermRecordDto,
    WarehouseRecordDto,
    ContractRecordDto,
    OrderStatusRecordDto,
    StockOrganizationRecordDto,
    RetroBonusSetupRecordDto,
    DiscountGrantRecordDto,
    CreditTermExtensionRecordDto,
    StorageLocationRecordDto,
    ManufacturerRecordDto,
    SettlementDocumentRecordDto,
    SettlementBalanceRecordDto,
    SettlementDocumentTypeRecordDto,
} from './records';

const RECORD_TYPE_DTOS = [
    ProductRecordDto,
    PriceRecordDto,
    PriceTypeRecordDto,
    StockRecordDto,
    CustomerRecordDto,
    CounterpartyRecordDto,
    CustomerCounterpartyRecordDto,
    TradingPointRecordDto,
    CategoryRecordDto,
    CrossReferenceRecordDto,
    DiscountRuleRecordDto,
    CounterpartyDiscountRuleRecordDto,
    DocumentRecordDto,
    OrganizationRequisitesRecordDto,
    DepartmentRecordDto,
    PositionRecordDto,
    BranchRecordDto,
    DepartmentBranchRecordDto,
    EmployeeRecordDto,
    ErpUserRecordDto,
    ApprovedReservationTermRecordDto,
    WarehouseRecordDto,
    ContractRecordDto,
    OrderStatusRecordDto,
    StockOrganizationRecordDto,
    RetroBonusSetupRecordDto,
    DiscountGrantRecordDto,
    CreditTermExtensionRecordDto,
    StorageLocationRecordDto,
    ManufacturerRecordDto,
    SettlementDocumentRecordDto,
    SettlementBalanceRecordDto,
    SettlementDocumentTypeRecordDto,
] as const;

// Must stay in sync with ImportRecord (../types.ts) and ErpImportService.processRecord's switch.
// Exported so contract tests can fail on drift between the three.
export const TYPE_TO_SCHEMA: Record<string, (typeof RECORD_TYPE_DTOS)[number]> = {
    product: ProductRecordDto,
    price: PriceRecordDto,
    priceType: PriceTypeRecordDto,
    stock: StockRecordDto,
    customer: CustomerRecordDto,
    counterparty: CounterpartyRecordDto,
    customerCounterparty: CustomerCounterpartyRecordDto,
    tradingPoint: TradingPointRecordDto,
    category: CategoryRecordDto,
    crossReference: CrossReferenceRecordDto,
    discountRule: DiscountRuleRecordDto,
    counterpartyDiscountRule: CounterpartyDiscountRuleRecordDto,
    document: DocumentRecordDto,
    organizationRequisites: OrganizationRequisitesRecordDto,
    department: DepartmentRecordDto,
    position: PositionRecordDto,
    branch: BranchRecordDto,
    departmentBranch: DepartmentBranchRecordDto,
    employee: EmployeeRecordDto,
    erpUser: ErpUserRecordDto,
    approvedReservationTerm: ApprovedReservationTermRecordDto,
    warehouse: WarehouseRecordDto,
    contract: ContractRecordDto,
    orderStatus: OrderStatusRecordDto,
    stockOrganization: StockOrganizationRecordDto,
    retroBonusSetup: RetroBonusSetupRecordDto,
    discountGrant: DiscountGrantRecordDto,
    creditTermExtension: CreditTermExtensionRecordDto,
    storageLocation: StorageLocationRecordDto,
    manufacturer: ManufacturerRecordDto,
    settlementDocument: SettlementDocumentRecordDto,
    settlementBalance: SettlementBalanceRecordDto,
    settlementDocumentType: SettlementDocumentTypeRecordDto,
};

@ApiExtraModels(...RECORD_TYPE_DTOS)
export class ImportRecordDto {
    @ApiProperty({
        description: `One of: ${Object.keys(TYPE_TO_SCHEMA).join(', ')}. Determines which shape "data" must match — see the discriminator mapping below.`,
        enum: Object.keys(TYPE_TO_SCHEMA),
        example: 'price',
    })
    type!: string;

    @ApiProperty({
        description:
            "Payload matching the shape for this record's type (see the \"type\" field's enum and this schema's discriminator mapping).",
        oneOf: RECORD_TYPE_DTOS.map(dto => ({ $ref: getSchemaPath(dto) })),
        discriminator: {
            propertyName: 'type',
            mapping: Object.fromEntries(
                Object.entries(TYPE_TO_SCHEMA).map(([type, dto]) => [type, getSchemaPath(dto)]),
            ),
        },
    })
    data!: Record<string, unknown>;
}

export class BatchImportRequestDto {
    @ApiProperty({
        description:
            'Idempotency key. Submitting the same exchangeId twice returns the original ' +
            'result without reprocessing.',
        example: 'sync-2026-07-05-001',
    })
    exchangeId!: string;

    @ApiProperty({ type: [ImportRecordDto] })
    records!: ImportRecordDto[];
}
