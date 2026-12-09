import { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = {
    [_ in K]?: never;
};
export type Incremental<T> =
    | T
    | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
    ID: { input: string; output: string };
    String: { input: string; output: string };
    Boolean: { input: boolean; output: boolean };
    Int: { input: number; output: number };
    Float: { input: number; output: number };
    DateTime: { input: any; output: any };
    JSON: { input: any; output: any };
    Money: { input: any; output: any };
    Upload: { input: any; output: any };
};

export type ActingTicketStart = {
    expiresAt: Scalars['DateTime']['output'];
    storefrontUrl: Scalars['String']['output'];
    ticket: Scalars['String']['output'];
};

export type AddFulfillmentToOrderResult =
    | CreateFulfillmentError
    | EmptyOrderLineSelectionError
    | Fulfillment
    | FulfillmentStateTransitionError
    | InsufficientStockOnHandError
    | InvalidFulfillmentHandlerError
    | ItemsAlreadyFulfilledError;

export type AddItemInput = {
    customFields?: InputMaybe<OrderLineCustomFieldsInput>;
    productVariantId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type AddItemToDraftOrderInput = {
    customFields?: InputMaybe<OrderLineCustomFieldsInput>;
    productVariantId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type AddManualPaymentToOrderResult = ManualPaymentStateError | Order;

export type AddNoteToCustomerInput = {
    id: Scalars['ID']['input'];
    isPublic: Scalars['Boolean']['input'];
    note: Scalars['String']['input'];
};

export type AddNoteToOrderInput = {
    id: Scalars['ID']['input'];
    isPublic: Scalars['Boolean']['input'];
    note: Scalars['String']['input'];
};

export type Address = Node & {
    city: Maybe<Scalars['String']['output']>;
    company: Maybe<Scalars['String']['output']>;
    country: Country;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    defaultBillingAddress: Maybe<Scalars['Boolean']['output']>;
    defaultShippingAddress: Maybe<Scalars['Boolean']['output']>;
    fullName: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    phoneNumber: Maybe<Scalars['String']['output']>;
    postalCode: Maybe<Scalars['String']['output']>;
    province: Maybe<Scalars['String']['output']>;
    streetLine1: Scalars['String']['output'];
    streetLine2: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

export type AddressSuggestion = {
    address: Scalars['String']['output'];
    latitude: Maybe<Scalars['Float']['output']>;
    longitude: Maybe<Scalars['Float']['output']>;
};

export type AdjustDraftOrderLineInput = {
    customFields?: InputMaybe<OrderLineCustomFieldsInput>;
    orderLineId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type Adjustment = {
    adjustmentSource: Scalars['String']['output'];
    amount: Scalars['Money']['output'];
    data: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    type: AdjustmentType;
};

export type AdjustmentType = 'DISTRIBUTED_ORDER_PROMOTION' | 'OTHER' | 'PROMOTION';

export type Administrator = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<AdministratorCustomFields>;
    emailAddress: Scalars['String']['output'];
    firstName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    lastName: Scalars['String']['output'];
    positionName: Maybe<Scalars['String']['output']>;
    roleCodes: Array<Scalars['String']['output']>;
    roleSuggestion: Maybe<PositionRoleSuggestion>;
    updatedAt: Scalars['DateTime']['output'];
    user: User;
};

export type AdministratorCustomFields = {
    branchId: Maybe<Scalars['String']['output']>;
    departmentId: Maybe<Scalars['String']['output']>;
    erpId: Maybe<Scalars['String']['output']>;
    sourceAdministratorId: Maybe<Scalars['String']['output']>;
};

export type AdministratorFilterParameter = {
    _and?: InputMaybe<Array<AdministratorFilterParameter>>;
    _or?: InputMaybe<Array<AdministratorFilterParameter>>;
    branchId?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    departmentId?: InputMaybe<StringOperators>;
    emailAddress?: InputMaybe<StringOperators>;
    erpId?: InputMaybe<StringOperators>;
    firstName?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    isActive?: InputMaybe<BooleanOperators>;
    lastName?: InputMaybe<StringOperators>;
    positionName?: InputMaybe<StringOperators>;
    sourceAdministratorId?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type AdministratorList = PaginatedList & {
    items: Array<Administrator>;
    totalItems: Scalars['Int']['output'];
};

export type AdministratorListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<AdministratorFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<AdministratorSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type AdministratorPaymentInput = {
    metadata?: InputMaybe<Scalars['JSON']['input']>;
    paymentMethod?: InputMaybe<Scalars['String']['input']>;
};

export type AdministratorRefundInput = {
    /**
     * The amount to be refunded to this particular Payment. This was introduced in
     * v2.2.0 as the preferred way to specify the refund amount. The `lines`, `shipping` and `adjustment`
     * fields will be removed in a future version.
     */
    amount?: InputMaybe<Scalars['Money']['input']>;
    paymentId: Scalars['ID']['input'];
    reason?: InputMaybe<Scalars['String']['input']>;
};

export type AdministratorSortParameter = {
    branchId?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    departmentId?: InputMaybe<SortOrder>;
    emailAddress?: InputMaybe<SortOrder>;
    erpId?: InputMaybe<SortOrder>;
    firstName?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastName?: InputMaybe<SortOrder>;
    positionName?: InputMaybe<SortOrder>;
    sourceAdministratorId?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type Allocation = Node &
    StockMovement & {
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        id: Scalars['ID']['output'];
        orderLine: OrderLine;
        productVariant: ProductVariant;
        quantity: Scalars['Int']['output'];
        type: StockMovementType;
        updatedAt: Scalars['DateTime']['output'];
    };

/** Returned if an attempting to refund an OrderItem which has already been refunded */
export type AlreadyRefundedError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    refundId: Scalars['ID']['output'];
};

export type AnalyticsFilterCapabilities = {
    /** The group filters the analytics service currently supports. */
    groupKinds: Array<OrderAnalyticsGroupKind>;
};

export type AnalyticsReport = {
    area: Scalars['String']['output'];
    description: Scalars['String']['output'];
    key: Scalars['String']['output'];
    note: Scalars['String']['output'];
    status: Scalars['String']['output'];
    title: Scalars['String']['output'];
};

export type ApiKey = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    /** Helps you identify unused keys */
    lastUsedAt: Maybe<Scalars['DateTime']['output']>;
    /**
     * ID by which we can look up the API-Key.
     * Also helps you identify keys without leaking the underlying secret API-Key.
     */
    lookupId: Scalars['String']['output'];
    /** A descriptive name so you can remind yourself where the API-Key gets used */
    name: Scalars['String']['output'];
    /**
     * Usually the user who created the ApiKey but could also be used as the basis for
     * restricting resolvers to `Permission.Owner` queries for customers for example.
     */
    owner: User;
    translations: Array<ApiKeyTranslation>;
    updatedAt: Scalars['DateTime']['output'];
    /** This is the underlying User which determines the kind of permissions for this API-Key. */
    user: User;
};

export type ApiKeyFilterParameter = {
    _and?: InputMaybe<Array<ApiKeyFilterParameter>>;
    _or?: InputMaybe<Array<ApiKeyFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    /** Helps you identify unused keys */
    lastUsedAt?: InputMaybe<DateOperators>;
    /**
     * ID by which we can look up the API-Key.
     * Also helps you identify keys without leaking the underlying secret API-Key.
     */
    lookupId?: InputMaybe<StringOperators>;
    /** A descriptive name so you can remind yourself where the API-Key gets used */
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ApiKeyList = PaginatedList & {
    items: Array<ApiKey>;
    totalItems: Scalars['Int']['output'];
};

export type ApiKeyListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ApiKeyFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ApiKeySortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ApiKeySortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    /** Helps you identify unused keys */
    lastUsedAt?: InputMaybe<SortOrder>;
    /**
     * ID by which we can look up the API-Key.
     * Also helps you identify keys without leaking the underlying secret API-Key.
     */
    lookupId?: InputMaybe<SortOrder>;
    /** A descriptive name so you can remind yourself where the API-Key gets used */
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ApiKeyTranslation = Node & {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    /** A descriptive name so you can remind yourself where the API-Key gets used */
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ApplyCouponCodeResult =
    | CouponCodeExpiredError
    | CouponCodeInvalidError
    | CouponCodeLimitError
    | Order;

export type ApprovalRedriveResult = {
    id: Scalars['ID']['output'];
    /** APPLIED, STALE, REJECTED (still rejected, payload kept), DUPLICATE, FOREIGN, NOT_FOUND, NOT_REJECTED or NO_PAYLOAD. */
    outcome: Scalars['String']['output'];
};

export type Asset = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    fileSize: Scalars['Int']['output'];
    focalPoint: Maybe<Coordinate>;
    height: Scalars['Int']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    mimeType: Scalars['String']['output'];
    name: Scalars['String']['output'];
    preview: Scalars['String']['output'];
    source: Scalars['String']['output'];
    tags: Array<Tag>;
    translations: Array<AssetTranslation>;
    type: AssetType;
    updatedAt: Scalars['DateTime']['output'];
    width: Scalars['Int']['output'];
};

export type AssetFilterParameter = {
    _and?: InputMaybe<Array<AssetFilterParameter>>;
    _or?: InputMaybe<Array<AssetFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    fileSize?: InputMaybe<NumberOperators>;
    height?: InputMaybe<NumberOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    mimeType?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    preview?: InputMaybe<StringOperators>;
    source?: InputMaybe<StringOperators>;
    type?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    width?: InputMaybe<NumberOperators>;
};

export type AssetList = PaginatedList & {
    items: Array<Asset>;
    totalItems: Scalars['Int']['output'];
};

export type AssetListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<AssetFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<AssetSortParameter>;
    tags?: InputMaybe<Array<Scalars['String']['input']>>;
    tagsOperator?: InputMaybe<LogicalOperator>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type AssetSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    fileSize?: InputMaybe<SortOrder>;
    height?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    mimeType?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    preview?: InputMaybe<SortOrder>;
    source?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    width?: InputMaybe<SortOrder>;
};

export type AssetTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type AssetTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type AssetType = 'BINARY' | 'IMAGE' | 'VIDEO';

export type AssignAssetsToChannelInput = {
    assetIds: Array<Scalars['ID']['input']>;
    channelId: Scalars['ID']['input'];
};

export type AssignCollectionsToChannelInput = {
    channelId: Scalars['ID']['input'];
    collectionIds: Array<Scalars['ID']['input']>;
};

export type AssignFacetsToChannelInput = {
    channelId: Scalars['ID']['input'];
    facetIds: Array<Scalars['ID']['input']>;
};

export type AssignPaymentMethodsToChannelInput = {
    channelId: Scalars['ID']['input'];
    paymentMethodIds: Array<Scalars['ID']['input']>;
};

export type AssignProductOptionGroupsToChannelInput = {
    channelId: Scalars['ID']['input'];
    productOptionGroupIds: Array<Scalars['ID']['input']>;
};

export type AssignProductVariantsToChannelInput = {
    channelId: Scalars['ID']['input'];
    priceFactor?: InputMaybe<Scalars['Float']['input']>;
    productVariantIds: Array<Scalars['ID']['input']>;
};

export type AssignProductsToChannelInput = {
    channelId: Scalars['ID']['input'];
    priceFactor?: InputMaybe<Scalars['Float']['input']>;
    productIds: Array<Scalars['ID']['input']>;
};

export type AssignPromotionsToChannelInput = {
    channelId: Scalars['ID']['input'];
    promotionIds: Array<Scalars['ID']['input']>;
};

export type AssignShippingMethodsToChannelInput = {
    channelId: Scalars['ID']['input'];
    shippingMethodIds: Array<Scalars['ID']['input']>;
};

export type AssignStockLocationsToChannelInput = {
    channelId: Scalars['ID']['input'];
    stockLocationIds: Array<Scalars['ID']['input']>;
};

export type AuthenticationInput = {
    native?: InputMaybe<NativeAuthInput>;
    oidc?: InputMaybe<OidcAuthInput>;
    twoFactor?: InputMaybe<TwoFactorAuthInput>;
};

export type AuthenticationMethod = Node & {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    strategy: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type AuthenticationResult = CurrentUser | InvalidCredentialsError;

export type BooleanCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

/** Operators for filtering on a list of Boolean fields */
export type BooleanListOperators = {
    inList: Scalars['Boolean']['input'];
};

/** Operators for filtering on a Boolean field */
export type BooleanOperators = {
    eq?: InputMaybe<Scalars['Boolean']['input']>;
    isNull?: InputMaybe<Scalars['Boolean']['input']>;
};

export type BooleanStructFieldConfig = StructField & {
    description: Maybe<Array<LocalizedString>>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type Branch = Node & {
    createdAt: Scalars['DateTime']['output'];
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    isDefault: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type BranchFilterParameter = {
    _and?: InputMaybe<Array<BranchFilterParameter>>;
    _or?: InputMaybe<Array<BranchFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    erpId?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    isDefault?: InputMaybe<BooleanOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type BranchList = PaginatedList & {
    items: Array<Branch>;
    totalItems: Scalars['Int']['output'];
};

export type BranchListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<BranchFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<BranchSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type BranchSettings = {
    branchId: Scalars['String']['output'];
    defaultPriceTypeId: Scalars['String']['output'];
    defaultWarehouseId: Maybe<Scalars['String']['output']>;
    deferredMaxReservationDays: Scalars['Int']['output'];
    id: Scalars['ID']['output'];
    packagesOnly: Scalars['Boolean']['output'];
    prepaymentMaxReservationDays: Scalars['Int']['output'];
    prepaymentReserveDays: Scalars['Int']['output'];
    proformaPaymentTermDays: Scalars['Int']['output'];
    visiblePriceTypeIds: Maybe<Array<Scalars['String']['output']>>;
    visibleWarehouseIds: Maybe<Array<Scalars['String']['output']>>;
};

export type BranchSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    erpId?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type BulkBatch = {
    appliedCount: Scalars['Int']['output'];
    createdAt: Scalars['DateTime']['output'];
    createdById: Scalars['String']['output'];
    createdByName: Maybe<Scalars['String']['output']>;
    errorMessage: Maybe<Scalars['String']['output']>;
    failedCount: Scalars['Int']['output'];
    finishedAt: Maybe<Scalars['DateTime']['output']>;
    number: Scalars['String']['output'];
    operationType: Scalars['String']['output'];
    parameters: Scalars['JSON']['output'];
    skippedCount: Scalars['Int']['output'];
    startedAt: Maybe<Scalars['DateTime']['output']>;
    status: Scalars['String']['output'];
    totalCount: Scalars['Int']['output'];
    undoOfUuid: Maybe<Scalars['String']['output']>;
    undoable: Scalars['Boolean']['output'];
    uuid: Scalars['String']['output'];
};

export type BulkBatchFilter = {
    createdById?: InputMaybe<Scalars['String']['input']>;
    createdByIds?: InputMaybe<Array<Scalars['String']['input']>>;
    createdFrom?: InputMaybe<Scalars['DateTime']['input']>;
    createdTo?: InputMaybe<Scalars['DateTime']['input']>;
    excludeCreatedByIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeOperationTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeStatuses?: InputMaybe<Array<Scalars['String']['input']>>;
    numberPrefix?: InputMaybe<Scalars['String']['input']>;
    operationTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    status?: InputMaybe<Scalars['String']['input']>;
    statuses?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type BulkBatchItem = {
    label: Maybe<Scalars['String']['output']>;
    message: Maybe<Scalars['String']['output']>;
    outcome: Maybe<Scalars['String']['output']>;
    previewOutcome: Scalars['String']['output'];
    previewReasonCode: Maybe<Scalars['String']['output']>;
    reasonCode: Maybe<Scalars['String']['output']>;
    targetId: Scalars['String']['output'];
};

export type BulkBatchItemList = {
    items: Array<BulkBatchItem>;
    totalItems: Scalars['Int']['output'];
};

export type BulkBatchItemListOptions = {
    outcome?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type BulkBatchList = {
    items: Array<BulkBatch>;
    totalItems: Scalars['Int']['output'];
};

export type BulkBatchListOptions = {
    filter?: InputMaybe<BulkBatchFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<BulkBatchSort>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type BulkBatchSort = {
    direction: Scalars['String']['input'];
    field: Scalars['String']['input'];
};

export type BulkOperation = {
    area: Scalars['String']['output'];
    description: Scalars['String']['output'];
    maxRecords: Scalars['Int']['output'];
    supportsMatching: Scalars['Boolean']['output'];
    title: Scalars['String']['output'];
    type: Scalars['String']['output'];
    undoable: Scalars['Boolean']['output'];
};

/** Exactly one of ids or matching; matching is the list filter the server resolves itself, inside the caller's scope */
export type BulkSelectionInput = {
    ids?: InputMaybe<Array<Scalars['String']['input']>>;
    matching?: InputMaybe<Scalars['JSON']['input']>;
};

/** Returned if an attempting to cancel lines from an Order which is still active */
export type CancelActiveOrderError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    orderState: Scalars['String']['output'];
};

export type CancelOrderInput = {
    /** Specify whether the shipping charges should also be cancelled. Defaults to false */
    cancelShipping?: InputMaybe<Scalars['Boolean']['input']>;
    /** Optionally specify which OrderLines to cancel. If not provided, all OrderLines will be cancelled */
    lines?: InputMaybe<Array<OrderLineInput>>;
    /** The id of the order to be cancelled */
    orderId: Scalars['ID']['input'];
    reason?: InputMaybe<Scalars['String']['input']>;
};

export type CancelOrderResult =
    | CancelActiveOrderError
    | EmptyOrderLineSelectionError
    | MultipleOrderError
    | Order
    | OrderStateTransitionError
    | QuantityTooGreatError;

/** Returned if the Payment cancellation fails */
export type CancelPaymentError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    paymentErrorMessage: Scalars['String']['output'];
};

export type CancelPaymentResult = CancelPaymentError | Payment | PaymentStateTransitionError;

export type Cancellation = Node &
    StockMovement & {
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        id: Scalars['ID']['output'];
        orderLine: OrderLine;
        productVariant: ProductVariant;
        quantity: Scalars['Int']['output'];
        type: StockMovementType;
        updatedAt: Scalars['DateTime']['output'];
    };

export type ChangeJournalEntry = {
    /** insert, update, soft-remove, recover or remove */
    action: Scalars['String']['output'];
    /** administrator, customer, acting (a manager acting as the customer) or system */
    actorType: Scalars['String']['output'];
    administratorId: Maybe<Scalars['ID']['output']>;
    /** Field path to { before, after }; a secret field carries only { redacted: true } */
    changes: Scalars['JSON']['output'];
    entityId: Scalars['String']['output'];
    entityType: Scalars['String']['output'];
    entityUuid: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    occurredAt: Scalars['DateTime']['output'];
    requestId: Maybe<Scalars['String']['output']>;
    sessionId: Maybe<Scalars['String']['output']>;
    /** API operation, REST route or scheduled task that made the change */
    source: Scalars['String']['output'];
    userId: Maybe<Scalars['ID']['output']>;
};

export type ChangeJournalFilter = {
    actions?: InputMaybe<Array<Scalars['String']['input']>>;
    actorTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    administratorIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    entityTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeActions?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeActorTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeAdministratorIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    excludeEntityTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeUserIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    occurredAfter?: InputMaybe<Scalars['DateTime']['input']>;
    occurredBefore?: InputMaybe<Scalars['DateTime']['input']>;
    /** Case-insensitive match on the changed fields and their values */
    search?: InputMaybe<Scalars['String']['input']>;
    /** The empty string stands for entries without a user. */
    userIds?: InputMaybe<Array<Scalars['ID']['input']>>;
};

export type ChangeJournalPage = {
    items: Array<ChangeJournalEntry>;
    totalItems: Scalars['Int']['output'];
};

export type Channel = Node & {
    availableCurrencyCodes: Array<CurrencyCode>;
    availableLanguageCodes: Maybe<Array<LanguageCode>>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    /** @deprecated Use defaultCurrencyCode instead */
    currencyCode: CurrencyCode;
    customFields: Maybe<Scalars['JSON']['output']>;
    defaultCurrencyCode: CurrencyCode;
    defaultLanguageCode: LanguageCode;
    defaultShippingZone: Maybe<Zone>;
    defaultTaxZone: Maybe<Zone>;
    id: Scalars['ID']['output'];
    /** Not yet used - will be implemented in a future release. */
    outOfStockThreshold: Maybe<Scalars['Int']['output']>;
    pricesIncludeTax: Scalars['Boolean']['output'];
    seller: Maybe<Seller>;
    token: Scalars['String']['output'];
    /** Not yet used - will be implemented in a future release. */
    trackInventory: Maybe<Scalars['Boolean']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

/**
 * Returned when the default LanguageCode of a Channel is no longer found in the `availableLanguages`
 * of the GlobalSettings
 */
export type ChannelDefaultLanguageError = ErrorResult & {
    channelCode: Scalars['String']['output'];
    errorCode: ErrorCode;
    language: Scalars['String']['output'];
    message: Scalars['String']['output'];
};

export type ChannelFilterParameter = {
    _and?: InputMaybe<Array<ChannelFilterParameter>>;
    _or?: InputMaybe<Array<ChannelFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    currencyCode?: InputMaybe<StringOperators>;
    defaultCurrencyCode?: InputMaybe<StringOperators>;
    defaultLanguageCode?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    /** Not yet used - will be implemented in a future release. */
    outOfStockThreshold?: InputMaybe<NumberOperators>;
    pricesIncludeTax?: InputMaybe<BooleanOperators>;
    token?: InputMaybe<StringOperators>;
    /** Not yet used - will be implemented in a future release. */
    trackInventory?: InputMaybe<BooleanOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ChannelList = PaginatedList & {
    items: Array<Channel>;
    totalItems: Scalars['Int']['output'];
};

export type ChannelListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ChannelFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ChannelSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ChannelSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    /** Not yet used - will be implemented in a future release. */
    outOfStockThreshold?: InputMaybe<SortOrder>;
    token?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type CharacteristicFilterKey = {
    count: Scalars['Int']['output'];
    key: Scalars['String']['output'];
    /** number, boolean, text or reference */
    kind: Scalars['String']['output'];
    max: Maybe<Scalars['Float']['output']>;
    min: Maybe<Scalars['Float']['output']>;
    sampleValues: Array<Scalars['String']['output']>;
};

export type CheckDefinition = {
    allowedConsequences: Array<Scalars['String']['output']>;
    code: Scalars['String']['output'];
    defaultConsequence: Scalars['String']['output'];
    defaultEnabled: Scalars['JSON']['output'];
    description: Scalars['String']['output'];
    stageConsequences: Maybe<Scalars['JSON']['output']>;
    stageDefaults: Maybe<Scalars['JSON']['output']>;
    stages: Array<Scalars['String']['output']>;
    subjectType: Scalars['String']['output'];
};

export type CheckPolicy = {
    branchId: Maybe<Scalars['String']['output']>;
    checkCode: Scalars['String']['output'];
    consequence: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    recipient: Maybe<Scalars['String']['output']>;
    stage: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
    uuid: Scalars['String']['output'];
};

export type CheckResult = {
    checkCode: Scalars['String']['output'];
    computedAt: Scalars['DateTime']['output'];
    dataVersion: Maybe<Scalars['String']['output']>;
    facts: Scalars['JSON']['output'];
    id: Scalars['ID']['output'];
    lineRef: Maybe<Scalars['String']['output']>;
    messageKey: Scalars['String']['output'];
    severity: Scalars['String']['output'];
    stage: Maybe<Scalars['String']['output']>;
    stale: Scalars['Boolean']['output'];
    subjectId: Scalars['String']['output'];
    subjectType: Scalars['String']['output'];
};

/** A notification a portal shows as a popup and keeps in the bell (#348). The owner is always the caller. */
export type ClientNotificationInput = {
    kind: NotificationKind;
    /** Up to 1000 characters. */
    message: Scalars['String']['input'];
    /** Up to 120 characters, may be empty. */
    title?: InputMaybe<Scalars['String']['input']>;
};

export type Collection = Node & {
    assets: Array<Asset>;
    breadcrumbs: Array<CollectionBreadcrumb>;
    children: Maybe<Array<Collection>>;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<CollectionCustomFields>;
    description: Scalars['String']['output'];
    featuredAsset: Maybe<Asset>;
    filters: Array<ConfigurableOperation>;
    id: Scalars['ID']['output'];
    inheritFilters: Scalars['Boolean']['output'];
    isPrivate: Scalars['Boolean']['output'];
    languageCode: Maybe<LanguageCode>;
    name: Scalars['String']['output'];
    parent: Maybe<Collection>;
    parentId: Scalars['ID']['output'];
    position: Scalars['Int']['output'];
    productVariantCount: Scalars['Int']['output'];
    productVariants: ProductVariantList;
    slug: Scalars['String']['output'];
    translations: Array<CollectionTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type CollectionProductVariantsArgs = {
    options?: InputMaybe<ProductVariantListOptions>;
};

export type CollectionBreadcrumb = {
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    slug: Scalars['String']['output'];
};

export type CollectionCustomFields = {
    visibilityOverride: Maybe<Scalars['String']['output']>;
};

export type CollectionFilterParameter = {
    _and?: InputMaybe<Array<CollectionFilterParameter>>;
    _or?: InputMaybe<Array<CollectionFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    inheritFilters?: InputMaybe<BooleanOperators>;
    isPrivate?: InputMaybe<BooleanOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    parentId?: InputMaybe<IdOperators>;
    position?: InputMaybe<NumberOperators>;
    productVariantCount?: InputMaybe<NumberOperators>;
    slug?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    visibilityOverride?: InputMaybe<StringOperators>;
};

export type CollectionList = PaginatedList & {
    items: Array<Collection>;
    totalItems: Scalars['Int']['output'];
};

export type CollectionListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<CollectionFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<CollectionSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
    topLevelOnly?: InputMaybe<Scalars['Boolean']['input']>;
};

/**
 * Which Collections are present in the products returned
 * by the search, and in what quantity.
 */
export type CollectionResult = {
    collection: Collection;
    count: Scalars['Int']['output'];
};

export type CollectionSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    parentId?: InputMaybe<SortOrder>;
    position?: InputMaybe<SortOrder>;
    productVariantCount?: InputMaybe<SortOrder>;
    slug?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    visibilityOverride?: InputMaybe<SortOrder>;
};

export type CollectionTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    slug: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type CommitmentConsumption = {
    consumed: Maybe<Scalars['String']['output']>;
    percent: Maybe<Scalars['String']['output']>;
    remaining: Maybe<Scalars['String']['output']>;
    /** OK | AWAITING_ERP | NO_TERM | INACTIVE | NOT_READ (a write result); the figures are set only for OK */
    state: Scalars['String']['output'];
};

export type CommitmentTotal = {
    commitmentCount: Scalars['Int']['output'];
    consumed: Scalars['String']['output'];
    contractCount: Scalars['Int']['output'];
    currency: Maybe<Scalars['String']['output']>;
    kind: Scalars['String']['output'];
    percent: Scalars['String']['output'];
    remaining: Scalars['String']['output'];
    target: Scalars['String']['output'];
};

export type CompleteTwoFactorRecoveryResult = TwoFactorChallenge | TwoFactorError;

export type ConfigArg = {
    name: Scalars['String']['output'];
    value: Scalars['String']['output'];
};

export type ConfigArgDefinition = {
    defaultValue: Maybe<Scalars['JSON']['output']>;
    description: Maybe<Scalars['String']['output']>;
    label: Maybe<Scalars['String']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    required: Scalars['Boolean']['output'];
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type ConfigArgInput = {
    name: Scalars['String']['input'];
    /** A JSON stringified representation of the actual value */
    value: Scalars['String']['input'];
};

export type ConfigurableOperation = {
    args: Array<ConfigArg>;
    code: Scalars['String']['output'];
};

export type ConfigurableOperationDefinition = {
    args: Array<ConfigArgDefinition>;
    code: Scalars['String']['output'];
    description: Scalars['String']['output'];
};

export type ConfigurableOperationInput = {
    arguments: Array<ConfigArgInput>;
    code: Scalars['String']['input'];
};

export type ConfirmTwoFactorEnrolmentResult = TwoFactorError | TwoFactorStatus;

export type ConsistencyIgnoredEntityType = {
    entityType: Scalars['String']['output'];
    reason: Scalars['String']['output'];
};

export type ConsistencyReport = Node & {
    actual: Maybe<Scalars['JSON']['output']>;
    details: Scalars['String']['output'];
    entityId: Scalars['String']['output'];
    entityType: Scalars['String']['output'];
    expected: Maybe<Scalars['JSON']['output']>;
    firstDetectedAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    lastDetectedAt: Scalars['DateTime']['output'];
    number: Scalars['Int']['output'];
    occurrences: Scalars['Int']['output'];
    providerIssueId: Scalars['String']['output'];
    replayable: Scalars['Boolean']['output'];
    resolvedAt: Maybe<Scalars['DateTime']['output']>;
    scope: Scalars['JSON']['output'];
    severity: Scalars['String']['output'];
    source: Scalars['String']['output'];
    status: Scalars['String']['output'];
    type: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type ConsistencyReportFilterParameter = {
    _and?: InputMaybe<Array<ConsistencyReportFilterParameter>>;
    _or?: InputMaybe<Array<ConsistencyReportFilterParameter>>;
    details?: InputMaybe<StringOperators>;
    entityId?: InputMaybe<StringOperators>;
    entityType?: InputMaybe<StringOperators>;
    firstDetectedAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    lastDetectedAt?: InputMaybe<DateOperators>;
    number?: InputMaybe<NumberOperators>;
    occurrences?: InputMaybe<NumberOperators>;
    providerIssueId?: InputMaybe<StringOperators>;
    replayable?: InputMaybe<BooleanOperators>;
    resolvedAt?: InputMaybe<DateOperators>;
    severity?: InputMaybe<StringOperators>;
    source?: InputMaybe<StringOperators>;
    status?: InputMaybe<StringOperators>;
    type?: InputMaybe<StringOperators>;
    uuid?: InputMaybe<StringOperators>;
};

export type ConsistencyReportList = PaginatedList & {
    items: Array<ConsistencyReport>;
    totalItems: Scalars['Int']['output'];
};

export type ConsistencyReportListOptions = {
    entityTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeEntityTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeSeverities?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeSources?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeTypes?: InputMaybe<Array<Scalars['String']['input']>>;
    /** Allows the results to be filtered */
    filter?: InputMaybe<ConsistencyReportFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    severities?: InputMaybe<Array<Scalars['String']['input']>>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ConsistencyReportSortParameter>;
    sources?: InputMaybe<Array<Scalars['String']['input']>>;
    /** Pinned by the open/resolved view chip. */
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    types?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type ConsistencyReportSortParameter = {
    details?: InputMaybe<SortOrder>;
    entityId?: InputMaybe<SortOrder>;
    entityType?: InputMaybe<SortOrder>;
    firstDetectedAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastDetectedAt?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    occurrences?: InputMaybe<SortOrder>;
    providerIssueId?: InputMaybe<SortOrder>;
    resolvedAt?: InputMaybe<SortOrder>;
    severity?: InputMaybe<SortOrder>;
    source?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
    type?: InputMaybe<SortOrder>;
    uuid?: InputMaybe<SortOrder>;
};

export type ConsistencySource = {
    coveredEntityTypes: Array<Scalars['String']['output']>;
    health: Scalars['String']['output'];
    healthDetail: Scalars['String']['output'];
    ignoredEntityTypes: Array<ConsistencyIgnoredEntityType>;
    lastFinishedAt: Maybe<Scalars['DateTime']['output']>;
    lastPolledAt: Maybe<Scalars['DateTime']['output']>;
    lastSuccessAt: Maybe<Scalars['DateTime']['output']>;
    localOpenBySeverity: Scalars['JSON']['output'];
    localOpenByType: Scalars['JSON']['output'];
    source: Scalars['String']['output'];
    summary: Maybe<Scalars['JSON']['output']>;
};

export type ContactPerson = {
    email: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    isPrimary: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    phone: Maybe<Scalars['String']['output']>;
};

export type ContactPersonInput = {
    email?: InputMaybe<Scalars['String']['input']>;
    isPrimary?: InputMaybe<Scalars['Boolean']['input']>;
    name: Scalars['String']['input'];
    phone?: InputMaybe<Scalars['String']['input']>;
};

export type Contract = {
    awaitingErp: Scalars['Boolean']['output'];
    brandManufacturerId: Maybe<Scalars['String']['output']>;
    contractDate: Maybe<Scalars['String']['output']>;
    contractKind: Scalars['String']['output'];
    contractType: Scalars['String']['output'];
    controlledIndividually: Maybe<Scalars['Boolean']['output']>;
    counterpartyId: Scalars['ID']['output'];
    creditLimit: Maybe<Scalars['String']['output']>;
    currency: Maybe<Scalars['String']['output']>;
    debtDaysLimit: Maybe<Scalars['Int']['output']>;
    effectiveCreditLimit: Maybe<Scalars['String']['output']>;
    erpId: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    isCustomerContract: Maybe<Scalars['Boolean']['output']>;
    name: Maybe<Scalars['String']['output']>;
    number: Scalars['String']['output'];
    organizationId: Scalars['String']['output'];
    paymentDelayDays: Maybe<Scalars['Int']['output']>;
    paymentKind: Maybe<Scalars['String']['output']>;
    priceTypeId: Scalars['String']['output'];
    settlementMode: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Maybe<Scalars['String']['output']>;
    validTo: Maybe<Scalars['String']['output']>;
    version: Scalars['Int']['output'];
};

export type ContractAmendment = {
    afterValues: Scalars['JSON']['output'];
    beforeValues: Scalars['JSON']['output'];
    contractId: Scalars['ID']['output'];
    createdAt: Scalars['DateTime']['output'];
    createdByAdministratorId: Maybe<Scalars['String']['output']>;
    effectiveFrom: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    reason: Maybe<Scalars['String']['output']>;
    /** extension | terms-change | limit-change | other */
    type: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type ContractCommitment = {
    brandManufacturerId: Maybe<Scalars['String']['output']>;
    consumption: CommitmentConsumption;
    contractId: Scalars['ID']['output'];
    currency: Maybe<Scalars['String']['output']>;
    effectiveFrom: Maybe<Scalars['String']['output']>;
    effectiveTo: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    /** volume | amount */
    kind: Scalars['String']['output'];
    /** target | enforced */
    mode: Scalars['String']['output'];
    number: Scalars['String']['output'];
    productCategoryId: Maybe<Scalars['String']['output']>;
    /** contract | brand | category */
    scope: Scalars['String']['output'];
    target: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Maybe<Scalars['String']['output']>;
    validTo: Maybe<Scalars['String']['output']>;
};

/** A scan or other file attached to an ERP contract; never sent to the ERP (#405). */
export type ContractFile = {
    contractId: Scalars['ID']['output'];
    createdAt: Scalars['DateTime']['output'];
    downloadUrl: Scalars['String']['output'];
    fileName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    /** scan | power-of-attorney-scan | other */
    kind: Scalars['String']['output'];
    uploadedBy: Maybe<Scalars['String']['output']>;
    uuid: Scalars['String']['output'];
};

export type ContractVersionDrift = {
    installed: Scalars['String']['output'];
    latest: Maybe<Scalars['String']['output']>;
    /** UP_TO_DATE | BEHIND | AHEAD | UNKNOWN (latest version could not be looked up). */
    status: Scalars['String']['output'];
};

export type Coordinate = {
    x: Scalars['Float']['output'];
    y: Scalars['Float']['output'];
};

export type CoordinateInput = {
    x: Scalars['Float']['input'];
    y: Scalars['Float']['input'];
};

export type Counterparty = Node & {
    assignedManagerId: Maybe<Scalars['String']['output']>;
    branchId: Maybe<Scalars['String']['output']>;
    /** Null for a caller without ReadCounterpartyCredit — see CounterpartyCreditResolver */
    creditBalance: Maybe<Scalars['Int']['output']>;
    /** Null for a caller without ReadCounterpartyCredit — see CounterpartyCreditResolver */
    creditLimit: Maybe<Scalars['Int']['output']>;
    creditTermOverrideExtraDays: Maybe<Scalars['Int']['output']>;
    departmentId: Maybe<Scalars['String']['output']>;
    /** Free-text group/segment label from the ERP — display and filtering only. */
    erpGroupLabel: Maybe<Scalars['String']['output']>;
    erpId: Scalars['String']['output'];
    /** Фактический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1. */
    factualAddress: Maybe<Scalars['String']['output']>;
    /** An active customer contract has no scan file (#405); false when the counterparty is hidden from the viewer */
    hasUnscannedActiveContract: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    inn: Maybe<Scalars['String']['output']>;
    /** ok | missing | duplicate (another active counterparty has the same normalized inn) — issue #225 */
    innStatus: Scalars['String']['output'];
    isActive: Scalars['Boolean']['output'];
    /** Latest placed order of this counterparty, whoever may see the order; null when never ordered */
    lastOrderAt: Maybe<Scalars['DateTime']['output']>;
    /** Юридический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1. */
    legalAddress: Maybe<Scalars['String']['output']>;
    legalName: Scalars['String']['output'];
    /** The linked Customer's id, if any (read-only; the write path is issue #120's activation mutation). */
    linkedCustomerId: Maybe<Scalars['ID']['output']>;
    /** Raw ERP manager id (the ERP) — fallback display when assignedManagerId hasn't resolved yet, see issue #133. */
    managerErpId: Maybe<Scalars['String']['output']>;
    /** Служебный адрес электронной почты контрагента (the ERP) — the real login-eligible email, see issue #120. */
    officialEmail: Maybe<Scalars['String']['output']>;
    paymentDelayDays: Scalars['Int']['output'];
    /** Телефон контрагента (the ERP) — required with officialEmail before #120's portal-access activation. */
    phone: Maybe<Scalars['String']['output']>;
    /** ready | missing-data | inn-duplicate | erp-inactive | activated, the same rule the activation executor applies */
    portalReadiness: Scalars['String']['output'];
    /** none | invited | verified | active, the state of the portal account (#375); null when the counterparty is hidden from the viewer */
    portalState: Maybe<Scalars['String']['output']>;
    /** Customers linked to this Counterparty via customFields.counterpartyId, active or deactivated — issue #120. */
    portalUsers: Array<Customer>;
    /** Null when the viewer may not see this price type — see CounterpartyPriceTypeResolver */
    priceType: Maybe<Scalars['String']['output']>;
    shortName: Scalars['String']['output'];
    /** Additional managers beyond the Owner (assignedManagerId) — see CounterpartyTeamMember. */
    teamMembers: Array<CounterpartyTeamMember>;
    tradingPoints: Array<TradingPoint>;
};

export type CounterpartyCommitments = {
    incomplete: Scalars['Boolean']['output'];
    items: Array<ContractCommitment>;
    totals: Array<CommitmentTotal>;
};

/** A customer contract of a counterparty with its files; hasScan is the control flag for an active contract. */
export type CounterpartyContract = {
    currency: Maybe<Scalars['String']['output']>;
    erpId: Maybe<Scalars['String']['output']>;
    files: Array<ContractFile>;
    hasScan: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    name: Maybe<Scalars['String']['output']>;
};

/** One settlement balance row of a counterparty; contractName is null when the contract is not imported. */
export type CounterpartyContractBalance = {
    closingBalanceMinor: Scalars['Money']['output'];
    contractErpId: Scalars['String']['output'];
    contractId: Maybe<Scalars['String']['output']>;
    contractName: Maybe<Scalars['String']['output']>;
    currency: Scalars['String']['output'];
    openingDate: Maybe<Scalars['DateTime']['output']>;
    organizationName: Maybe<Scalars['String']['output']>;
};

export type CounterpartyContractPage = {
    items: Array<CounterpartyContract>;
    totalItems: Scalars['Int']['output'];
};

export type CounterpartyDiscountCount = {
    count: Scalars['Int']['output'];
    counterpartyId: Scalars['ID']['output'];
};

export type CounterpartyFilterParameter = {
    _and?: InputMaybe<Array<CounterpartyFilterParameter>>;
    _or?: InputMaybe<Array<CounterpartyFilterParameter>>;
    assignedManagerId?: InputMaybe<StringOperators>;
    branchId?: InputMaybe<StringOperators>;
    /** Needs ReadCounterpartyCredit */
    creditBalance?: InputMaybe<NumberOperators>;
    /** Needs ReadCounterpartyCredit */
    creditLimit?: InputMaybe<NumberOperators>;
    creditTermOverrideExtraDays?: InputMaybe<NumberOperators>;
    departmentId?: InputMaybe<StringOperators>;
    erpGroupLabel?: InputMaybe<StringOperators>;
    erpId?: InputMaybe<StringOperators>;
    /** Фактический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1. */
    factualAddress?: InputMaybe<StringOperators>;
    /** An active customer contract of the counterparty has no scan file (#405) */
    hasUnscannedActiveContract?: InputMaybe<BooleanOperators>;
    id?: InputMaybe<IdOperators>;
    inn?: InputMaybe<StringOperators>;
    /** ok | missing | duplicate, the same value as Counterparty.innStatus */
    innStatus?: InputMaybe<StringOperators>;
    isActive?: InputMaybe<BooleanOperators>;
    /** Latest placed order of the counterparty, whoever may see the order; isNull means never ordered */
    lastOrderAt?: InputMaybe<DateOperators>;
    /** Юридический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1. */
    legalAddress?: InputMaybe<StringOperators>;
    legalName?: InputMaybe<StringOperators>;
    /** The linked Customer's id, if any (read-only; the write path is issue #120's activation mutation). */
    linkedCustomerId?: InputMaybe<IdOperators>;
    managerErpId?: InputMaybe<StringOperators>;
    officialEmail?: InputMaybe<StringOperators>;
    paymentDelayDays?: InputMaybe<NumberOperators>;
    phone?: InputMaybe<StringOperators>;
    /** ready | missing-data | inn-duplicate | erp-inactive | activated, the same rule the activation executor applies */
    portalReadiness?: InputMaybe<StringOperators>;
    /** none | invited | verified | active, the same value as Counterparty.portalState */
    portalState?: InputMaybe<StringOperators>;
    /** Null when the viewer may not see this price type — see CounterpartyPriceTypeResolver */
    priceType?: InputMaybe<StringOperators>;
    /** ready | missing-data | inn-duplicate | erp-inactive | activated, the same value as Counterparty.portalReadiness */
    readiness?: InputMaybe<StringOperators>;
    shortName?: InputMaybe<GroupStringOperators>;
};

/** An ERP counterparty group, for the control picker. */
export type CounterpartyGroup = {
    /** Active counterparties of the group and all its subgroups. */
    counterparties: Scalars['Int']['output'];
    erpId: Scalars['String']['output'];
    name: Scalars['String']['output'];
    /** Names of the ancestor groups, root first, joined by a separator; empty for a root group. */
    path: Scalars['String']['output'];
};

export type CounterpartyLastOrder = {
    counterpartyId: Scalars['ID']['output'];
    lastOrderAt: Scalars['DateTime']['output'];
};

export type CounterpartyList = PaginatedList & {
    items: Array<Counterparty>;
    totalItems: Scalars['Int']['output'];
};

export type CounterpartyListOptions = {
    branchId?: InputMaybe<Scalars['String']['input']>;
    /** When true, overrides branchId and filters to counterparties with no branch */
    branchUnassigned?: InputMaybe<Scalars['Boolean']['input']>;
    /** Exact ERP ids; narrows inside the caller's visibility scope (batch lookup for references) */
    erpIds?: InputMaybe<Array<Scalars['String']['input']>>;
    /** Filter builder conditions; fixed field whitelist, no regex, applied on top of the visibility scope */
    filter?: InputMaybe<CounterpartyFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Exact match against Counterparty.erpGroupLabel */
    groupLabel?: InputMaybe<Scalars['String']['input']>;
    /** missing | duplicate — counterparties that cannot be bound to the portal until fixed in the ERP (#225) */
    innStatus?: InputMaybe<Scalars['String']['input']>;
    /** Substring match (case-insensitive) against Counterparty.managerErpId OR the ERP-reported administrator name (access-control's erp_user.fullName) — the raw ERP-side manager assignment, independent of whether it has resolved to an Administrator yet */
    managerErpId?: InputMaybe<Scalars['String']['input']>;
    managerId?: InputMaybe<Scalars['ID']['input']>;
    /** When true, only counterparties assigned to the caller or a subordinate at any depth (#467) */
    myTeam?: InputMaybe<Scalars['Boolean']['input']>;
    /** ready | missing-data | inn-duplicate | erp-inactive | activated — whether portal access can be switched on */
    readiness?: InputMaybe<Scalars['String']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<CounterpartySortParameter>;
    /** active | inactive */
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    /** When true, overrides managerId and filters to counterparties with no assigned manager */
    unassignedOnly?: InputMaybe<Scalars['Boolean']['input']>;
};

export type CounterpartyManagerOption = {
    erpId: Scalars['String']['output'];
    name: Scalars['String']['output'];
};

/**
 * Real ledger figures of one counterparty. Positive balance = the counterparty owes us. Totals and turnover are in
 * the currency field (the currency with the largest absolute balance); balances lists every currency.
 */
export type CounterpartyMetrics = {
    /** Net turnover of 12 months per sale document; null when there is no sale document. */
    averageCheckMinor: Maybe<Scalars['Money']['output']>;
    balanceMinor: Scalars['Money']['output'];
    balances: Array<CurrencyAmount>;
    computedAt: Scalars['DateTime']['output'];
    contractBalances: Array<CounterpartyContractBalance>;
    currency: Scalars['String']['output'];
    openOrdersCount: Scalars['Int']['output'];
    saleDocumentsLast12Months: Scalars['Int']['output'];
    salesLast12MonthsMinor: Scalars['Money']['output'];
    salesLast30DaysMinor: Scalars['Money']['output'];
    salesPrev30DaysMinor: Scalars['Money']['output'];
};

/** Overdue debt of one counterparty over all its customer contracts; oldestDays is null when no due date is known. */
export type CounterpartyOverdue = {
    amount: Scalars['Money']['output'];
    currency: Scalars['String']['output'];
    oldestDays: Maybe<Scalars['Int']['output']>;
};

/** activate | deactivate — one entry in a bulk portal-access batch (issue #120). */
export type CounterpartyPortalAccessChangeInput = {
    action: Scalars['String']['input'];
    counterpartyId: Scalars['ID']['input'];
};

export type CounterpartyPortalAccessChangeResult = {
    counterpartyId: Scalars['ID']['output'];
    customerId: Maybe<Scalars['ID']['output']>;
    error: Maybe<Scalars['String']['output']>;
    success: Scalars['Boolean']['output'];
};

export type CounterpartySortParameter = {
    assignedManagerId?: InputMaybe<SortOrder>;
    branchId?: InputMaybe<SortOrder>;
    /** Needs ReadCounterpartyCredit */
    creditBalance?: InputMaybe<SortOrder>;
    /** Needs ReadCounterpartyCredit */
    creditLimit?: InputMaybe<SortOrder>;
    creditTermOverrideExtraDays?: InputMaybe<SortOrder>;
    departmentId?: InputMaybe<SortOrder>;
    /** Free-text group/segment label from the ERP — display and filtering only. */
    erpGroupLabel?: InputMaybe<SortOrder>;
    erpId?: InputMaybe<SortOrder>;
    /** Фактический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1. */
    factualAddress?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    inn?: InputMaybe<SortOrder>;
    /** ok | missing | duplicate (another active counterparty has the same normalized inn) — issue #225 */
    innStatus?: InputMaybe<SortOrder>;
    /** Never-ordered counterparties come last in either direction */
    lastOrderAt?: InputMaybe<SortOrder>;
    /** Юридический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1. */
    legalAddress?: InputMaybe<SortOrder>;
    legalName?: InputMaybe<SortOrder>;
    /** The linked Customer's id, if any (read-only; the write path is issue #120's activation mutation). */
    linkedCustomerId?: InputMaybe<SortOrder>;
    managerErpId?: InputMaybe<SortOrder>;
    officialEmail?: InputMaybe<SortOrder>;
    paymentDelayDays?: InputMaybe<SortOrder>;
    phone?: InputMaybe<SortOrder>;
    /** ready | missing-data | inn-duplicate | erp-inactive | activated, the same rule the activation executor applies */
    portalReadiness?: InputMaybe<SortOrder>;
    /** Orders none, invited, verified, active */
    portalState?: InputMaybe<SortOrder>;
    /** Null when the viewer may not see this price type — see CounterpartyPriceTypeResolver */
    priceType?: InputMaybe<SortOrder>;
    shortName?: InputMaybe<SortOrder>;
};

export type CounterpartySummary = {
    activeCount: Scalars['Int']['output'];
    /** Null for a caller without ReadCounterpartyCredit — see CounterpartyResolver.counterpartySummary */
    highUsageCount: Maybe<Scalars['Int']['output']>;
    totalCount: Scalars['Int']['output'];
    /** Null for a caller without ReadCounterpartyCredit — see CounterpartyResolver.counterpartySummary */
    totalCreditBalance: Maybe<Scalars['Int']['output']>;
};

/** backup | observer | accounting-contact — a small fixed technical RBAC role set, not ERP-sourced business data */
export type CounterpartyTeamMember = {
    administratorId: Scalars['String']['output'];
    counterpartyId: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    phone: Maybe<Scalars['String']['output']>;
    role: Scalars['String']['output'];
};

/**
 * A Country of the world which your shop operates in.
 *
 * The `code` field is typically a 2-character ISO code such as "GB", "US", "DE" etc. This code is used in certain inputs such as
 * `UpdateAddressInput` and `CreateAddressInput` to specify the country.
 */
export type Country = Node &
    Region & {
        code: Scalars['String']['output'];
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        enabled: Scalars['Boolean']['output'];
        id: Scalars['ID']['output'];
        languageCode: LanguageCode;
        name: Scalars['String']['output'];
        parent: Maybe<Region>;
        parentId: Maybe<Scalars['ID']['output']>;
        translations: Array<RegionTranslation>;
        type: Scalars['String']['output'];
        updatedAt: Scalars['DateTime']['output'];
    };

export type CountryFilterParameter = {
    _and?: InputMaybe<Array<CountryFilterParameter>>;
    _or?: InputMaybe<Array<CountryFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    parentId?: InputMaybe<IdOperators>;
    type?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type CountryList = PaginatedList & {
    items: Array<Country>;
    totalItems: Scalars['Int']['output'];
};

export type CountryListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<CountryFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<CountrySortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type CountrySortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    parentId?: InputMaybe<SortOrder>;
    type?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type CountryTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

/** Returned if the provided coupon code is invalid */
export type CouponCodeExpiredError = ErrorResult & {
    couponCode: Scalars['String']['output'];
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned if the provided coupon code is invalid */
export type CouponCodeInvalidError = ErrorResult & {
    couponCode: Scalars['String']['output'];
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned if the provided coupon code is invalid */
export type CouponCodeLimitError = ErrorResult & {
    couponCode: Scalars['String']['output'];
    errorCode: ErrorCode;
    limit: Scalars['Int']['output'];
    message: Scalars['String']['output'];
};

/**
 * Input used to create an Address.
 *
 * The countryCode must correspond to a `code` property of a Country that has been defined in the
 * Vendure server. The `code` property is typically a 2-character ISO code such as "GB", "US", "DE" etc.
 * If an invalid code is passed, the mutation will fail.
 */
export type CreateAddressInput = {
    city?: InputMaybe<Scalars['String']['input']>;
    company?: InputMaybe<Scalars['String']['input']>;
    countryCode: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    defaultBillingAddress?: InputMaybe<Scalars['Boolean']['input']>;
    defaultShippingAddress?: InputMaybe<Scalars['Boolean']['input']>;
    fullName?: InputMaybe<Scalars['String']['input']>;
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    postalCode?: InputMaybe<Scalars['String']['input']>;
    province?: InputMaybe<Scalars['String']['input']>;
    streetLine1: Scalars['String']['input'];
    streetLine2?: InputMaybe<Scalars['String']['input']>;
};

export type CreateAdministratorInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    emailAddress: Scalars['String']['input'];
    firstName: Scalars['String']['input'];
    lastName: Scalars['String']['input'];
    password: Scalars['String']['input'];
    roleIds: Array<Scalars['ID']['input']>;
};

/**
 * There is no User ID because you can only create API-Keys for yourself,
 * which gets determined by the User who does the request.
 */
export type CreateApiKeyInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    /**
     * Which roles to attach to this ApiKey.
     * You may only grant roles which you, yourself have.
     */
    roleIds: Array<Scalars['ID']['input']>;
    translations: Array<CreateApiKeyTranslationInput>;
};

export type CreateApiKeyResult = {
    /** The generated API-Key. API-Keys cannot be viewed again after creation! */
    apiKey: Scalars['String']['output'];
    /** ID of the created ApiKey-Entity */
    entityId: Scalars['ID']['output'];
};

export type CreateApiKeyTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    languageCode: LanguageCode;
    /** A descriptive name so you can remind yourself where the API-Key gets used */
    name: Scalars['String']['input'];
};

export type CreateAssetInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    file: Scalars['Upload']['input'];
    tags?: InputMaybe<Array<Scalars['String']['input']>>;
    translations?: InputMaybe<Array<AssetTranslationInput>>;
};

export type CreateAssetResult = Asset | MimeTypeError;

export type CreateChannelInput = {
    availableCurrencyCodes?: InputMaybe<Array<CurrencyCode>>;
    availableLanguageCodes?: InputMaybe<Array<LanguageCode>>;
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    defaultCurrencyCode?: InputMaybe<CurrencyCode>;
    defaultLanguageCode: LanguageCode;
    defaultShippingZoneId: Scalars['ID']['input'];
    defaultTaxZoneId: Scalars['ID']['input'];
    outOfStockThreshold?: InputMaybe<Scalars['Int']['input']>;
    pricesIncludeTax: Scalars['Boolean']['input'];
    sellerId?: InputMaybe<Scalars['ID']['input']>;
    token: Scalars['String']['input'];
    trackInventory?: InputMaybe<Scalars['Boolean']['input']>;
};

export type CreateChannelResult = Channel | LanguageNotAvailableError;

export type CreateCollectionCustomFieldsInput = {
    visibilityOverride?: InputMaybe<Scalars['String']['input']>;
};

export type CreateCollectionInput = {
    assetIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    customFields?: InputMaybe<CreateCollectionCustomFieldsInput>;
    featuredAssetId?: InputMaybe<Scalars['ID']['input']>;
    filters: Array<ConfigurableOperationInput>;
    inheritFilters?: InputMaybe<Scalars['Boolean']['input']>;
    isPrivate?: InputMaybe<Scalars['Boolean']['input']>;
    parentId?: InputMaybe<Scalars['ID']['input']>;
    translations: Array<CreateCollectionTranslationInput>;
};

export type CreateCollectionTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description: Scalars['String']['input'];
    languageCode: LanguageCode;
    name: Scalars['String']['input'];
    slug: Scalars['String']['input'];
};

export type CreateContractCommitmentInput = {
    brandManufacturerId?: InputMaybe<Scalars['String']['input']>;
    contractId: Scalars['ID']['input'];
    kind: Scalars['String']['input'];
    mode: Scalars['String']['input'];
    productCategoryId?: InputMaybe<Scalars['String']['input']>;
    /** Required: a commitment changes the contract terms and is recorded as an amendment */
    reason?: InputMaybe<Scalars['String']['input']>;
    scope: Scalars['String']['input'];
    target: Scalars['String']['input'];
    validFrom?: InputMaybe<Scalars['String']['input']>;
    validTo?: InputMaybe<Scalars['String']['input']>;
};

export type CreateContractInput = {
    brandManufacturerId?: InputMaybe<Scalars['String']['input']>;
    contractDate: Scalars['String']['input'];
    contractKind: Scalars['String']['input'];
    contractType: Scalars['String']['input'];
    counterpartyId: Scalars['ID']['input'];
    currency: Scalars['String']['input'];
    isActive?: InputMaybe<Scalars['Boolean']['input']>;
    name: Scalars['String']['input'];
    organizationId: Scalars['String']['input'];
    paymentDelayDays?: InputMaybe<Scalars['Int']['input']>;
    paymentKind: Scalars['String']['input'];
    priceTypeId: Scalars['String']['input'];
    settlementMode: Scalars['String']['input'];
    validFrom: Scalars['String']['input'];
    validTo: Scalars['String']['input'];
};

export type CreateCountryInput = {
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled: Scalars['Boolean']['input'];
    translations: Array<CountryTranslationInput>;
};

export type CreateCustomerGroupInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    customerIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    name: Scalars['String']['input'];
};

export type CreateCustomerInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    emailAddress: Scalars['String']['input'];
    firstName: Scalars['String']['input'];
    lastName: Scalars['String']['input'];
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    title?: InputMaybe<Scalars['String']['input']>;
};

export type CreateCustomerResult = Customer | EmailAddressConflictError;

export type CreateFacetInput = {
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    isPrivate: Scalars['Boolean']['input'];
    translations: Array<FacetTranslationInput>;
    values?: InputMaybe<Array<CreateFacetValueWithFacetInput>>;
};

export type CreateFacetValueInput = {
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    facetId: Scalars['ID']['input'];
    translations: Array<FacetValueTranslationInput>;
};

export type CreateFacetValueWithFacetInput = {
    code: Scalars['String']['input'];
    translations: Array<FacetValueTranslationInput>;
};

/** Returned if an error is thrown in a FulfillmentHandler's createFulfillment method */
export type CreateFulfillmentError = ErrorResult & {
    errorCode: ErrorCode;
    fulfillmentHandlerError: Scalars['String']['output'];
    message: Scalars['String']['output'];
};

export type CreateGroupOptionInput = {
    code: Scalars['String']['input'];
    translations: Array<ProductOptionGroupTranslationInput>;
};

export type CreatePaymentMethodInput = {
    checker?: InputMaybe<ConfigurableOperationInput>;
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled: Scalars['Boolean']['input'];
    handler: ConfigurableOperationInput;
    translations: Array<PaymentMethodTranslationInput>;
};

export type CreateProductInput = {
    assetIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    facetValueIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    featuredAssetId?: InputMaybe<Scalars['ID']['input']>;
    translations: Array<ProductTranslationInput>;
};

export type CreateProductOptionGroupInput = {
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    options?: InputMaybe<Array<CreateGroupOptionInput>>;
    translations: Array<ProductOptionGroupTranslationInput>;
};

export type CreateProductOptionInput = {
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    productOptionGroupId: Scalars['ID']['input'];
    translations: Array<ProductOptionGroupTranslationInput>;
};

export type CreateProductVariantInput = {
    assetIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    facetValueIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    featuredAssetId?: InputMaybe<Scalars['ID']['input']>;
    optionIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    outOfStockThreshold?: InputMaybe<Scalars['Int']['input']>;
    price?: InputMaybe<Scalars['Money']['input']>;
    prices?: InputMaybe<Array<InputMaybe<CreateProductVariantPriceInput>>>;
    productId: Scalars['ID']['input'];
    sku: Scalars['String']['input'];
    stockLevels?: InputMaybe<Array<StockLevelInput>>;
    stockOnHand?: InputMaybe<Scalars['Int']['input']>;
    taxCategoryId?: InputMaybe<Scalars['ID']['input']>;
    trackInventory?: InputMaybe<GlobalFlag>;
    translations: Array<ProductVariantTranslationInput>;
    useGlobalOutOfStockThreshold?: InputMaybe<Scalars['Boolean']['input']>;
};

export type CreateProductVariantOptionInput = {
    code: Scalars['String']['input'];
    optionGroupId: Scalars['ID']['input'];
    translations: Array<ProductOptionTranslationInput>;
};

export type CreateProductVariantPriceInput = {
    currencyCode: CurrencyCode;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    price: Scalars['Money']['input'];
};

export type CreatePromotionInput = {
    actions: Array<ConfigurableOperationInput>;
    conditions: Array<ConfigurableOperationInput>;
    couponCode?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled: Scalars['Boolean']['input'];
    endsAt?: InputMaybe<Scalars['DateTime']['input']>;
    perCustomerUsageLimit?: InputMaybe<Scalars['Int']['input']>;
    startsAt?: InputMaybe<Scalars['DateTime']['input']>;
    translations: Array<PromotionTranslationInput>;
    usageLimit?: InputMaybe<Scalars['Int']['input']>;
};

export type CreatePromotionResult = MissingConditionsError | Promotion;

export type CreateProvinceInput = {
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled: Scalars['Boolean']['input'];
    translations: Array<ProvinceTranslationInput>;
};

export type CreateRoleInput = {
    channelIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    code: Scalars['String']['input'];
    description: Scalars['String']['input'];
    permissions: Array<Permission>;
};

/** One line of changeSalesPlanLinesUnder. lineId set: edit that line (kind and subject stay). lineId omitted: create it; a new line carries no proposal. */
export type CreateSalesPlanInput = {
    basis: SalesPlanBasis;
    /** Optional: the caller's own department; a department head may name only departments of the own subtree. */
    departmentErpId?: InputMaybe<Scalars['String']['input']>;
    /** The KPIs the plan is measured by; their definitions and slice members for the plan period are frozen into the plan. */
    kpiCodes: Array<Scalars['String']['input']>;
    /** Only the company-wide scope may name another owner; everyone else owns what they create. */
    ownerAdministratorId?: InputMaybe<Scalars['String']['input']>;
    parentPlanId?: InputMaybe<Scalars['ID']['input']>;
    periodEnd: Scalars['DateTime']['input'];
    periodStart: Scalars['DateTime']['input'];
    /** Plan of one territory: the department, the manager line and the customer lines come from it (composition on the period start, frozen in the plan). */
    territoryId?: InputMaybe<Scalars['ID']['input']>;
};

export type CreateSalesSliceSetInput = {
    /** Optional: generated from the name when empty. */
    code?: InputMaybe<Scalars['String']['input']>;
    dimension: SalesSliceDimension;
    name: Scalars['String']['input'];
};

export type CreateSellerInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    name: Scalars['String']['input'];
};

export type CreateShippingMethodInput = {
    calculator: ConfigurableOperationInput;
    checker: ConfigurableOperationInput;
    code: Scalars['String']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    fulfillmentHandler: Scalars['String']['input'];
    translations: Array<ShippingMethodTranslationInput>;
};

export type CreateStockLocationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    name: Scalars['String']['input'];
};

export type CreateTagInput = {
    value: Scalars['String']['input'];
};

export type CreateTaxCategoryInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    isDefault?: InputMaybe<Scalars['Boolean']['input']>;
    name: Scalars['String']['input'];
};

export type CreateTaxRateInput = {
    categoryId: Scalars['ID']['input'];
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    customerGroupId?: InputMaybe<Scalars['ID']['input']>;
    enabled: Scalars['Boolean']['input'];
    name: Scalars['String']['input'];
    value: Scalars['Float']['input'];
    zoneId: Scalars['ID']['input'];
};

export type CreateTerritoryInput = {
    assigneeAdministratorId?: InputMaybe<Scalars['ID']['input']>;
    /** An active channel of the directory; it cannot be changed afterwards. */
    channelId: Scalars['ID']['input'];
    departmentErpId: Scalars['String']['input'];
    /** Defaults to the creator. */
    headAdministratorId?: InputMaybe<Scalars['ID']['input']>;
    name: Scalars['String']['input'];
    /** primary (default) or product; it cannot be changed afterwards. */
    type?: InputMaybe<Scalars['String']['input']>;
};

export type CreateTerritoryProductTransferInput = {
    fromTerritoryId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
    selection: Array<TerritoryProductRuleFilterInput>;
    toTerritoryId: Scalars['ID']['input'];
};

export type CreateTerritoryTransferInput = {
    counterpartyIds: Array<Scalars['ID']['input']>;
    fromTerritoryId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
    toTerritoryId: Scalars['ID']['input'];
};

export type CreateZoneInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    memberIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    name: Scalars['String']['input'];
};

export type CreditTermExtensionFilterParameter = {
    _and?: InputMaybe<Array<CreditTermExtensionFilterParameter>>;
    counterpartyErpId?: InputMaybe<StringOperators>;
    counterpartyName?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    decidedAt?: InputMaybe<DateOperators>;
    initiatorErpId?: InputMaybe<StringOperators>;
    number?: InputMaybe<StringOperators>;
    requestedExtraDays?: InputMaybe<NumberOperators>;
    /** submitted | approved | rejected | returned | cancelled */
    status?: InputMaybe<StringOperators>;
};

export type CreditTermExtensionListOptions = {
    filter?: InputMaybe<CreditTermExtensionFilterParameter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<CreditTermExtensionSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type CreditTermExtensionRequest = {
    counterpartyErpId: Scalars['String']['output'];
    counterpartyName: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    currentTermDays: Scalars['Int']['output'];
    decidedAt: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    justification: Scalars['String']['output'];
    number: Scalars['String']['output'];
    requestedAmount: Maybe<Scalars['Int']['output']>;
    requestedExtraDays: Scalars['Int']['output'];
    status: Scalars['String']['output'];
    statusReason: Maybe<Scalars['String']['output']>;
};

export type CreditTermExtensionRequestList = {
    items: Array<CreditTermExtensionRequest>;
    totalItems: Scalars['Int']['output'];
};

export type CreditTermExtensionSortParameter = {
    counterpartyName?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    decidedAt?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    requestedExtraDays?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
};

export type CreditTermLimit = {
    maxAmount: Maybe<Scalars['Int']['output']>;
    maxExtraDays: Scalars['Int']['output'];
    roleCode: Scalars['String']['output'];
};

export type CreditTermRequestInput = {
    counterpartyErpId: Scalars['String']['input'];
    justification: Scalars['String']['input'];
    requestedAmount?: InputMaybe<Scalars['Int']['input']>;
    requestedExtraDays: Scalars['Int']['input'];
};

/** Amount of one currency, minor units. */
export type CurrencyAmount = {
    amountMinor: Scalars['Money']['output'];
    currency: Scalars['String']['output'];
};

/**
 * @description
 * ISO 4217 currency code
 *
 * @docsCategory common
 */
export type CurrencyCode =
    /** United Arab Emirates dirham */
    | 'AED'
    /** Afghan afghani */
    | 'AFN'
    /** Albanian lek */
    | 'ALL'
    /** Armenian dram */
    | 'AMD'
    /** Netherlands Antillean guilder */
    | 'ANG'
    /** Angolan kwanza */
    | 'AOA'
    /** Argentine peso */
    | 'ARS'
    /** Australian dollar */
    | 'AUD'
    /** Aruban florin */
    | 'AWG'
    /** Azerbaijani manat */
    | 'AZN'
    /** Bosnia and Herzegovina convertible mark */
    | 'BAM'
    /** Barbados dollar */
    | 'BBD'
    /** Bangladeshi taka */
    | 'BDT'
    /** Bulgarian lev */
    | 'BGN'
    /** Bahraini dinar */
    | 'BHD'
    /** Burundian franc */
    | 'BIF'
    /** Bermudian dollar */
    | 'BMD'
    /** Brunei dollar */
    | 'BND'
    /** Boliviano */
    | 'BOB'
    /** Brazilian real */
    | 'BRL'
    /** Bahamian dollar */
    | 'BSD'
    /** Bhutanese ngultrum */
    | 'BTN'
    /** Botswana pula */
    | 'BWP'
    /** Belarusian ruble */
    | 'BYN'
    /** Belize dollar */
    | 'BZD'
    /** Canadian dollar */
    | 'CAD'
    /** Congolese franc */
    | 'CDF'
    /** Swiss franc */
    | 'CHF'
    /** Chilean peso */
    | 'CLP'
    /** Renminbi (Chinese) yuan */
    | 'CNY'
    /** Colombian peso */
    | 'COP'
    /** Costa Rican colon */
    | 'CRC'
    /** Cuban convertible peso */
    | 'CUC'
    /** Cuban peso */
    | 'CUP'
    /** Cape Verde escudo */
    | 'CVE'
    /** Czech koruna */
    | 'CZK'
    /** Djiboutian franc */
    | 'DJF'
    /** Danish krone */
    | 'DKK'
    /** Dominican peso */
    | 'DOP'
    /** Algerian dinar */
    | 'DZD'
    /** Egyptian pound */
    | 'EGP'
    /** Eritrean nakfa */
    | 'ERN'
    /** Ethiopian birr */
    | 'ETB'
    /** Euro */
    | 'EUR'
    /** Fiji dollar */
    | 'FJD'
    /** Falkland Islands pound */
    | 'FKP'
    /** Pound sterling */
    | 'GBP'
    /** Georgian lari */
    | 'GEL'
    /** Ghanaian cedi */
    | 'GHS'
    /** Gibraltar pound */
    | 'GIP'
    /** Gambian dalasi */
    | 'GMD'
    /** Guinean franc */
    | 'GNF'
    /** Guatemalan quetzal */
    | 'GTQ'
    /** Guyanese dollar */
    | 'GYD'
    /** Hong Kong dollar */
    | 'HKD'
    /** Honduran lempira */
    | 'HNL'
    /** Croatian kuna */
    | 'HRK'
    /** Haitian gourde */
    | 'HTG'
    /** Hungarian forint */
    | 'HUF'
    /** Indonesian rupiah */
    | 'IDR'
    /** Israeli new shekel */
    | 'ILS'
    /** Indian rupee */
    | 'INR'
    /** Iraqi dinar */
    | 'IQD'
    /** Iranian rial */
    | 'IRR'
    /** Icelandic króna */
    | 'ISK'
    /** Jamaican dollar */
    | 'JMD'
    /** Jordanian dinar */
    | 'JOD'
    /** Japanese yen */
    | 'JPY'
    /** Kenyan shilling */
    | 'KES'
    /** Kyrgyzstani som */
    | 'KGS'
    /** Cambodian riel */
    | 'KHR'
    /** Comoro franc */
    | 'KMF'
    /** North Korean won */
    | 'KPW'
    /** South Korean won */
    | 'KRW'
    /** Kuwaiti dinar */
    | 'KWD'
    /** Cayman Islands dollar */
    | 'KYD'
    /** Kazakhstani tenge */
    | 'KZT'
    /** Lao kip */
    | 'LAK'
    /** Lebanese pound */
    | 'LBP'
    /** Sri Lankan rupee */
    | 'LKR'
    /** Liberian dollar */
    | 'LRD'
    /** Lesotho loti */
    | 'LSL'
    /** Libyan dinar */
    | 'LYD'
    /** Moroccan dirham */
    | 'MAD'
    /** Moldovan leu */
    | 'MDL'
    /** Malagasy ariary */
    | 'MGA'
    /** Macedonian denar */
    | 'MKD'
    /** Myanmar kyat */
    | 'MMK'
    /** Mongolian tögrög */
    | 'MNT'
    /** Macanese pataca */
    | 'MOP'
    /** Mauritanian ouguiya */
    | 'MRU'
    /** Mauritian rupee */
    | 'MUR'
    /** Maldivian rufiyaa */
    | 'MVR'
    /** Malawian kwacha */
    | 'MWK'
    /** Mexican peso */
    | 'MXN'
    /** Malaysian ringgit */
    | 'MYR'
    /** Mozambican metical */
    | 'MZN'
    /** Namibian dollar */
    | 'NAD'
    /** Nigerian naira */
    | 'NGN'
    /** Nicaraguan córdoba */
    | 'NIO'
    /** Norwegian krone */
    | 'NOK'
    /** Nepalese rupee */
    | 'NPR'
    /** New Zealand dollar */
    | 'NZD'
    /** Omani rial */
    | 'OMR'
    /** Panamanian balboa */
    | 'PAB'
    /** Peruvian sol */
    | 'PEN'
    /** Papua New Guinean kina */
    | 'PGK'
    /** Philippine peso */
    | 'PHP'
    /** Pakistani rupee */
    | 'PKR'
    /** Polish złoty */
    | 'PLN'
    /** Paraguayan guaraní */
    | 'PYG'
    /** Qatari riyal */
    | 'QAR'
    /** Romanian leu */
    | 'RON'
    /** Serbian dinar */
    | 'RSD'
    /** Russian ruble */
    | 'RUB'
    /** Rwandan franc */
    | 'RWF'
    /** Saudi riyal */
    | 'SAR'
    /** Solomon Islands dollar */
    | 'SBD'
    /** Seychelles rupee */
    | 'SCR'
    /** Sudanese pound */
    | 'SDG'
    /** Swedish krona/kronor */
    | 'SEK'
    /** Singapore dollar */
    | 'SGD'
    /** Saint Helena pound */
    | 'SHP'
    /** Sierra Leonean leone */
    | 'SLL'
    /** Somali shilling */
    | 'SOS'
    /** Surinamese dollar */
    | 'SRD'
    /** South Sudanese pound */
    | 'SSP'
    /** São Tomé and Príncipe dobra */
    | 'STN'
    /** Salvadoran colón */
    | 'SVC'
    /** Syrian pound */
    | 'SYP'
    /** Swazi lilangeni */
    | 'SZL'
    /** Thai baht */
    | 'THB'
    /** Tajikistani somoni */
    | 'TJS'
    /** Turkmenistan manat */
    | 'TMT'
    /** Tunisian dinar */
    | 'TND'
    /** Tongan paʻanga */
    | 'TOP'
    /** Turkish lira */
    | 'TRY'
    /** Trinidad and Tobago dollar */
    | 'TTD'
    /** New Taiwan dollar */
    | 'TWD'
    /** Tanzanian shilling */
    | 'TZS'
    /** Ukrainian hryvnia */
    | 'UAH'
    /** Ugandan shilling */
    | 'UGX'
    /** United States dollar */
    | 'USD'
    /** Uruguayan peso */
    | 'UYU'
    /** Uzbekistan som */
    | 'UZS'
    /** Venezuelan bolívar soberano */
    | 'VES'
    /** Vietnamese đồng */
    | 'VND'
    /** Vanuatu vatu */
    | 'VUV'
    /** Samoan tala */
    | 'WST'
    /** CFA franc BEAC */
    | 'XAF'
    /** East Caribbean dollar */
    | 'XCD'
    /** CFA franc BCEAO */
    | 'XOF'
    /** CFP franc (franc Pacifique) */
    | 'XPF'
    /** Yemeni rial */
    | 'YER'
    /** South African rand */
    | 'ZAR'
    /** Zambian kwacha */
    | 'ZMW'
    /** Zimbabwean dollar */
    | 'ZWL';

export type CurrentUser = {
    channels: Array<CurrentUserChannel>;
    id: Scalars['ID']['output'];
    identifier: Scalars['String']['output'];
};

export type CurrentUserChannel = {
    code: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    permissions: Array<Permission>;
    token: Scalars['String']['output'];
};

export type CustomField = {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type CustomFieldConfig =
    | BooleanCustomFieldConfig
    | DateTimeCustomFieldConfig
    | FloatCustomFieldConfig
    | IntCustomFieldConfig
    | LocaleStringCustomFieldConfig
    | LocaleTextCustomFieldConfig
    | RelationCustomFieldConfig
    | StringCustomFieldConfig
    | StructCustomFieldConfig
    | TextCustomFieldConfig;

/**
 * This type is deprecated in v2.2 in favor of the EntityCustomFields type,
 * which allows custom fields to be defined on user-supplied entities.
 */
export type CustomFields = {
    Address: Array<CustomFieldConfig>;
    Administrator: Array<CustomFieldConfig>;
    ApiKey: Array<CustomFieldConfig>;
    Asset: Array<CustomFieldConfig>;
    Channel: Array<CustomFieldConfig>;
    Collection: Array<CustomFieldConfig>;
    Customer: Array<CustomFieldConfig>;
    CustomerGroup: Array<CustomFieldConfig>;
    Facet: Array<CustomFieldConfig>;
    FacetValue: Array<CustomFieldConfig>;
    Fulfillment: Array<CustomFieldConfig>;
    GlobalSettings: Array<CustomFieldConfig>;
    HistoryEntry: Array<CustomFieldConfig>;
    Order: Array<CustomFieldConfig>;
    OrderLine: Array<CustomFieldConfig>;
    Payment: Array<CustomFieldConfig>;
    PaymentMethod: Array<CustomFieldConfig>;
    Product: Array<CustomFieldConfig>;
    ProductOption: Array<CustomFieldConfig>;
    ProductOptionGroup: Array<CustomFieldConfig>;
    ProductVariant: Array<CustomFieldConfig>;
    ProductVariantPrice: Array<CustomFieldConfig>;
    Promotion: Array<CustomFieldConfig>;
    Refund: Array<CustomFieldConfig>;
    Region: Array<CustomFieldConfig>;
    Seller: Array<CustomFieldConfig>;
    Session: Array<CustomFieldConfig>;
    ShippingLine: Array<CustomFieldConfig>;
    ShippingMethod: Array<CustomFieldConfig>;
    StockLevel: Array<CustomFieldConfig>;
    StockLocation: Array<CustomFieldConfig>;
    StockMovement: Array<CustomFieldConfig>;
    TaxCategory: Array<CustomFieldConfig>;
    TaxRate: Array<CustomFieldConfig>;
    User: Array<CustomFieldConfig>;
    Zone: Array<CustomFieldConfig>;
};

export type CustomProductMappings = {
    fullName: Maybe<Scalars['String']['output']>;
    oemCodes: Maybe<Array<Scalars['String']['output']>>;
};

export type Customer = Node & {
    /** False once portal access was deactivated (the customer is soft-deleted) */
    active: Scalars['Boolean']['output'];
    addresses: Maybe<Array<Address>>;
    counterparty: Maybe<Counterparty>;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<CustomerCustomFields>;
    emailAddress: Scalars['String']['output'];
    emailConfirmationPending: Maybe<Scalars['String']['output']>;
    emailConfirmationSentAt: Maybe<Scalars['DateTime']['output']>;
    firstName: Scalars['String']['output'];
    groups: Array<CustomerGroup>;
    history: HistoryEntryList;
    id: Scalars['ID']['output'];
    lastName: Scalars['String']['output'];
    orders: OrderList;
    phoneNumber: Maybe<Scalars['String']['output']>;
    preferredTradingPoint: Maybe<TradingPoint>;
    priceType: Maybe<PriceType>;
    title: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
    user: Maybe<User>;
};

export type CustomerHistoryArgs = {
    options?: InputMaybe<HistoryEntryListOptions>;
};

export type CustomerOrdersArgs = {
    options?: InputMaybe<OrderListOptions>;
};

export type CustomerCustomFields = {
    counterpartyId: Maybe<Scalars['String']['output']>;
    portalRole: Maybe<Scalars['String']['output']>;
    preferredTradingPointId: Maybe<Scalars['String']['output']>;
};

export type CustomerFilterParameter = {
    _and?: InputMaybe<Array<CustomerFilterParameter>>;
    _or?: InputMaybe<Array<CustomerFilterParameter>>;
    /** False once portal access was deactivated (the customer is soft-deleted) */
    active?: InputMaybe<BooleanOperators>;
    counterpartyId?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    emailAddress?: InputMaybe<StringOperators>;
    emailConfirmationPending?: InputMaybe<StringOperators>;
    emailConfirmationSentAt?: InputMaybe<DateOperators>;
    firstName?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    lastName?: InputMaybe<StringOperators>;
    phoneNumber?: InputMaybe<StringOperators>;
    portalRole?: InputMaybe<StringOperators>;
    postalCode?: InputMaybe<StringOperators>;
    preferredTradingPointId?: InputMaybe<StringOperators>;
    title?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type CustomerGroup = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    customers: CustomerList;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type CustomerGroupCustomersArgs = {
    options?: InputMaybe<CustomerListOptions>;
};

export type CustomerGroupFilterParameter = {
    _and?: InputMaybe<Array<CustomerGroupFilterParameter>>;
    _or?: InputMaybe<Array<CustomerGroupFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type CustomerGroupList = PaginatedList & {
    items: Array<CustomerGroup>;
    totalItems: Scalars['Int']['output'];
};

export type CustomerGroupListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<CustomerGroupFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<CustomerGroupSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type CustomerGroupSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type CustomerList = PaginatedList & {
    items: Array<Customer>;
    totalItems: Scalars['Int']['output'];
};

export type CustomerListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<CustomerFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<CustomerSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type CustomerPlanTotal = {
    counterpartyId: Scalars['ID']['output'];
    counterpartyName: Scalars['String']['output'];
    draftOnly: Scalars['Boolean']['output'];
    missingPrimary: Scalars['Boolean']['output'];
    missingProduct: Scalars['Boolean']['output'];
    notAdded: Scalars['Boolean']['output'];
    /** Part of the customer belongs to a territory the caller may not see; nothing else is told about it. */
    otherTerritory: Scalars['Boolean']['output'];
    parts: Array<CustomerPlanTotalPart>;
    primaryAmount: Maybe<Scalars['Money']['output']>;
    productAmount: Maybe<Scalars['Money']['output']>;
    /** Sum of the counted plans of the visible parts; null when none is counted. */
    total: Maybe<Scalars['Money']['output']>;
    /** Months with no counted primary plan; empty when no primary part is visible. */
    uncoveredMonths: Array<Scalars['String']['output']>;
};

export type CustomerPlanTotalFilterParameter = {
    _and?: InputMaybe<Array<CustomerPlanTotalFilterParameter>>;
    _or?: InputMaybe<Array<CustomerPlanTotalFilterParameter>>;
    counterpartyName?: InputMaybe<StringOperators>;
    draftOnly?: InputMaybe<BooleanOperators>;
    missingPrimary?: InputMaybe<BooleanOperators>;
    missingProduct?: InputMaybe<BooleanOperators>;
    notAdded?: InputMaybe<BooleanOperators>;
    otherTerritory?: InputMaybe<BooleanOperators>;
    total?: InputMaybe<NumberOperators>;
};

export type CustomerPlanTotalLevel = {
    childCount: Scalars['Int']['output'];
    /** Direct subordinates with customers, the largest total first. */
    children: Array<CustomerPlanTotalNode>;
    directCustomers: Scalars['Int']['output'];
    node: CustomerPlanTotalNode;
    /** From the top of what the caller sees down to the person. */
    path: Array<CustomerPlanTotalPerson>;
};

export type CustomerPlanTotalList = {
    items: Array<CustomerPlanTotal>;
    totalItems: Scalars['Int']['output'];
};

export type CustomerPlanTotalListOptions = {
    /** Only the customers placed on the person itself. */
    directOnly?: InputMaybe<Scalars['Boolean']['input']>;
    filter?: InputMaybe<CustomerPlanTotalFilterParameter>;
    /** Substring match against the customer name and ERP id. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<CustomerPlanTotalSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type CustomerPlanTotalNode = {
    name: Maybe<Scalars['String']['output']>;
    /** Null for the top of the whole company. */
    personErpId: Maybe<Scalars['String']['output']>;
    totals: CustomerPlanTotalSums;
};

export type CustomerPlanTotalPart = {
    amount: Maybe<Scalars['Money']['output']>;
    channelName: Scalars['String']['output'];
    plans: Array<CustomerPlanTotalPlan>;
    territoryId: Scalars['ID']['output'];
    territoryName: Scalars['String']['output'];
    /** primary or product. */
    territoryType: Scalars['String']['output'];
    /** Months of the membership in the period with no counted plan (YYYY-MM). */
    uncoveredMonths: Array<Scalars['String']['output']>;
};

export type CustomerPlanTotalPeriod = {
    basis: SalesPlanBasis;
    /** First and last day (ISO dates). */
    from: Scalars['String']['input'];
    /** KPI code; only plans with its current definition (unit, fact source, slice sets) are added. */
    metric: Scalars['String']['input'];
    to: Scalars['String']['input'];
};

export type CustomerPlanTotalPerson = {
    name: Maybe<Scalars['String']['output']>;
    personErpId: Scalars['String']['output'];
};

export type CustomerPlanTotalPlan = {
    /** Null for a draft: only approved amounts are shown. */
    amount: Maybe<Scalars['Money']['output']>;
    number: Scalars['String']['output'];
    periodEnd: Scalars['String']['output'];
    periodStart: Scalars['String']['output'];
    planId: Scalars['ID']['output'];
    /** counted, draft, longer, partial, overlap, otherBasis or otherDefinition; only counted is added. */
    state: Scalars['String']['output'];
};

export type CustomerPlanTotalSortParameter = {
    counterpartyName?: InputMaybe<SortOrder>;
    total?: InputMaybe<SortOrder>;
};

/** Sums and numbers of customers (the flags count customers). */
export type CustomerPlanTotalSums = {
    customers: Scalars['Int']['output'];
    draftOnly: Scalars['Int']['output'];
    missingPrimary: Scalars['Int']['output'];
    missingProduct: Scalars['Int']['output'];
    notAdded: Scalars['Int']['output'];
    otherTerritory: Scalars['Int']['output'];
    primaryAmount: Maybe<Scalars['Money']['output']>;
    productAmount: Maybe<Scalars['Money']['output']>;
    total: Maybe<Scalars['Money']['output']>;
};

export type CustomerSortParameter = {
    counterpartyId?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    emailAddress?: InputMaybe<SortOrder>;
    emailConfirmationPending?: InputMaybe<SortOrder>;
    emailConfirmationSentAt?: InputMaybe<SortOrder>;
    firstName?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastName?: InputMaybe<SortOrder>;
    phoneNumber?: InputMaybe<SortOrder>;
    portalRole?: InputMaybe<SortOrder>;
    preferredTradingPointId?: InputMaybe<SortOrder>;
    title?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type DashboardMetricSummary = {
    entries: Array<DashboardMetricSummaryEntry>;
    title: Scalars['String']['output'];
    type: DashboardMetricType;
};

export type DashboardMetricSummaryEntry = {
    label: Scalars['String']['output'];
    value: Scalars['Float']['output'];
};

export type DashboardMetricSummaryInput = {
    endDate: Scalars['DateTime']['input'];
    refresh?: InputMaybe<Scalars['Boolean']['input']>;
    startDate: Scalars['DateTime']['input'];
    types: Array<DashboardMetricType>;
};

export type DashboardMetricType = 'AverageOrderValue' | 'OrderCount' | 'OrderTotal';

/** Operators for filtering on a list of Date fields */
export type DateListOperators = {
    inList: Scalars['DateTime']['input'];
};

/** Operators for filtering on a DateTime field */
export type DateOperators = {
    after?: InputMaybe<Scalars['DateTime']['input']>;
    before?: InputMaybe<Scalars['DateTime']['input']>;
    between?: InputMaybe<DateRange>;
    eq?: InputMaybe<Scalars['DateTime']['input']>;
    isNull?: InputMaybe<Scalars['Boolean']['input']>;
};

export type DateRange = {
    end: Scalars['DateTime']['input'];
    start: Scalars['DateTime']['input'];
};

/**
 * Expects the same validation formats as the `<input type="datetime-local">` HTML element.
 * See https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/datetime-local#Additional_attributes
 */
export type DateTimeCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max: Maybe<Scalars['String']['output']>;
    min: Maybe<Scalars['String']['output']>;
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    step: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

/**
 * Expects the same validation formats as the `<input type="datetime-local">` HTML element.
 * See https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/datetime-local#Additional_attributes
 */
export type DateTimeStructFieldConfig = StructField & {
    description: Maybe<Array<LocalizedString>>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max: Maybe<Scalars['String']['output']>;
    min: Maybe<Scalars['String']['output']>;
    name: Scalars['String']['output'];
    step: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type DeleteAssetInput = {
    assetId: Scalars['ID']['input'];
    deleteFromAllChannels?: InputMaybe<Scalars['Boolean']['input']>;
    force?: InputMaybe<Scalars['Boolean']['input']>;
};

export type DeleteAssetsInput = {
    assetIds: Array<Scalars['ID']['input']>;
    deleteFromAllChannels?: InputMaybe<Scalars['Boolean']['input']>;
    force?: InputMaybe<Scalars['Boolean']['input']>;
};

export type DeleteStockLocationInput = {
    id: Scalars['ID']['input'];
    transferToLocationId?: InputMaybe<Scalars['ID']['input']>;
};

export type DeletionResponse = {
    message: Maybe<Scalars['String']['output']>;
    result: DeletionResult;
};

export type DeletionResult =
    /** The entity was successfully deleted */
    | 'DELETED'
    /** Deletion did not take place, reason given in message */
    | 'NOT_DELETED';

export type Department = {
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    parentErpId: Maybe<Scalars['String']['output']>;
};

export type DepartmentBranchNode = {
    counterpartyCount: Scalars['Int']['output'];
    departmentErpId: Scalars['String']['output'];
    effectiveBranchId: Maybe<Scalars['String']['output']>;
    inheritedFromErpId: Maybe<Scalars['String']['output']>;
    isActive: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    ownBranchId: Maybe<Scalars['String']['output']>;
    parentErpId: Maybe<Scalars['String']['output']>;
    userCount: Scalars['Int']['output'];
};

export type Discount = {
    adjustmentSource: Scalars['String']['output'];
    amount: Scalars['Money']['output'];
    amountWithTax: Scalars['Money']['output'];
    description: Scalars['String']['output'];
    type: AdjustmentType;
};

export type DiscountFacetOption = {
    code: Scalars['String']['output'];
    name: Scalars['String']['output'];
    values: Array<DiscountFacetValueOption>;
};

export type DiscountFacetValueOption = {
    code: Scalars['String']['output'];
    name: Scalars['String']['output'];
};

export type DiscountGrant = {
    counterparties: Array<DiscountGrantCounterparty>;
    discountRuleId: Scalars['ID']['output'];
    id: Scalars['ID']['output'];
    scopeType: Scalars['String']['output'];
    validTo: Scalars['DateTime']['output'];
};

export type DiscountGrantCounterparty = {
    id: Scalars['ID']['output'];
    legalName: Scalars['String']['output'];
};

export type DiscountGrantForCustomer = {
    createdAt: Scalars['DateTime']['output'];
    facetValueCode: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    /** Human-facing business number — see DiscountGrant.number's own doc comment (discount-grant.entity.ts). */
    number: Scalars['String']['output'];
    percent: Scalars['Int']['output'];
    scopeType: Scalars['String']['output'];
    /** active | expiring-soon | expired — computed server-side, see DiscountGrantService.computeGrantStatus. */
    status: Scalars['String']['output'];
    validTo: Scalars['DateTime']['output'];
};

export type DiscountGrantForCustomerList = {
    items: Array<DiscountGrantForCustomer>;
    totalItems: Scalars['Int']['output'];
};

export type DiscountGrantForCustomerListOptions = {
    /** Substring match against the grant's own number (DiscountGrant.number). */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** active | expiring-soon | expired */
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type DiscountGrantInput = {
    counterpartyIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    facetCode?: InputMaybe<Scalars['String']['input']>;
    facetValueCode?: InputMaybe<Scalars['String']['input']>;
    justification: Scalars['String']['input'];
    minAmount?: InputMaybe<Scalars['Int']['input']>;
    minWeightKg?: InputMaybe<Scalars['Float']['input']>;
    percent: Scalars['Int']['input'];
    priceTypeCode: Scalars['String']['input'];
    supersedesDiscountRuleId?: InputMaybe<Scalars['String']['input']>;
    validFrom: Scalars['DateTime']['input'];
    validTo: Scalars['DateTime']['input'];
};

export type DiscountGrantRequestResult = {
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    status: Scalars['String']['output'];
};

/** take defaults to 50 and is capped at 200. */
export type DiscountListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type DiscountRegistryEntry = {
    counterpartyIds: Maybe<Array<Scalars['String']['output']>>;
    createdAt: Scalars['DateTime']['output'];
    discountRuleId: Maybe<Scalars['ID']['output']>;
    facetCode: Maybe<Scalars['String']['output']>;
    facetValueCode: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    justification: Maybe<Scalars['String']['output']>;
    /** Human-facing business number, taken when the request is filed; the grant it becomes keeps it. */
    number: Scalars['String']['output'];
    percent: Scalars['Int']['output'];
    priceTypeCode: Scalars['String']['output'];
    /** The DiscountRule.erpId the entry materializes into; a renewal names it. Null for ERP rules. */
    ruleErpId: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Scalars['DateTime']['output'];
    validTo: Scalars['DateTime']['output'];
};

export type DiscountRegistryEntryList = {
    items: Array<DiscountRegistryEntry>;
    totalItems: Scalars['Int']['output'];
};

/** Filtered on the server inside the caller's visible set; field names are a fixed whitelist. */
export type DiscountRegistryFilterParameter = {
    _and?: InputMaybe<Array<DiscountRegistryFilterParameter>>;
    _or?: InputMaybe<Array<DiscountRegistryFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    number?: InputMaybe<StringOperators>;
    percent?: InputMaybe<NumberOperators>;
    priceType?: InputMaybe<StringOperators>;
    productGroup?: InputMaybe<StringOperators>;
    /** active | expiring-soon | expired | pending | rejected */
    status?: InputMaybe<StringOperators>;
    validFrom?: InputMaybe<DateOperators>;
    validTo?: InputMaybe<DateOperators>;
};

export type DiscountRegistryListOptions = {
    /** Narrows to entries that apply to this customer: its own and the company-wide ones. */
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    filter?: InputMaybe<DiscountRegistryFilterParameter>;
    priceTypeCode?: InputMaybe<Scalars['String']['input']>;
    /** Substring match against the number, price type, product group and customer names. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<DiscountRegistrySortParameter>;
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type DiscountRegistrySortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    customer?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    percent?: InputMaybe<SortOrder>;
    priceType?: InputMaybe<SortOrder>;
    productGroup?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
    validFrom?: InputMaybe<SortOrder>;
    validTo?: InputMaybe<SortOrder>;
};

export type DiscountRule = {
    erpId: Scalars['String']['output'];
    facetCode: Maybe<Scalars['String']['output']>;
    facetValueCode: Maybe<Scalars['String']['output']>;
    giftProductErpId: Maybe<Scalars['String']['output']>;
    giftQuantity: Maybe<Scalars['Float']['output']>;
    id: Scalars['ID']['output'];
    minAmount: Maybe<Scalars['Int']['output']>;
    minWeightKg: Maybe<Scalars['Float']['output']>;
    operationKind: Maybe<Scalars['String']['output']>;
    percent: Scalars['Int']['output'];
    /** Null for a promo rule (issue #107) — those apply regardless of price type. */
    priceTypeCode: Maybe<Scalars['String']['output']>;
    /** Promo-rule fields (issue #107) — null for a facet/priceType-threshold rule. */
    triggerProductErpId: Maybe<Scalars['String']['output']>;
    triggerQuantity: Maybe<Scalars['Float']['output']>;
    validFrom: Scalars['DateTime']['output'];
    validTo: Scalars['DateTime']['output'];
};

export type DiscountRuleInput = {
    erpId: Scalars['String']['input'];
    facetCode?: InputMaybe<Scalars['String']['input']>;
    facetValueCode?: InputMaybe<Scalars['String']['input']>;
    minAmount?: InputMaybe<Scalars['Int']['input']>;
    minWeightKg?: InputMaybe<Scalars['Float']['input']>;
    percent: Scalars['Int']['input'];
    priceTypeCode: Scalars['String']['input'];
    validFrom: Scalars['DateTime']['input'];
    validTo: Scalars['DateTime']['input'];
};

export type DiscountRuleList = {
    items: Array<DiscountRule>;
    totalItems: Scalars['Int']['output'];
};

export type DiscountSetupCounterparty = {
    contractErpId: Maybe<Scalars['String']['output']>;
    /** Null when the recipient counterparty is not imported. */
    id: Maybe<Scalars['ID']['output']>;
    name: Scalars['String']['output'];
};

export type DiscountSetupCounts = {
    all: Scalars['Int']['output'];
    expired: Scalars['Int']['output'];
    expiringSoon: Scalars['Int']['output'];
    inactive: Scalars['Int']['output'];
    running: Scalars['Int']['output'];
    upcoming: Scalars['Int']['output'];
};

/** Filtered inside the caller's scope; customer matches the visible recipients, in/notIn by name, inGroup/notInGroup by group label. */
export type DiscountSetupFilterParameter = {
    _and?: InputMaybe<Array<DiscountSetupFilterParameter>>;
    customer?: InputMaybe<GroupStringOperators>;
    status?: InputMaybe<StringOperators>;
};

export type DiscountSetupList = {
    items: Array<DiscountSetupRow>;
    totalItems: Scalars['Int']['output'];
};

export type DiscountSetupListOptions = {
    /** Only setups naming this counterparty, plus the ones that apply to everyone. */
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    filter?: InputMaybe<DiscountSetupFilterParameter>;
    /** Document number (displayed or stored form) or a visible recipient's legal or short name. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Default: validFrom descending, then id descending. */
    sort?: InputMaybe<DiscountSetupSort>;
    /** running | expiring-soon | upcoming | expired | inactive; disjoint, so the counts add up. */
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

/** One ERP discount setup document; ERP-owned, identified by its document number. */
export type DiscountSetupRow = {
    allProducts: Scalars['Boolean']['output'];
    /** Only the recipients inside the caller's counterparty scope. */
    counterparties: Array<DiscountSetupCounterparty>;
    documentNumber: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    inactiveReason: Maybe<Scalars['String']['output']>;
    /** Negative is a markup. */
    percent: Scalars['Float']['output'];
    priceTypeCode: Maybe<Scalars['String']['output']>;
    /** Listed products; 0 for all products or a filter-mode selection. */
    productCount: Scalars['Int']['output'];
    /** list or filter */
    productMode: Scalars['String']['output'];
    /** Distinct recipient counterparties in total, in scope or not; 0 = applies to everyone. */
    recipientCount: Scalars['Int']['output'];
    status: Scalars['String']['output'];
    validFrom: Scalars['DateTime']['output'];
    validTo: Maybe<Scalars['DateTime']['output']>;
};

export type DiscountSetupSort = {
    direction: SortOrder;
    field: DiscountSetupSortField;
};

export type DiscountSetupSortField = 'documentNumber' | 'percent' | 'validFrom' | 'validTo';

export type Dispute = {
    amount: Scalars['Int']['output'];
    id: Scalars['ID']['output'];
    paymentId: Scalars['ID']['output'];
    status: Scalars['String']['output'];
    type: Scalars['String']['output'];
};

export type Document = {
    amount: Maybe<Scalars['Int']['output']>;
    counterpartyId: Scalars['ID']['output'];
    currencyCode: Maybe<Scalars['String']['output']>;
    fileUrl: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    issueDate: Scalars['DateTime']['output'];
    number: Scalars['String']['output'];
    orderId: Maybe<Scalars['ID']['output']>;
    /** Authorized download path of a generated PDF; null until ready. */
    pdfUrl: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
    type: Scalars['String']['output'];
};

export type DocumentList = {
    items: Array<Document>;
    totalItems: Scalars['Int']['output'];
};

export type DocumentListOptions = {
    /** The empty string stands for no customer or no group. */
    counterpartyIds?: InputMaybe<Array<Scalars['String']['input']>>;
    customerGroups?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeCounterpartyIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeCustomerGroups?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeStatuses?: InputMaybe<Array<Scalars['String']['input']>>;
    /** Substring match against the document's own number (ILIKE). */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    statuses?: InputMaybe<Array<Scalars['String']['input']>>;
    take?: InputMaybe<Scalars['Int']['input']>;
    type?: InputMaybe<Scalars['String']['input']>;
    /** Exact-match multi-select, populated from documentTypes — see that query's doc comment. */
    types?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type DuplicateEntityError = ErrorResult & {
    duplicationError: Scalars['String']['output'];
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type DuplicateEntityInput = {
    duplicatorInput: ConfigurableOperationInput;
    entityId: Scalars['ID']['input'];
    entityName: Scalars['String']['input'];
};

export type DuplicateEntityResult = DuplicateEntityError | DuplicateEntitySuccess;

export type DuplicateEntitySuccess = {
    newEntityId: Scalars['ID']['output'];
};

/** Returned when attempting to create a Customer with an email address already registered to an existing User. */
export type EmailAddressConflictError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned if no OrderLines have been specified for the operation */
export type EmptyOrderLineSelectionError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type EntityCustomFields = {
    customFields: Array<CustomFieldConfig>;
    entityName: Scalars['String']['output'];
};

export type EntityDuplicatorDefinition = {
    args: Array<ConfigArgDefinition>;
    code: Scalars['String']['output'];
    description: Scalars['String']['output'];
    forEntities: Array<Scalars['String']['output']>;
    requiresPermission: Array<Permission>;
};

export type EntityRefInput = {
    entityId: Scalars['ID']['input'];
    entityName: Scalars['String']['input'];
};

export type EntityVersion = {
    action: Scalars['String']['output'];
    administratorId: Maybe<Scalars['String']['output']>;
    changedFields: Maybe<Scalars['String']['output']>;
    comment: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    entityId: Scalars['String']['output'];
    entityName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
};

export type EntityVersionList = {
    items: Array<EntityVersion>;
    totalItems: Scalars['Int']['output'];
};

export type EntityVersionListOptions = {
    actions?: InputMaybe<Array<Scalars['String']['input']>>;
    /** The empty string stands for system-initiated changes (no administrator). */
    administratorIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    createdAfter?: InputMaybe<Scalars['DateTime']['input']>;
    createdBefore?: InputMaybe<Scalars['DateTime']['input']>;
    entityNames?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeActions?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeAdministratorIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    excludeEntityNames?: InputMaybe<Array<Scalars['String']['input']>>;
    /** Case-insensitive match on the changed fields or the comment */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ErpDocumentCounts = {
    customerClaims: Scalars['Int']['output'];
    orderCorrections: Scalars['Int']['output'];
    /** Zero when asked by order only: a power of attorney belongs to a contract. */
    powersOfAttorney: Scalars['Int']['output'];
    salesCorrections: Scalars['Int']['output'];
};

export type ErpDocumentFilter = {
    _and?: InputMaybe<Array<ErpDocumentFilter>>;
    amount?: InputMaybe<NumberOperators>;
    branchId?: InputMaybe<StringOperators>;
    comment?: InputMaybe<StringOperators>;
    /** Not available on order corrections. */
    contract?: InputMaybe<StringOperators>;
    counterpartyId?: InputMaybe<IdOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    customerInn?: InputMaybe<StringOperators>;
    date?: InputMaybe<DateOperators>;
    number?: InputMaybe<StringOperators>;
    orderCode?: InputMaybe<StringOperators>;
    orderId?: InputMaybe<IdOperators>;
    organization?: InputMaybe<StringOperators>;
    tradingPointId?: InputMaybe<StringOperators>;
};

/** Paging, search, filter and sort of an ERP document list; field names are a fixed whitelist. */
export type ErpDocumentListInput = {
    filter?: InputMaybe<ErpDocumentFilter>;
    /** Substring match against the document number, the order code, the customer name and INN. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<ErpDocumentSort>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

/** One ERP document row; names are resolved from the local catalogue, null when the soft link does not resolve. */
export type ErpDocumentListItem = {
    amount: Scalars['Money']['output'];
    comment: Maybe<Scalars['String']['output']>;
    contractName: Maybe<Scalars['String']['output']>;
    counterpartyId: Maybe<Scalars['ID']['output']>;
    counterpartyName: Maybe<Scalars['String']['output']>;
    currency: Maybe<Scalars['String']['output']>;
    date: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    lineCount: Scalars['Int']['output'];
    number: Scalars['String']['output'];
    orderCode: Maybe<Scalars['String']['output']>;
    orderId: Maybe<Scalars['ID']['output']>;
    organizationName: Maybe<Scalars['String']['output']>;
    /** First products of the document by line order, at most three. */
    productNames: Array<Scalars['String']['output']>;
};

export type ErpDocumentPage = {
    items: Array<ErpDocumentListItem>;
    totalItems: Scalars['Int']['output'];
};

export type ErpDocumentSort = {
    amount?: InputMaybe<SortOrder>;
    customer?: InputMaybe<SortOrder>;
    date?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
};

export type ErpPosition = {
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    parentErpId: Maybe<Scalars['String']['output']>;
};

export type ErpReconciliationIssue = {
    aggregateType: Scalars['String']['output'];
    detectedAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    issueType: Scalars['String']['output'];
    ourCount: Scalars['Int']['output'];
    resolution: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
    theirActiveCount: Scalars['Int']['output'];
    triggeredBy: Scalars['String']['output'];
    triggeredByAdministratorId: Maybe<Scalars['ID']['output']>;
};

export type ErpReconciliationIssueList = {
    items: Array<ErpReconciliationIssue>;
    totalItems: Scalars['Int']['output'];
};

export type ErpReconciliationKindState = {
    aggregateType: Scalars['String']['output'];
    /** Part of the gap upstream answered not_found for; a legitimate difference. */
    explainedGap: Scalars['Int']['output'];
    /** The predicate the local count and the upstream request share. */
    filter: Scalars['String']['output'];
    /** Upstream minus local. */
    gap: Scalars['Int']['output'];
    healAttempts: Scalars['Int']['output'];
    healDetail: Maybe<Scalars['String']['output']>;
    healOutcome: Maybe<Scalars['String']['output']>;
    /** true: republished for real; false: dry run only; null: never ran. */
    healRealRun: Maybe<Scalars['Boolean']['output']>;
    healRequestedAt: Maybe<Scalars['DateTime']['output']>;
    lastRunAt: Scalars['DateTime']['output'];
    ourCount: Scalars['Int']['output'];
    reason: Maybe<Scalars['String']['output']>;
    seedingAlarm: Scalars['Boolean']['output'];
    seedingSince: Maybe<Scalars['DateTime']['output']>;
    /** in-sync | seeding | converging | stalled */
    state: Scalars['String']['output'];
    theirCount: Scalars['Int']['output'];
};

export type ErpReconciliationRunResult = {
    checked: Scalars['Int']['output'];
    issuesFound: Scalars['Int']['output'];
    skipped: Array<Scalars['String']['output']>;
};

export type ErpUser = Node & {
    administratorId: Maybe<Scalars['ID']['output']>;
    departmentId: Maybe<Scalars['String']['output']>;
    email: Maybe<Scalars['String']['output']>;
    erpId: Scalars['String']['output'];
    firstSeenAt: Scalars['DateTime']['output'];
    fullName: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    lastSeenAt: Scalars['DateTime']['output'];
    position: Maybe<Scalars['String']['output']>;
    positionErpId: Maybe<Scalars['String']['output']>;
    roleSuggestion: Maybe<PositionRoleSuggestion>;
    status: Scalars['String']['output'];
};

export type ErpUserFilterParameter = {
    _and?: InputMaybe<Array<ErpUserFilterParameter>>;
    _or?: InputMaybe<Array<ErpUserFilterParameter>>;
    administratorId?: InputMaybe<IdOperators>;
    departmentId?: InputMaybe<StringOperators>;
    email?: InputMaybe<StringOperators>;
    erpId?: InputMaybe<StringOperators>;
    firstSeenAt?: InputMaybe<DateOperators>;
    fullName?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    lastSeenAt?: InputMaybe<DateOperators>;
    position?: InputMaybe<StringOperators>;
    positionErpId?: InputMaybe<StringOperators>;
    status?: InputMaybe<StringOperators>;
};

export type ErpUserList = PaginatedList & {
    items: Array<ErpUser>;
    totalItems: Scalars['Int']['output'];
};

export type ErpUserListOptions = {
    filter?: InputMaybe<ErpUserFilterParameter>;
    filterOperator?: InputMaybe<LogicalOperator>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<ErpUserSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ErpUserSortParameter = {
    administratorId?: InputMaybe<SortOrder>;
    departmentId?: InputMaybe<SortOrder>;
    email?: InputMaybe<SortOrder>;
    erpId?: InputMaybe<SortOrder>;
    firstSeenAt?: InputMaybe<SortOrder>;
    fullName?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastSeenAt?: InputMaybe<SortOrder>;
    position?: InputMaybe<SortOrder>;
    positionErpId?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
};

export type ErrorCode =
    | 'ALREADY_REFUNDED_ERROR'
    | 'CANCEL_ACTIVE_ORDER_ERROR'
    | 'CANCEL_PAYMENT_ERROR'
    | 'CHANNEL_DEFAULT_LANGUAGE_ERROR'
    | 'COUPON_CODE_EXPIRED_ERROR'
    | 'COUPON_CODE_INVALID_ERROR'
    | 'COUPON_CODE_LIMIT_ERROR'
    | 'CREATE_FULFILLMENT_ERROR'
    | 'DUPLICATE_ENTITY_ERROR'
    | 'EMAIL_ADDRESS_CONFLICT_ERROR'
    | 'EMPTY_ORDER_LINE_SELECTION_ERROR'
    | 'FACET_IN_USE_ERROR'
    | 'FULFILLMENT_STATE_TRANSITION_ERROR'
    | 'GUEST_CHECKOUT_ERROR'
    | 'INELIGIBLE_SHIPPING_METHOD_ERROR'
    | 'INSUFFICIENT_STOCK_ERROR'
    | 'INSUFFICIENT_STOCK_ON_HAND_ERROR'
    | 'INVALID_CREDENTIALS_ERROR'
    | 'INVALID_FULFILLMENT_HANDLER_ERROR'
    | 'ITEMS_ALREADY_FULFILLED_ERROR'
    | 'LANGUAGE_NOT_AVAILABLE_ERROR'
    | 'MANUAL_PAYMENT_STATE_ERROR'
    | 'MIME_TYPE_ERROR'
    | 'MISSING_CONDITIONS_ERROR'
    | 'MULTIPLE_ORDER_ERROR'
    | 'NATIVE_AUTH_STRATEGY_ERROR'
    | 'NEGATIVE_QUANTITY_ERROR'
    | 'NOTHING_TO_REFUND_ERROR'
    | 'NO_ACTIVE_ORDER_ERROR'
    | 'NO_CHANGES_SPECIFIED_ERROR'
    | 'ORDER_INTERCEPTOR_ERROR'
    | 'ORDER_LIMIT_ERROR'
    | 'ORDER_MODIFICATION_ERROR'
    | 'ORDER_MODIFICATION_STATE_ERROR'
    | 'ORDER_STATE_TRANSITION_ERROR'
    | 'PAYMENT_METHOD_MISSING_ERROR'
    | 'PAYMENT_ORDER_MISMATCH_ERROR'
    | 'PAYMENT_STATE_TRANSITION_ERROR'
    | 'PRODUCT_OPTION_GROUP_IN_USE_ERROR'
    | 'PRODUCT_OPTION_IN_USE_ERROR'
    | 'QUANTITY_TOO_GREAT_ERROR'
    | 'REFUND_AMOUNT_ERROR'
    | 'REFUND_ORDER_STATE_ERROR'
    | 'REFUND_PAYMENT_ID_MISSING_ERROR'
    | 'REFUND_STATE_TRANSITION_ERROR'
    | 'SETTLE_PAYMENT_ERROR'
    | 'TWO_FACTOR_ERROR'
    | 'UNKNOWN_ERROR';

export type ErrorResult = {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type ExchangeChannel = {
    /** ingest | pull | ack */
    channel: Scalars['String']['output'];
    lastActivityAt: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
    streams: Array<ExchangeStream>;
};

export type ExchangeDegradedBy = {
    channel: Scalars['String']['output'];
    entity: Maybe<Scalars['String']['output']>;
    reasonCode: Scalars['String']['output'];
    scope: Scalars['String']['output'];
    since: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
};

export type ExchangeFailures = {
    inboxFailedLast24h: Maybe<Scalars['Int']['output']>;
    outboundRejectedLast24h: Maybe<Scalars['Int']['output']>;
    outboxFailedLast24h: Maybe<Scalars['Int']['output']>;
    status: Scalars['String']['output'];
};

export type ExchangeHealth = {
    channels: Array<ExchangeChannel>;
    degradedBy: Array<ExchangeDegradedBy>;
    failures: ExchangeFailures;
    generatedAt: Scalars['String']['output'];
    /** Active mapping errors, read only while the publish channel is not OK. */
    mappingErrors: Array<ExchangeMappingError>;
    /** Null when the Integration Service does not report the publish channel (older version). */
    publish: Maybe<ExchangePublishChannel>;
    resync: ExchangeResync;
    /** Per-scope status; empty when the Integration Service does not report scopes. */
    scopes: Array<ExchangeScope>;
    status: Scalars['String']['output'];
};

export type ExchangeHealthReport = {
    health: Maybe<ExchangeHealth>;
    polledAt: Maybe<Scalars['DateTime']['output']>;
    /** Set only when state is UNKNOWN: NOT_CONFIGURED | UNAUTHORIZED | TIMEOUT | UNREACHABLE | SERVER_ERROR | BAD_RESPONSE | NEVER_POLLED | STALE */
    reason: Maybe<Scalars['String']['output']>;
    /** OK | DEGRADED | DOWN | UNKNOWN */
    state: Scalars['String']['output'];
};

export type ExchangeMappingError = {
    code: Scalars['String']['output'];
    /** The stream the problem belongs to. */
    kind: Scalars['String']['output'];
    lastSeenAt: Maybe<Scalars['String']['output']>;
    message: Scalars['String']['output'];
    occurrences: Maybe<Scalars['Int']['output']>;
};

export type ExchangePublishAggregate = {
    /** The published entity (outbox aggregate type). */
    aggregateType: Scalars['String']['output'];
    deadLetteredLast24h: Maybe<Scalars['Int']['output']>;
    lastPublishedAt: Maybe<Scalars['String']['output']>;
    mappingErrorCodes: Array<Scalars['String']['output']>;
    mappingErrorsLast24h: Maybe<Scalars['Int']['output']>;
    oldestPendingAgeSeconds: Maybe<Scalars['Int']['output']>;
    pending: Maybe<Scalars['Int']['output']>;
    status: Scalars['String']['output'];
};

export type ExchangePublishChannel = {
    aggregates: Array<ExchangePublishAggregate>;
    lastActivityAt: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
};

export type ExchangeResync = {
    acknowledgedLast24h: Maybe<Scalars['Int']['output']>;
    delivered: Maybe<Scalars['Int']['output']>;
    open: Array<ExchangeResyncSignal>;
    pending: Maybe<Scalars['Int']['output']>;
    rejectedLast24h: Maybe<Scalars['Int']['output']>;
};

export type ExchangeResyncSignal = {
    createdAt: Scalars['String']['output'];
    dryRun: Scalars['Boolean']['output'];
    id: Scalars['String']['output'];
    status: Scalars['String']['output'];
    stream: Scalars['String']['output'];
};

export type ExchangeScope = {
    channels: Array<Scalars['String']['output']>;
    /** onec-exchange | publication | parity | database; unknown codes are possible */
    scope: Scalars['String']['output'];
    /** OK | DEGRADED | DOWN | UNKNOWN */
    status: Scalars['String']['output'];
    summary: Maybe<Scalars['String']['output']>;
};

export type ExchangeStream = {
    entityType: Scalars['String']['output'];
    /** Ingest: failed inbox rows. Ack: commands the ERP rejected. Pull: null. */
    failedLast24h: Maybe<Scalars['Int']['output']>;
    lastActivityAt: Maybe<Scalars['String']['output']>;
    oldestAgeSeconds: Maybe<Scalars['Int']['output']>;
    /** Ingest/pull: rows or commands pending. Ack: commands delivered and not yet acknowledged. */
    pending: Maybe<Scalars['Int']['output']>;
    /** OK | DEGRADED | DOWN */
    status: Scalars['String']['output'];
    stream: Scalars['String']['output'];
};

export type ExpiringContract = {
    counterpartyId: Scalars['ID']['output'];
    counterpartyName: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Maybe<Scalars['String']['output']>;
    number: Scalars['String']['output'];
    organizationId: Scalars['String']['output'];
    status: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Maybe<Scalars['String']['output']>;
    validTo: Scalars['String']['output'];
};

export type ExpiringContractFilterParameter = {
    _and?: InputMaybe<Array<ExpiringContractFilterParameter>>;
    counterpartyId?: InputMaybe<StringOperators>;
    counterpartyName?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    number?: InputMaybe<StringOperators>;
    organizationId?: InputMaybe<StringOperators>;
    validTo?: InputMaybe<DateOperators>;
};

export type ExpiringContractList = {
    items: Array<ExpiringContract>;
    totalItems: Scalars['Int']['output'];
};

export type ExpiringContractListOptions = {
    filter?: InputMaybe<ExpiringContractFilterParameter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<ExpiringContractSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ExpiringContractSortParameter = {
    counterpartyName?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    validTo?: InputMaybe<SortOrder>;
};

export type ExpiringDiscountGrantList = {
    items: Array<DiscountGrant>;
    totalItems: Scalars['Int']['output'];
};

/** Filtered inside the caller's visible orders and sales plans; field names are a fixed whitelist. */
export type ExternalApprovalFilterParameter = {
    _and?: InputMaybe<Array<ExternalApprovalFilterParameter>>;
    _or?: InputMaybe<Array<ExternalApprovalFilterParameter>>;
    approvalId?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    documentId?: InputMaybe<StringOperators>;
    documentNumber?: InputMaybe<StringOperators>;
    state?: InputMaybe<StringOperators>;
    subject?: InputMaybe<StringOperators>;
    type?: InputMaybe<StringOperators>;
};

export type ExternalApprovalHealth = {
    oldestWaitingSeconds: Maybe<Scalars['Int']['output']>;
    problems: Array<ExternalApprovalProblem>;
    /** More problem rows exist than the list shows. */
    problemsTruncated: Scalars['Boolean']['output'];
    requests: ExternalApprovalRequestCounts;
    results: ExternalApprovalResultCounts;
};

export type ExternalApprovalList = {
    items: Array<ExternalApprovalListItem>;
    totalItems: Scalars['Int']['output'];
};

export type ExternalApprovalListItem = {
    /** Card in the approvals service; null until the service has answered with an approval id. */
    approvalUrl: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    /** Controls of a credit request: limit-exceeded (amount) and/or overdue (term); null for other kinds. */
    creditTriggers: Maybe<Array<Scalars['String']['output']>>;
    /** Order id (orders and reservation terms) or sales plan id. */
    documentId: Maybe<Scalars['ID']['output']>;
    /** Order code or plan part number. */
    documentNumber: Maybe<Scalars['String']['output']>;
    /** For a failed request: rejected-body (the service refused the body, change the order) or retrying (delivery problem, retried). */
    failureKind: Maybe<Scalars['String']['output']>;
    httpStatus: Maybe<Scalars['Int']['output']>;
    /** The request uuid. */
    id: Scalars['ID']['output'];
    requestNumber: Maybe<Scalars['String']['output']>;
    /** queued, waiting, approved, rejected, returned, cancelled, not-required or failed. */
    state: Scalars['String']['output'];
    /** Counterparty of an order, department of a plan part. */
    subject: Maybe<Scalars['String']['output']>;
    /** order, plan or reservation (a manual reservation term of an order). */
    type: Scalars['String']['output'];
};

export type ExternalApprovalListOptions = {
    filter?: InputMaybe<ExternalApprovalFilterParameter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<ExternalApprovalSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ExternalApprovalProblem = {
    /** Last send error or the decision detail, as received, without the code. */
    detail: Maybe<Scalars['String']['output']>;
    httpStatus: Maybe<Scalars['Int']['output']>;
    kind: ExternalApprovalProblemKind;
    orderCode: Scalars['String']['output'];
    orderId: Scalars['ID']['output'];
    /** Stable approval reason code of an order awaiting a manager decision; null for other kinds. */
    reasonCode: Maybe<Scalars['String']['output']>;
    requestNumber: Maybe<Scalars['String']['output']>;
    since: Scalars['DateTime']['output'];
};

export type ExternalApprovalProblemKind =
    | 'FAILED_REQUEST'
    | 'NEEDS_MANAGER_DECISION'
    | 'WAITING_TOO_LONG';

export type ExternalApprovalRequestCounts = {
    accepted: Scalars['Int']['output'];
    approved: Scalars['Int']['output'];
    cancelled: Scalars['Int']['output'];
    failed: Scalars['Int']['output'];
    notRequired: Scalars['Int']['output'];
    queued: Scalars['Int']['output'];
    rejected: Scalars['Int']['output'];
    returned: Scalars['Int']['output'];
    sent: Scalars['Int']['output'];
    /** Accepted by the service and still without a result. */
    waiting: Scalars['Int']['output'];
};

export type ExternalApprovalResultCounts = {
    applied: Scalars['Int']['output'];
    /** Result rows that are errors (the single list lives in the result entity). */
    errors: Scalars['Int']['output'];
    /** Results of another source's approvals; informational, never an error. */
    foreign: Scalars['Int']['output'];
    rejected: Scalars['Int']['output'];
    stale: Scalars['Int']['output'];
};

export type ExternalApprovalSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    documentNumber?: InputMaybe<SortOrder>;
    state?: InputMaybe<SortOrder>;
    subject?: InputMaybe<SortOrder>;
    type?: InputMaybe<SortOrder>;
};

export type Facet = Node & {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    isPrivate: Scalars['Boolean']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    translations: Array<FacetTranslation>;
    updatedAt: Scalars['DateTime']['output'];
    /** Returns a paginated, sortable, filterable list of the Facet's values. Added in v2.1.0. */
    valueList: FacetValueList;
    values: Array<FacetValue>;
};

export type FacetValueListArgs = {
    options?: InputMaybe<FacetValueListOptions>;
};

export type FacetFilterParameter = {
    _and?: InputMaybe<Array<FacetFilterParameter>>;
    _or?: InputMaybe<Array<FacetFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    isPrivate?: InputMaybe<BooleanOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type FacetInUseError = ErrorResult & {
    errorCode: ErrorCode;
    facetCode: Scalars['String']['output'];
    message: Scalars['String']['output'];
    productCount: Scalars['Int']['output'];
    variantCount: Scalars['Int']['output'];
};

export type FacetList = PaginatedList & {
    items: Array<Facet>;
    totalItems: Scalars['Int']['output'];
};

export type FacetListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<FacetFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<FacetSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type FacetSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type FacetTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type FacetTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type FacetValue = Node & {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    facet: Facet;
    facetId: Scalars['ID']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    translations: Array<FacetValueTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

/**
 * Used to construct boolean expressions for filtering search results
 * by FacetValue ID. Examples:
 *
 * * ID=1 OR ID=2: `{ facetValueFilters: [{ or: [1,2] }] }`
 * * ID=1 AND ID=2: `{ facetValueFilters: [{ and: 1 }, { and: 2 }] }`
 * * ID=1 AND (ID=2 OR ID=3): `{ facetValueFilters: [{ and: 1 }, { or: [2,3] }] }`
 */
export type FacetValueFilterInput = {
    and?: InputMaybe<Scalars['ID']['input']>;
    or?: InputMaybe<Array<Scalars['ID']['input']>>;
};

export type FacetValueFilterParameter = {
    _and?: InputMaybe<Array<FacetValueFilterParameter>>;
    _or?: InputMaybe<Array<FacetValueFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    facetId?: InputMaybe<IdOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type FacetValueList = PaginatedList & {
    items: Array<FacetValue>;
    totalItems: Scalars['Int']['output'];
};

export type FacetValueListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<FacetValueFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<FacetValueSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

/**
 * Which FacetValues are present in the products returned
 * by the search, and in what quantity.
 */
export type FacetValueResult = {
    count: Scalars['Int']['output'];
    facetValue: FacetValue;
};

export type FacetValueSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    facetId?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type FacetValueTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type FacetValueTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type FadingCustomer = {
    /** Net of returns, without VAT, over the window of the list. */
    amount: Scalars['Money']['output'];
    /** Null when the customer is no longer known here. */
    counterpartyId: Maybe<Scalars['ID']['output']>;
    counterpartyName: Scalars['String']['output'];
    cycleBasis: Maybe<FadingCycleBasis>;
    /** The cycle the state is judged by: own median gap, blended with the group cycle, or the group cycle alone. */
    cycleDays: Maybe<Scalars['Float']['output']>;
    daysSinceLast: Scalars['Int']['output'];
    lastShipmentDate: Maybe<Scalars['DateTime']['output']>;
    /** Null with fewer than two shipment days. */
    medianGapDays: Maybe<Scalars['Float']['output']>;
    responsibleNames: Array<Scalars['String']['output']>;
    shipmentDays: Scalars['Int']['output'];
    state: FadingState;
    territoryNames: Array<Scalars['String']['output']>;
};

export type FadingCustomerFilterParameter = {
    _and?: InputMaybe<Array<FadingCustomerFilterParameter>>;
    _or?: InputMaybe<Array<FadingCustomerFilterParameter>>;
    /** The administrator id of the responsible person; a chosen person stands for the whole team. */
    assigneeId?: InputMaybe<StringOperators>;
    shortName?: InputMaybe<GroupStringOperators>;
    territoryName?: InputMaybe<StringOperators>;
};

export type FadingCustomerList = {
    items: Array<FadingCustomer>;
    outcome: FadingOutcome;
    /** Customers of the caller's scope after the filters, with or without shipments. */
    scopeCustomers: Scalars['Int']['output'];
    /** Over the whole filtered set, whatever states are chosen. */
    stateCounts: Array<FadingStateCount>;
    /** Customers in the chosen states. */
    totalItems: Scalars['Int']['output'];
};

export type FadingCustomerListOptions = {
    filter?: InputMaybe<FadingCustomerFilterParameter>;
    /** Substring of the customer name or ERP id. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Without it the largest gap since the last shipment comes first. */
    sort?: InputMaybe<FadingCustomerSort>;
    /** Empty means every state. */
    states?: InputMaybe<Array<FadingState>>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type FadingCustomerSort = {
    dir: SortOrder;
    field: FadingSortField;
};

export type FadingCycleBasis = 'FALLBACK' | 'HYBRID' | 'OWN';

/** OK, or why no rows came: the analytics service is not configured, unavailable or the list is too large. */
export type FadingOutcome = 'NOT_CONFIGURED' | 'OK' | 'TOO_LARGE' | 'UNAVAILABLE';

export type FadingSortField = 'daysSince' | 'gapsSinceLast' | 'lastShipmentDate';

/** The state of a customer by its own shipment rhythm, as the analytics service decides it. */
export type FadingState = 'ACTIVE' | 'FADING' | 'LOST' | 'NEW';

export type FadingStateCount = {
    customers: Scalars['Int']['output'];
    state: FadingState;
};

export type FailedIntegrationInboxEvent = {
    attempts: Scalars['Int']['output'];
    entityId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    lastError: Maybe<Scalars['String']['output']>;
    stream: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type FailedIntegrationInboxEventList = {
    items: Array<FailedIntegrationInboxEvent>;
    totalItems: Scalars['Int']['output'];
};

export type FailedIntegrationInboxEventListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type FloatCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max: Maybe<Scalars['Float']['output']>;
    min: Maybe<Scalars['Float']['output']>;
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    step: Maybe<Scalars['Float']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type FloatStructFieldConfig = StructField & {
    description: Maybe<Array<LocalizedString>>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max: Maybe<Scalars['Float']['output']>;
    min: Maybe<Scalars['Float']['output']>;
    name: Scalars['String']['output'];
    step: Maybe<Scalars['Float']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type FloorPriceEntry = {
    price: Scalars['Float']['output'];
    variantId: Scalars['ID']['output'];
};

export type FulfillOrderInput = {
    handler: ConfigurableOperationInput;
    lines: Array<OrderLineInput>;
};

export type Fulfillment = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    lines: Array<FulfillmentLine>;
    method: Scalars['String']['output'];
    nextStates: Array<Scalars['String']['output']>;
    state: Scalars['String']['output'];
    /** @deprecated Use the `lines` field instead */
    summary: Array<FulfillmentLine>;
    trackingCode: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

export type FulfillmentLine = {
    fulfillment: Fulfillment;
    fulfillmentId: Scalars['ID']['output'];
    orderLine: OrderLine;
    orderLineId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
};

/** Returned when there is an error in transitioning the Fulfillment state */
export type FulfillmentStateTransitionError = ErrorResult & {
    errorCode: ErrorCode;
    fromState: Scalars['String']['output'];
    message: Scalars['String']['output'];
    toState: Scalars['String']['output'];
    transitionError: Scalars['String']['output'];
};

export type GeoConfig = {
    defaultLatitude: Maybe<Scalars['Float']['output']>;
    defaultLongitude: Maybe<Scalars['Float']['output']>;
    defaultProvider: Maybe<Scalars['String']['output']>;
    defaultZoom: Maybe<Scalars['Int']['output']>;
    providers: Array<GeoProviderInfo>;
};

export type GeoProviderInfo = {
    key: Scalars['String']['output'];
    params: Maybe<Scalars['String']['output']>;
    publicKey: Maybe<Scalars['String']['output']>;
};

export type GlobalFlag = 'FALSE' | 'INHERIT' | 'TRUE';

export type GlobalSearchGroup = {
    items: Array<GlobalSearchItem>;
    kind: Scalars['String']['output'];
};

export type GlobalSearchItem = {
    counterpartyId: Maybe<Scalars['ID']['output']>;
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    status: Maybe<Scalars['String']['output']>;
    subtitle: Maybe<Scalars['String']['output']>;
    title: Scalars['String']['output'];
};

export type GlobalSettings = {
    availableLanguages: Array<LanguageCode>;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<GlobalSettingsCustomFields>;
    id: Scalars['ID']['output'];
    outOfStockThreshold: Scalars['Int']['output'];
    serverConfig: ServerConfig;
    trackInventory: Scalars['Boolean']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type GlobalSettingsCustomFields = {
    autoReserveOnPlacement: Maybe<Scalars['Boolean']['output']>;
    contractExpiringDays: Maybe<Scalars['Int']['output']>;
    contractMaxTermMonths: Maybe<Scalars['Int']['output']>;
    creditWarningPercent: Maybe<Scalars['Int']['output']>;
    defaultBranchId: Maybe<Scalars['String']['output']>;
    defaultLanguage: Maybe<Scalars['String']['output']>;
    deferredOrderMaxAgeDays: Maybe<Scalars['Int']['output']>;
    externalOrderRetentionMonths: Maybe<Scalars['Int']['output']>;
    organizationSplitEnabled: Maybe<Scalars['Boolean']['output']>;
    pickingWorkStages: Maybe<Array<Scalars['String']['output']>>;
    settlementRetentionMonths: Maybe<Scalars['Int']['output']>;
    stockTierLowMax: Maybe<Scalars['Int']['output']>;
    stockTierMediumMax: Maybe<Scalars['Int']['output']>;
};

export type GrantedRetroBonus = Node & {
    accrualKind: Maybe<Scalars['String']['output']>;
    accrualKindLabel: Maybe<Scalars['String']['output']>;
    amount: Scalars['Float']['output'];
    createdAt: Scalars['DateTime']['output'];
    discountDocumentErpId: Maybe<Scalars['String']['output']>;
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    /** Opaque ERP classifier text — no fixed value set, never mapped. */
    operationKind: Maybe<Scalars['String']['output']>;
    orderErpId: Maybe<Scalars['String']['output']>;
    percent: Scalars['Float']['output'];
    productErpId: Scalars['String']['output'];
    quantity: Scalars['Float']['output'];
    recipientCounterpartyErpId: Scalars['String']['output'];
    sourceCounterpartyErpId: Scalars['String']['output'];
    sourceDocumentErpId: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type GrantedRetroBonusFilterParameter = {
    _and?: InputMaybe<Array<GrantedRetroBonusFilterParameter>>;
    _or?: InputMaybe<Array<GrantedRetroBonusFilterParameter>>;
    accrualKind?: InputMaybe<StringOperators>;
    accrualKindLabel?: InputMaybe<StringOperators>;
    amount?: InputMaybe<NumberOperators>;
    createdAt?: InputMaybe<DateOperators>;
    discountDocumentErpId?: InputMaybe<StringOperators>;
    erpId?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    /** Opaque ERP classifier text — no fixed value set, never mapped. */
    operationKind?: InputMaybe<StringOperators>;
    orderErpId?: InputMaybe<StringOperators>;
    percent?: InputMaybe<NumberOperators>;
    productErpId?: InputMaybe<StringOperators>;
    quantity?: InputMaybe<NumberOperators>;
    recipientCounterpartyErpId?: InputMaybe<StringOperators>;
    sourceCounterpartyErpId?: InputMaybe<StringOperators>;
    sourceDocumentErpId?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type GrantedRetroBonusList = PaginatedList & {
    items: Array<GrantedRetroBonus>;
    totalItems: Scalars['Int']['output'];
};

export type GrantedRetroBonusListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<GrantedRetroBonusFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<GrantedRetroBonusSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type GrantedRetroBonusSortParameter = {
    accrualKind?: InputMaybe<SortOrder>;
    accrualKindLabel?: InputMaybe<SortOrder>;
    amount?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    discountDocumentErpId?: InputMaybe<SortOrder>;
    erpId?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    /** Opaque ERP classifier text — no fixed value set, never mapped. */
    operationKind?: InputMaybe<SortOrder>;
    orderErpId?: InputMaybe<SortOrder>;
    percent?: InputMaybe<SortOrder>;
    productErpId?: InputMaybe<SortOrder>;
    quantity?: InputMaybe<SortOrder>;
    recipientCounterpartyErpId?: InputMaybe<SortOrder>;
    sourceCounterpartyErpId?: InputMaybe<SortOrder>;
    sourceDocumentErpId?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

/** Gross profit fact: sale lines of the figure, those with a cost, and those whose cost is an estimate. */
export type GrossProfitCoverage = {
    linesEstimated: Scalars['Int']['output'];
    linesTotal: Scalars['Int']['output'];
    linesWithCost: Scalars['Int']['output'];
};

/** String operators plus the customer-group pair: inGroup and notInGroup take group labels. */
export type GroupStringOperators = {
    contains?: InputMaybe<Scalars['String']['input']>;
    eq?: InputMaybe<Scalars['String']['input']>;
    in?: InputMaybe<Array<Scalars['String']['input']>>;
    inGroup?: InputMaybe<Array<Scalars['String']['input']>>;
    isNull?: InputMaybe<Scalars['Boolean']['input']>;
    notContains?: InputMaybe<Scalars['String']['input']>;
    notEq?: InputMaybe<Scalars['String']['input']>;
    notIn?: InputMaybe<Array<Scalars['String']['input']>>;
    notInGroup?: InputMaybe<Array<Scalars['String']['input']>>;
    regex?: InputMaybe<Scalars['String']['input']>;
};

/** Returned when attempting to set the Customer on a guest checkout when the configured GuestCheckoutStrategy does not allow it. */
export type GuestCheckoutError = ErrorResult & {
    errorCode: ErrorCode;
    errorDetail: Scalars['String']['output'];
    message: Scalars['String']['output'];
};

export type HistoryEntry = Node & {
    administrator: Maybe<Administrator>;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    data: Scalars['JSON']['output'];
    id: Scalars['ID']['output'];
    isPublic: Scalars['Boolean']['output'];
    type: HistoryEntryType;
    updatedAt: Scalars['DateTime']['output'];
};

export type HistoryEntryFilterParameter = {
    _and?: InputMaybe<Array<HistoryEntryFilterParameter>>;
    _or?: InputMaybe<Array<HistoryEntryFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    isPublic?: InputMaybe<BooleanOperators>;
    type?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type HistoryEntryList = PaginatedList & {
    items: Array<HistoryEntry>;
    totalItems: Scalars['Int']['output'];
};

export type HistoryEntryListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<HistoryEntryFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<HistoryEntrySortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type HistoryEntrySortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type HistoryEntryType =
    | 'CUSTOMER_ADDED_TO_GROUP'
    | 'CUSTOMER_ADDRESS_CREATED'
    | 'CUSTOMER_ADDRESS_DELETED'
    | 'CUSTOMER_ADDRESS_UPDATED'
    | 'CUSTOMER_DETAIL_UPDATED'
    | 'CUSTOMER_EMAIL_UPDATE_REQUESTED'
    | 'CUSTOMER_EMAIL_UPDATE_VERIFIED'
    | 'CUSTOMER_NOTE'
    | 'CUSTOMER_PASSWORD_RESET_REQUESTED'
    | 'CUSTOMER_PASSWORD_RESET_VERIFIED'
    | 'CUSTOMER_PASSWORD_UPDATED'
    | 'CUSTOMER_REGISTERED'
    | 'CUSTOMER_REMOVED_FROM_GROUP'
    | 'CUSTOMER_VERIFIED'
    | 'ORDER_CANCELLATION'
    | 'ORDER_COUPON_APPLIED'
    | 'ORDER_COUPON_REMOVED'
    | 'ORDER_CURRENCY_UPDATED'
    | 'ORDER_CUSTOMER_UPDATED'
    | 'ORDER_FULFILLMENT'
    | 'ORDER_FULFILLMENT_TRANSITION'
    | 'ORDER_MODIFIED'
    | 'ORDER_NOTE'
    | 'ORDER_PAYMENT_TRANSITION'
    | 'ORDER_REFUND_TRANSITION'
    | 'ORDER_STATE_TRANSITION';

/** Operators for filtering on a list of ID fields */
export type IdListOperators = {
    inList: Scalars['ID']['input'];
};

/** Operators for filtering on an ID field */
export type IdOperators = {
    eq?: InputMaybe<Scalars['String']['input']>;
    in?: InputMaybe<Array<Scalars['String']['input']>>;
    isNull?: InputMaybe<Scalars['Boolean']['input']>;
    notEq?: InputMaybe<Scalars['String']['input']>;
    notIn?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type ImportInfo = {
    errors: Maybe<Array<Scalars['String']['output']>>;
    imported: Scalars['Int']['output'];
    processed: Scalars['Int']['output'];
};

export type InboxReplayOutcome =
    | 'FAILED'
    | 'NOT_FAILED'
    | 'NOT_FOUND'
    | 'REPLAYED'
    /** The message could not be decoded and has no entity id to replay — dismiss it instead. */
    | 'UNDECODABLE'
    | 'UNSUPPORTED';

/** Returned when attempting to set a ShippingMethod for which the Order is not eligible */
export type IneligibleShippingMethodError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned when attempting to add more items to the Order than are available */
export type InsufficientStockError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    order: Order;
    quantityAvailable: Scalars['Int']['output'];
};

/**
 * Returned if attempting to create a Fulfillment when there is insufficient
 * stockOnHand of a ProductVariant to satisfy the requested quantity.
 */
export type InsufficientStockOnHandError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    productVariantId: Scalars['ID']['output'];
    productVariantName: Scalars['String']['output'];
    stockOnHand: Scalars['Int']['output'];
};

export type IntCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max: Maybe<Scalars['Int']['output']>;
    min: Maybe<Scalars['Int']['output']>;
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    step: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type IntStructFieldConfig = StructField & {
    description: Maybe<Array<LocalizedString>>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max: Maybe<Scalars['Int']['output']>;
    min: Maybe<Scalars['Int']['output']>;
    name: Scalars['String']['output'];
    step: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type IntegrationInboxBacklogByStream = {
    dependencyMissing: Scalars['Int']['output'];
    failed: Scalars['Int']['output'];
    pending: Scalars['Int']['output'];
    processing: Scalars['Int']['output'];
    stream: Scalars['String']['output'];
};

/** Inbox row that needs attention: dead-lettered (failed) or recorded as a no-op. Never carries the payload. */
export type IntegrationInboxIssue = Node & {
    attempts: Scalars['Int']['output'];
    /** True when the row is failed and can be dismissed by a human (#212) — e.g. undecodable. */
    dismissable: Scalars['Boolean']['output'];
    entityId: Scalars['String']['output'];
    firstFailedAt: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    lastError: Maybe<Scalars['String']['output']>;
    outcome: Maybe<Scalars['String']['output']>;
    outcomeReason: Maybe<Scalars['String']['output']>;
    /** True when the row is failed and Integration Service can replay its entity. */
    replayable: Scalars['Boolean']['output'];
    /** Which consumer produced the row: erp, or a registered provider such as approvals. */
    source: Scalars['String']['output'];
    status: Scalars['String']['output'];
    stream: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type IntegrationInboxIssueFilterParameter = {
    _and?: InputMaybe<Array<IntegrationInboxIssueFilterParameter>>;
    _or?: InputMaybe<Array<IntegrationInboxIssueFilterParameter>>;
    attempts?: InputMaybe<NumberOperators>;
    /** True when the row is failed and can be dismissed by a human (#212) — e.g. undecodable. */
    dismissable?: InputMaybe<BooleanOperators>;
    entityId?: InputMaybe<StringOperators>;
    firstFailedAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    lastError?: InputMaybe<StringOperators>;
    outcome?: InputMaybe<StringOperators>;
    outcomeReason?: InputMaybe<StringOperators>;
    /** True when the row is failed and Integration Service can replay its entity. */
    replayable?: InputMaybe<BooleanOperators>;
    source?: InputMaybe<StringOperators>;
    status?: InputMaybe<StringOperators>;
    stream?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type IntegrationInboxIssueList = PaginatedList & {
    items: Array<IntegrationInboxIssue>;
    totalItems: Scalars['Int']['output'];
    /** True when more rows matched than totalItems counts: read totalItems as 'at least'. */
    totalItemsCapped: Scalars['Boolean']['output'];
};

export type IntegrationInboxIssueListOptions = {
    filter?: InputMaybe<IntegrationInboxIssueFilterParameter>;
    filterOperator?: InputMaybe<LogicalOperator>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<IntegrationInboxIssueSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type IntegrationInboxIssueSortParameter = {
    attempts?: InputMaybe<SortOrder>;
    entityId?: InputMaybe<SortOrder>;
    firstFailedAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastError?: InputMaybe<SortOrder>;
    outcome?: InputMaybe<SortOrder>;
    outcomeReason?: InputMaybe<SortOrder>;
    /** Which consumer produced the row: erp, or a registered provider such as approvals. */
    source?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
    stream?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type IntegrationInboxReplayResult = {
    entityId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    message: Maybe<Scalars['String']['output']>;
    outcome: InboxReplayOutcome;
    stream: Scalars['String']['output'];
};

export type IntegrationOutboxHealth = {
    eventType: Scalars['String']['output'];
    failed: Scalars['Int']['output'];
    /** Sends held by an order check policy (not counted in skipped). */
    held: Scalars['Int']['output'];
    lastError: Maybe<Scalars['String']['output']>;
    lastErrorAt: Maybe<Scalars['DateTime']['output']>;
    lastPublishedAt: Maybe<Scalars['DateTime']['output']>;
    lastSkipReason: Maybe<Scalars['String']['output']>;
    oldestPendingAt: Maybe<Scalars['DateTime']['output']>;
    pending: Scalars['Int']['output'];
    /** contract = schema from the shared contract package, local = this plugin's own copy. */
    schemaSource: Maybe<Scalars['String']['output']>;
    /** Events that could not be built and were never published (issue #200). */
    skipped: Scalars['Int']['output'];
};

/** Outbox row that needs attention: failed (publish gave up) or skipped (event could not be built). Never carries the payload. */
export type IntegrationOutboxProblem = Node & {
    createdAt: Scalars['DateTime']['output'];
    eventId: Scalars['String']['output'];
    eventType: Scalars['String']['output'];
    firstFailedAt: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    lastError: Maybe<Scalars['String']['output']>;
    lastErrorAt: Maybe<Scalars['DateTime']['output']>;
    nextRetryAt: Maybe<Scalars['DateTime']['output']>;
    retryCount: Scalars['Int']['output'];
    status: Scalars['String']['output'];
    /** Identifier of what the event is about (the order id for order.confirmed). */
    subjectId: Maybe<Scalars['String']['output']>;
};

export type IntegrationOutboxProblemFilterParameter = {
    _and?: InputMaybe<Array<IntegrationOutboxProblemFilterParameter>>;
    _or?: InputMaybe<Array<IntegrationOutboxProblemFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    eventId?: InputMaybe<StringOperators>;
    eventType?: InputMaybe<StringOperators>;
    firstFailedAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    lastError?: InputMaybe<StringOperators>;
    lastErrorAt?: InputMaybe<DateOperators>;
    nextRetryAt?: InputMaybe<DateOperators>;
    retryCount?: InputMaybe<NumberOperators>;
    status?: InputMaybe<StringOperators>;
    /** Identifier of what the event is about (the order id for order.confirmed). */
    subjectId?: InputMaybe<StringOperators>;
};

export type IntegrationOutboxProblemList = PaginatedList & {
    items: Array<IntegrationOutboxProblem>;
    totalItems: Scalars['Int']['output'];
    /** True when more rows matched than totalItems counts: read totalItems as 'at least'. */
    totalItemsCapped: Scalars['Boolean']['output'];
};

export type IntegrationOutboxProblemListOptions = {
    filter?: InputMaybe<IntegrationOutboxProblemFilterParameter>;
    filterOperator?: InputMaybe<LogicalOperator>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<IntegrationOutboxProblemSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type IntegrationOutboxProblemSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    eventId?: InputMaybe<SortOrder>;
    eventType?: InputMaybe<SortOrder>;
    firstFailedAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastError?: InputMaybe<SortOrder>;
    lastErrorAt?: InputMaybe<SortOrder>;
    nextRetryAt?: InputMaybe<SortOrder>;
    retryCount?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
    /** Identifier of what the event is about (the order id for order.confirmed). */
    subjectId?: InputMaybe<SortOrder>;
};

export type IntegrationStreamHealth = {
    consumed: Scalars['Boolean']['output'];
    /** Applied messages whose contact step was rolled back in the last 24 h (issue #332); re-seed or resume the stream from the ERP side, or wait for the entity's next event. */
    contactFailures24h: Scalars['Int']['output'];
    /** Rows parked because a referenced entity has not arrived yet; retried automatically, not an alert. */
    dependencyMissing: Scalars['Int']['output'];
    /** NOT_CONSUMED | NOT_IN_CONTRACT | UNKNOWN_STREAM, null when the stream is consistent. */
    drift: Maybe<Scalars['String']['output']>;
    failed: Scalars['Int']['output'];
    ignoredReason: Maybe<Scalars['String']['output']>;
    inContract: Scalars['Boolean']['output'];
    lag: Maybe<KafkaTopicLag>;
    lastContactFailure: Maybe<Scalars['String']['output']>;
    lastNoopReason: Maybe<Scalars['String']['output']>;
    /** Messages the handler deliberately did nothing for in the last 24 h (issue #200). */
    noop24h: Scalars['Int']['output'];
    oldestPendingAt: Maybe<Scalars['DateTime']['output']>;
    pending: Scalars['Int']['output'];
    processing: Scalars['Int']['output'];
    /** Failed rows whose replay was requested and that wait for the replayed event to be processed. */
    replayPending: Scalars['Int']['output'];
    stream: Scalars['String']['output'];
    topic: Maybe<Scalars['String']['output']>;
};

export type IntegrationStreamHealthReport = {
    contractVersion: Scalars['String']['output'];
    streams: Array<IntegrationStreamHealth>;
    versionDrift: ContractVersionDrift;
};

/** Returned if the user authentication credentials are not valid */
export type InvalidCredentialsError = ErrorResult & {
    authenticationError: Scalars['String']['output'];
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned if the specified FulfillmentHandler code is not valid */
export type InvalidFulfillmentHandlerError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned if the specified items are already part of a Fulfillment */
export type ItemsAlreadyFulfilledError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Job = Node & {
    attempts: Scalars['Int']['output'];
    createdAt: Scalars['DateTime']['output'];
    data: Maybe<Scalars['JSON']['output']>;
    duration: Scalars['Int']['output'];
    error: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    isSettled: Scalars['Boolean']['output'];
    progress: Scalars['Float']['output'];
    queueName: Scalars['String']['output'];
    result: Maybe<Scalars['JSON']['output']>;
    retries: Scalars['Int']['output'];
    settledAt: Maybe<Scalars['DateTime']['output']>;
    startedAt: Maybe<Scalars['DateTime']['output']>;
    state: JobState;
};

export type JobBufferSize = {
    bufferId: Scalars['String']['output'];
    size: Scalars['Int']['output'];
};

export type JobFilterParameter = {
    _and?: InputMaybe<Array<JobFilterParameter>>;
    _or?: InputMaybe<Array<JobFilterParameter>>;
    attempts?: InputMaybe<NumberOperators>;
    createdAt?: InputMaybe<DateOperators>;
    duration?: InputMaybe<NumberOperators>;
    id?: InputMaybe<IdOperators>;
    isSettled?: InputMaybe<BooleanOperators>;
    progress?: InputMaybe<NumberOperators>;
    queueName?: InputMaybe<StringOperators>;
    retries?: InputMaybe<NumberOperators>;
    settledAt?: InputMaybe<DateOperators>;
    startedAt?: InputMaybe<DateOperators>;
    state?: InputMaybe<StringOperators>;
};

export type JobList = PaginatedList & {
    items: Array<Job>;
    totalItems: Scalars['Int']['output'];
};

export type JobListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<JobFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<JobSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type JobQueue = {
    name: Scalars['String']['output'];
    running: Scalars['Boolean']['output'];
};

export type JobSortParameter = {
    attempts?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    duration?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    progress?: InputMaybe<SortOrder>;
    queueName?: InputMaybe<SortOrder>;
    retries?: InputMaybe<SortOrder>;
    settledAt?: InputMaybe<SortOrder>;
    startedAt?: InputMaybe<SortOrder>;
};

/**
 * @description
 * The state of a Job in the JobQueue
 *
 * @docsCategory common
 */
export type JobState = 'CANCELLED' | 'COMPLETED' | 'FAILED' | 'PENDING' | 'RETRYING' | 'RUNNING';

export type KafkaTopicLag = {
    partitions: Array<KafkaTopicLagPartition>;
    polledAt: Scalars['DateTime']['output'];
    stream: Scalars['String']['output'];
    topic: Scalars['String']['output'];
    totalLag: Maybe<Scalars['String']['output']>;
};

export type KafkaTopicLagPartition = {
    committedOffset: Maybe<Scalars['String']['output']>;
    endOffset: Scalars['String']['output'];
    lag: Maybe<Scalars['String']['output']>;
    partition: Scalars['Int']['output'];
};

/**
 * @description
 * Languages in the form of a ISO 639-1 language code with optional
 * region or script modifier (e.g. de_AT). The selection available is based
 * on the [Unicode CLDR summary list](https://unicode-org.github.io/cldr-staging/charts/37/summary/root.html)
 * and includes the major spoken languages of the world and any widely-used variants.
 *
 * @docsCategory common
 */
export type LanguageCode =
    /** Afrikaans */
    | 'af'
    /** Akan */
    | 'ak'
    /** Amharic */
    | 'am'
    /** Arabic */
    | 'ar'
    /** Assamese */
    | 'as'
    /** Azerbaijani */
    | 'az'
    /** Belarusian */
    | 'be'
    /** Bulgarian */
    | 'bg'
    /** Bambara */
    | 'bm'
    /** Bangla */
    | 'bn'
    /** Tibetan */
    | 'bo'
    /** Breton */
    | 'br'
    /** Bosnian */
    | 'bs'
    /** Catalan */
    | 'ca'
    /** Chechen */
    | 'ce'
    /** Corsican */
    | 'co'
    /** Czech */
    | 'cs'
    /** Church Slavic */
    | 'cu'
    /** Welsh */
    | 'cy'
    /** Danish */
    | 'da'
    /** German */
    | 'de'
    /** Austrian German */
    | 'de_AT'
    /** Swiss High German */
    | 'de_CH'
    /** Dzongkha */
    | 'dz'
    /** Ewe */
    | 'ee'
    /** Greek */
    | 'el'
    /** English */
    | 'en'
    /** Australian English */
    | 'en_AU'
    /** Canadian English */
    | 'en_CA'
    /** British English */
    | 'en_GB'
    /** American English */
    | 'en_US'
    /** Esperanto */
    | 'eo'
    /** Spanish */
    | 'es'
    /** European Spanish */
    | 'es_ES'
    /** Mexican Spanish */
    | 'es_MX'
    /** Estonian */
    | 'et'
    /** Basque */
    | 'eu'
    /** Persian */
    | 'fa'
    /** Dari */
    | 'fa_AF'
    /** Fulah */
    | 'ff'
    /** Finnish */
    | 'fi'
    /** Faroese */
    | 'fo'
    /** French */
    | 'fr'
    /** Canadian French */
    | 'fr_CA'
    /** Swiss French */
    | 'fr_CH'
    /** Western Frisian */
    | 'fy'
    /** Irish */
    | 'ga'
    /** Scottish Gaelic */
    | 'gd'
    /** Galician */
    | 'gl'
    /** Gujarati */
    | 'gu'
    /** Manx */
    | 'gv'
    /** Hausa */
    | 'ha'
    /** Hebrew */
    | 'he'
    /** Hindi */
    | 'hi'
    /** Croatian */
    | 'hr'
    /** Haitian Creole */
    | 'ht'
    /** Hungarian */
    | 'hu'
    /** Armenian */
    | 'hy'
    /** Interlingua */
    | 'ia'
    /** Indonesian */
    | 'id'
    /** Igbo */
    | 'ig'
    /** Sichuan Yi */
    | 'ii'
    /** Icelandic */
    | 'is'
    /** Italian */
    | 'it'
    /** Japanese */
    | 'ja'
    /** Javanese */
    | 'jv'
    /** Georgian */
    | 'ka'
    /** Kikuyu */
    | 'ki'
    /** Kazakh */
    | 'kk'
    /** Kalaallisut */
    | 'kl'
    /** Khmer */
    | 'km'
    /** Kannada */
    | 'kn'
    /** Korean */
    | 'ko'
    /** Kashmiri */
    | 'ks'
    /** Kurdish */
    | 'ku'
    /** Cornish */
    | 'kw'
    /** Kyrgyz */
    | 'ky'
    /** Latin */
    | 'la'
    /** Luxembourgish */
    | 'lb'
    /** Ganda */
    | 'lg'
    /** Lingala */
    | 'ln'
    /** Lao */
    | 'lo'
    /** Lithuanian */
    | 'lt'
    /** Luba-Katanga */
    | 'lu'
    /** Latvian */
    | 'lv'
    /** Malagasy */
    | 'mg'
    /** Maori */
    | 'mi'
    /** Macedonian */
    | 'mk'
    /** Malayalam */
    | 'ml'
    /** Mongolian */
    | 'mn'
    /** Marathi */
    | 'mr'
    /** Malay */
    | 'ms'
    /** Maltese */
    | 'mt'
    /** Burmese */
    | 'my'
    /** Norwegian Bokmål */
    | 'nb'
    /** North Ndebele */
    | 'nd'
    /** Nepali */
    | 'ne'
    /** Dutch */
    | 'nl'
    /** Flemish */
    | 'nl_BE'
    /** Norwegian Nynorsk */
    | 'nn'
    /** Nyanja */
    | 'ny'
    /** Oromo */
    | 'om'
    /** Odia */
    | 'or'
    /** Ossetic */
    | 'os'
    /** Punjabi */
    | 'pa'
    /** Polish */
    | 'pl'
    /** Pashto */
    | 'ps'
    /** Portuguese */
    | 'pt'
    /** Brazilian Portuguese */
    | 'pt_BR'
    /** European Portuguese */
    | 'pt_PT'
    /** Quechua */
    | 'qu'
    /** Romansh */
    | 'rm'
    /** Rundi */
    | 'rn'
    /** Romanian */
    | 'ro'
    /** Moldavian */
    | 'ro_MD'
    /** Russian */
    | 'ru'
    /** Kinyarwanda */
    | 'rw'
    /** Sanskrit */
    | 'sa'
    /** Sindhi */
    | 'sd'
    /** Northern Sami */
    | 'se'
    /** Sango */
    | 'sg'
    /** Sinhala */
    | 'si'
    /** Slovak */
    | 'sk'
    /** Slovenian */
    | 'sl'
    /** Samoan */
    | 'sm'
    /** Shona */
    | 'sn'
    /** Somali */
    | 'so'
    /** Albanian */
    | 'sq'
    /** Serbian */
    | 'sr'
    /** Southern Sotho */
    | 'st'
    /** Sundanese */
    | 'su'
    /** Swedish */
    | 'sv'
    /** Swahili */
    | 'sw'
    /** Congo Swahili */
    | 'sw_CD'
    /** Tamil */
    | 'ta'
    /** Telugu */
    | 'te'
    /** Tajik */
    | 'tg'
    /** Thai */
    | 'th'
    /** Tigrinya */
    | 'ti'
    /** Turkmen */
    | 'tk'
    /** Tongan */
    | 'to'
    /** Turkish */
    | 'tr'
    /** Tatar */
    | 'tt'
    /** Uyghur */
    | 'ug'
    /** Ukrainian */
    | 'uk'
    /** Urdu */
    | 'ur'
    /** Uzbek */
    | 'uz'
    /** Vietnamese */
    | 'vi'
    /** Volapük */
    | 'vo'
    /** Wolof */
    | 'wo'
    /** Xhosa */
    | 'xh'
    /** Yiddish */
    | 'yi'
    /** Yoruba */
    | 'yo'
    /** Chinese */
    | 'zh'
    /** Simplified Chinese */
    | 'zh_Hans'
    /** Traditional Chinese */
    | 'zh_Hant'
    /** Zulu */
    | 'zu';

/** Returned if attempting to set a Channel's defaultLanguageCode to a language which is not enabled in GlobalSettings */
export type LanguageNotAvailableError = ErrorResult & {
    errorCode: ErrorCode;
    languageCode: Scalars['String']['output'];
    message: Scalars['String']['output'];
};

/** Shortens a legal-form phrase in the payment QR recipient name only; the printed name stays full. */
export type LegalNameAbbreviation = Node & {
    abbreviation: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    phrase: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
    uuid: Scalars['String']['output'];
};

export type LegalNameAbbreviationFilterParameter = {
    _and?: InputMaybe<Array<LegalNameAbbreviationFilterParameter>>;
    _or?: InputMaybe<Array<LegalNameAbbreviationFilterParameter>>;
    abbreviation?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    phrase?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    uuid?: InputMaybe<StringOperators>;
};

export type LegalNameAbbreviationInput = {
    abbreviation: Scalars['String']['input'];
    phrase: Scalars['String']['input'];
};

export type LegalNameAbbreviationList = PaginatedList & {
    items: Array<LegalNameAbbreviation>;
    totalItems: Scalars['Int']['output'];
};

export type LegalNameAbbreviationListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<LegalNameAbbreviationFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<LegalNameAbbreviationSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type LegalNameAbbreviationSortParameter = {
    abbreviation?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    phrase?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    uuid?: InputMaybe<SortOrder>;
};

export type LocaleStringCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    length: Maybe<Scalars['Int']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    pattern: Maybe<Scalars['String']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type LocaleTextCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type LocalizedString = {
    languageCode: LanguageCode;
    value: Scalars['String']['output'];
};

export type LogicalOperator = 'AND' | 'OR';

export type ManagerAgingBuckets = {
    notDueMinor: Scalars['Money']['output'];
    overdue1to30Minor: Scalars['Money']['output'];
    overdue31to60Minor: Scalars['Money']['output'];
    overdueOver60Minor: Scalars['Money']['output'];
};

/**
 * Analytics of one manager over the customers the caller may see; customersTotal counts all assigned customers,
 * customersVisible the ones inside the caller's scope.
 */
export type ManagerCard = {
    administratorId: Scalars['ID']['output'];
    administratorName: Scalars['String']['output'];
    computedAt: Scalars['DateTime']['output'];
    currency: Scalars['String']['output'];
    customersTotal: Scalars['Int']['output'];
    customersVisible: Scalars['Int']['output'];
    dynamics: ManagerDynamics;
    lost: ManagerLostCustomers;
    openOrders: Scalars['Int']['output'];
    receivables: ManagerReceivables;
    sales: ManagerSales;
};

export type ManagerDebtor = {
    counterpartyId: Scalars['ID']['output'];
    debtMinor: Scalars['Money']['output'];
    name: Scalars['String']['output'];
    overdueMinor: Scalars['Money']['output'];
};

export type ManagerDynamics = {
    current: ManagerDynamicsPoint;
    /** First day with rolled-up turnover; comparisons that start earlier are incomplete. */
    historyStartsAt: Maybe<Scalars['String']['output']>;
    previous: ManagerDynamicsPoint;
    previousYear: ManagerDynamicsPoint;
};

export type ManagerDynamicsPoint = {
    active: Scalars['Int']['output'];
    lost: Scalars['Int']['output'];
    newCustomers: Scalars['Int']['output'];
    returned: Scalars['Int']['output'];
};

export type ManagerLostCustomer = {
    counterpartyId: Scalars['ID']['output'];
    idleDays: Scalars['Int']['output'];
    lastSaleDay: Scalars['String']['output'];
    name: Scalars['String']['output'];
    turnover12mMinor: Scalars['Money']['output'];
};

export type ManagerLostCustomers = {
    count60: Scalars['Int']['output'];
    count90: Scalars['Int']['output'];
    count180: Scalars['Int']['output'];
    rows: Array<ManagerLostCustomer>;
    thresholdDays: Scalars['Int']['output'];
};

export type ManagerReceivables = {
    aging: ManagerAgingBuckets;
    debtMinor: Scalars['Money']['output'];
    overdueMinor: Scalars['Money']['output'];
    topDebtors: Array<ManagerDebtor>;
};

export type ManagerSales = {
    /** Net turnover of 12 months per sales document; null without a sales document. */
    averageCheckMinor: Maybe<Scalars['Money']['output']>;
    /** Last 30 days against the 30 before. */
    last30: ManagerSalesComparison;
    /** Month to date against the same days of the previous month. */
    monthToDayVsPrevMonth: ManagerSalesComparison;
    /** Month to date against the same days of the same month a year ago. */
    monthToDayVsPrevYear: ManagerSalesComparison;
    saleDocuments12m: Scalars['Int']['output'];
    yearToDay: ManagerSalesComparison;
};

export type ManagerSalesComparison = {
    currentMinor: Scalars['Money']['output'];
    previousMinor: Scalars['Money']['output'];
};

export type ManualPaymentInput = {
    metadata?: InputMaybe<Scalars['JSON']['input']>;
    method: Scalars['String']['input'];
    orderId: Scalars['ID']['input'];
    transactionId?: InputMaybe<Scalars['String']['input']>;
};

/**
 * Returned when a call to addManualPaymentToOrder is made but the Order
 * is not in the required state.
 */
export type ManualPaymentStateError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Manufacturer = {
    externalId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    name: Maybe<Scalars['String']['output']>;
};

export type MimeTypeError = ErrorResult & {
    errorCode: ErrorCode;
    fileName: Scalars['String']['output'];
    message: Scalars['String']['output'];
    mimeType: Scalars['String']['output'];
};

/** Returned if a PromotionCondition has neither a couponCode nor any conditions set */
export type MissingConditionsError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type ModifyOrderInput = {
    addItems?: InputMaybe<Array<AddItemInput>>;
    adjustOrderLines?: InputMaybe<Array<OrderLineInput>>;
    couponCodes?: InputMaybe<Array<Scalars['String']['input']>>;
    dryRun: Scalars['Boolean']['input'];
    note?: InputMaybe<Scalars['String']['input']>;
    options?: InputMaybe<ModifyOrderOptions>;
    orderId: Scalars['ID']['input'];
    /**
     * Deprecated in v2.2.0. Use `refunds` instead to allow multiple refunds to be
     * applied in the case that multiple payment methods have been used on the order.
     */
    refund?: InputMaybe<AdministratorRefundInput>;
    refunds?: InputMaybe<Array<AdministratorRefundInput>>;
    /** Added in v2.2 */
    shippingMethodIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    surcharges?: InputMaybe<Array<SurchargeInput>>;
    updateBillingAddress?: InputMaybe<UpdateOrderAddressInput>;
    updateShippingAddress?: InputMaybe<UpdateOrderAddressInput>;
};

export type ModifyOrderOptions = {
    freezePromotions?: InputMaybe<Scalars['Boolean']['input']>;
    recalculateShipping?: InputMaybe<Scalars['Boolean']['input']>;
};

export type ModifyOrderResult =
    | CouponCodeExpiredError
    | CouponCodeInvalidError
    | CouponCodeLimitError
    | IneligibleShippingMethodError
    | InsufficientStockError
    | NegativeQuantityError
    | NoChangesSpecifiedError
    | Order
    | OrderLimitError
    | OrderModificationStateError
    | PaymentMethodMissingError
    | RefundPaymentIdMissingError;

export type MoneyAmount = {
    amount: Scalars['Int']['output'];
    currencyCode: Scalars['String']['output'];
};

export type MoveCollectionInput = {
    collectionId: Scalars['ID']['input'];
    index: Scalars['Int']['input'];
    parentId: Scalars['ID']['input'];
};

/** Returned if an operation has specified OrderLines from multiple Orders */
export type MultipleOrderError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Mutation = {
    acceptTradingPointChange: TradingPointChange;
    activateCounterpartyPortalAccess: Customer;
    addCounterpartyTeamMember: CounterpartyTeamMember;
    /** Add Customers to a CustomerGroup */
    addCustomersToGroup: CustomerGroup;
    addFulfillmentToOrder: AddFulfillmentToOrderResult;
    /** Adds an item to the draft Order. */
    addItemToDraftOrder: UpdateOrderItemsResult;
    /**
     * Used to manually create a new Payment against an Order.
     * This can be used by an Administrator when an Order is in the ArrangingPayment state.
     *
     * It is also used when a completed Order
     * has been modified (using `modifyOrder`) and the price has increased. The extra payment
     * can then be manually arranged by the administrator, and the details used to create a new
     * Payment.
     */
    addManualPaymentToOrder: AddManualPaymentToOrderResult;
    /** Add members to a Zone */
    addMembersToZone: Zone;
    addNoteToCustomer: Customer;
    addNoteToOrder: Order;
    /** Add an OptionGroup to a Product */
    addOptionGroupToProduct: Product;
    /** Adds a position by its exact article (SKU); an existing line of the same product grows. */
    addOrderLineBySku: Scalars['Boolean']['output'];
    /** Adds up to 500 members; whole months, no overlap with the same member. */
    addSalesSliceMembers: Array<SalesSliceMember>;
    /** A primary member starts today, a product member at the start of the next plan period. */
    addTerritoryMembers: Array<TerritoryMember>;
    /** Adjusts a draft OrderLine. If custom fields are defined on the OrderLine entity, a third argument 'customFields' of type `OrderLineCustomFieldsInput` will be available. */
    adjustDraftOrderLine: UpdateOrderItemsResult;
    applyCounterpartyPortalAccessChanges: Array<CounterpartyPortalAccessChangeResult>;
    /** Applies the given coupon code to the draft Order */
    applyCouponCodeToDraftOrder: ApplyCouponCodeResult;
    /** Adds the gained products from the previewed day (EditTerritories, territory scope); refused when the day or the gained set changed. */
    applyTerritoryRangeGain: TerritoryRangeGainApplied;
    /** Assign assets to channel */
    assignAssetsToChannel: Array<Asset>;
    /** Assigns Collections to the specified Channel */
    assignCollectionsToChannel: Array<Collection>;
    assignCustomerToCounterparty: Scalars['Boolean']['output'];
    /** Assigns Facets to the specified Channel */
    assignFacetsToChannel: Array<Facet>;
    /** Assigns PaymentMethods to the specified Channel */
    assignPaymentMethodsToChannel: Array<PaymentMethod>;
    /** Assigns ProductOptionGroups to the specified Channel */
    assignProductOptionGroupsToChannel: Array<ProductOptionGroup>;
    /** Assigns ProductVariants to the specified Channel */
    assignProductVariantsToChannel: Array<ProductVariant>;
    /** Assigns all ProductVariants of Product to the specified Channel */
    assignProductsToChannel: Array<Product>;
    /** Assigns Promotions to the specified Channel */
    assignPromotionsToChannel: Array<Promotion>;
    /** Assign a Role to an Administrator */
    assignRoleToAdministrator: Administrator;
    /** Assigns ShippingMethods to the specified Channel */
    assignShippingMethodsToChannel: Array<ShippingMethod>;
    /** Assigns StockLocations to the specified Channel */
    assignStockLocationsToChannel: Array<StockLocation>;
    /** Authenticates the user using a named authentication strategy */
    authenticate: AuthenticationResult;
    bulkUpsertDiscountRules: Scalars['Int']['output'];
    bulkUpsertPriceEntries: Scalars['Int']['output'];
    cancelJob: Job;
    cancelOrder: CancelOrderResult;
    /** Cancel an order on behalf of staff; same condition as the customer. */
    cancelOrderAsStaff: OrderCancelResult;
    cancelPayment: CancelPaymentResult;
    cancelSalesPlanDraft: SalesPlanVersion;
    cancelTerritoryTransferRequest: TerritoryTransferRequest;
    /** Staff edits before confirmation (#233); need ConfirmOrder, refused after a reservation, ERP registration or payment. */
    changeOrderLineQuantity: Scalars['Boolean']['output'];
    /** Touches only the named lines below one line: upserts edit an existing line (lineId) or create a new one (key, parentLineId or parentKey, default the target), removeLineIds delete a line with what is below it. */
    changeSalesPlanLinesUnder: SalesPlanVersion;
    clearDepartmentBranch: Scalars['Boolean']['output'];
    /** Closes a territory with no customers, range rules or transfers in progress; it stays in history. */
    closeTerritory: Territory;
    /** An inactive customer leaves a primary territory today; a product member ends at the next plan period. */
    closeTerritoryMembers: Array<TerritoryMember>;
    completeOidcSignIn: OidcSignInResult;
    completeTwoFactorRecovery: CompleteTwoFactorRecoveryResult;
    /** Files the typed term for approval; the order is reserved once approved. An already reserved order is only stamped and returned. */
    confirmOrder: Array<Reservation>;
    /** Marks the order's cash or bank-transfer payment (or the one given by paymentId) as received (Settled), recording who and when; a repeat is a no-op. */
    confirmPaymentReceived: Order;
    confirmTwoFactorEnrolment: ConfirmTwoFactorEnrolmentResult;
    /** Create a new Administrator */
    createAdministrator: Administrator;
    createAdministratorFromErpUser: Administrator;
    /**
     * Generates a new API-Key and attaches it to an Administrator.
     * Returns the generated API-Key.
     * API-Keys cannot be viewed again after creation.
     */
    createApiKey: CreateApiKeyResult;
    /** Create a new Asset */
    createAssets: Array<CreateAssetResult>;
    createBranch: Branch;
    /** Create a new Channel */
    createChannel: CreateChannelResult;
    /** Stores a popup the caller saw as their own notification; an identical one within a minute is returned, not duplicated (#348). */
    createClientNotification: Maybe<Notification>;
    /** Create a new Collection */
    createCollection: Collection;
    createContract: Contract;
    createContractCommitment: ContractCommitment;
    /** Create a new Country */
    createCountry: Country;
    /** Create a new Customer. If a password is provided, a new User will also be created an linked to the Customer. */
    createCustomer: CreateCustomerResult;
    /** Create a new Address and associate it with the Customer specified by customerId */
    createCustomerAddress: Address;
    /** Create a new CustomerGroup */
    createCustomerGroup: CustomerGroup;
    /** Creates a draft Order */
    createDraftOrder: Order;
    /** Create a new Facet */
    createFacet: Facet;
    /** Create a single FacetValue */
    createFacetValue: FacetValue;
    /** Create one or more FacetValues */
    createFacetValues: Array<FacetValue>;
    createLegalNameAbbreviation: LegalNameAbbreviation;
    createPartner: Partner;
    /** Create existing PaymentMethod */
    createPaymentMethod: PaymentMethod;
    /** Create a new Product */
    createProduct: Product;
    /** Create a new ProductOption within a ProductOptionGroup */
    createProductOption: ProductOption;
    /** Create a new ProductOptionGroup */
    createProductOptionGroup: ProductOptionGroup;
    /** Create a set of ProductVariants based on the OptionGroups assigned to the given Product */
    createProductVariants: Array<Maybe<ProductVariant>>;
    createPromotion: CreatePromotionResult;
    /** Create a new Province */
    createProvince: Province;
    /** Create a new Role */
    createRole: Role;
    createSalesChannel: SalesChannel;
    createSalesPlan: SalesPlan;
    createSalesPlanKpi: SalesPlanKpi;
    createSalesSliceSet: SalesSliceSet;
    /** Create a new Seller */
    createSeller: Seller;
    /** Create a new ShippingMethod */
    createShippingMethod: ShippingMethod;
    createStockLocation: StockLocation;
    /** Create a new Tag */
    createTag: Tag;
    /** Create a new TaxCategory */
    createTaxCategory: TaxCategory;
    /** Create a new TaxRate */
    createTaxRate: TaxRate;
    createTerritory: Territory;
    createTerritoryProductTransferRequest: TerritoryTransferRequest;
    createTerritoryTransferRequest: TerritoryTransferRequest;
    /** Create a new Zone */
    createZone: Zone;
    deactivateContractCommitment: ContractCommitment;
    deactivateCounterpartyPortalAccess: Customer;
    /** Delete an Administrator */
    deleteAdministrator: DeletionResponse;
    /** Delete multiple Administrators */
    deleteAdministrators: Array<DeletionResponse>;
    /** Deletes API-Keys */
    deleteApiKeys: Array<DeletionResponse>;
    /** Delete an Asset */
    deleteAsset: DeletionResponse;
    /** Delete multiple Assets */
    deleteAssets: DeletionResponse;
    /** Delete a Channel */
    deleteChannel: DeletionResponse;
    /** Delete multiple Channels */
    deleteChannels: Array<DeletionResponse>;
    /** Delete a Collection and all of its descendants */
    deleteCollection: DeletionResponse;
    /** Delete multiple Collections and all of their descendants */
    deleteCollections: Array<DeletionResponse>;
    deleteContractFile: Scalars['Boolean']['output'];
    /** Delete multiple Countries */
    deleteCountries: Array<DeletionResponse>;
    /** Delete a Country */
    deleteCountry: DeletionResponse;
    /** Delete a Customer */
    deleteCustomer: DeletionResponse;
    /** Update an existing Address */
    deleteCustomerAddress: Success;
    /** Delete a CustomerGroup */
    deleteCustomerGroup: DeletionResponse;
    /** Delete multiple CustomerGroups */
    deleteCustomerGroups: Array<DeletionResponse>;
    deleteCustomerNote: DeletionResponse;
    /** Deletes Customers */
    deleteCustomers: Array<DeletionResponse>;
    /** Deletes a draft Order */
    deleteDraftOrder: DeletionResponse;
    /** Delete an existing Facet */
    deleteFacet: DeletionResponse;
    /** Delete one or more FacetValues */
    deleteFacetValues: Array<DeletionResponse>;
    /** Delete multiple existing Facets */
    deleteFacets: Array<DeletionResponse>;
    deleteLegalNameAbbreviation: Scalars['Boolean']['output'];
    deleteOrderNote: DeletionResponse;
    /** Delete a PaymentMethod */
    deletePaymentMethod: DeletionResponse;
    /** Delete multiple PaymentMethods */
    deletePaymentMethods: Array<DeletionResponse>;
    deletePositionRoleRule: Scalars['Boolean']['output'];
    /** Delete a Product */
    deleteProduct: DeletionResponse;
    /** Delete a ProductOption */
    deleteProductOption: DeletionResponse;
    /** Delete a ProductOptionGroup */
    deleteProductOptionGroup: DeletionResponse;
    /** Delete multiple ProductOptionGroups */
    deleteProductOptionGroups: Array<DeletionResponse>;
    /** Delete a ProductVariant */
    deleteProductVariant: DeletionResponse;
    /** Delete multiple ProductVariants */
    deleteProductVariants: Array<DeletionResponse>;
    /** Delete multiple Products */
    deleteProducts: Array<DeletionResponse>;
    deletePromotion: DeletionResponse;
    deletePromotions: Array<DeletionResponse>;
    /** Delete a Province */
    deleteProvince: DeletionResponse;
    /** Delete an existing Role */
    deleteRole: DeletionResponse;
    /** Delete multiple Roles */
    deleteRoles: Array<DeletionResponse>;
    /** Delete a Seller */
    deleteSeller: DeletionResponse;
    /** Delete multiple Sellers */
    deleteSellers: Array<DeletionResponse>;
    /** Delete a ShippingMethod */
    deleteShippingMethod: DeletionResponse;
    /** Delete multiple ShippingMethods */
    deleteShippingMethods: Array<DeletionResponse>;
    deleteStockLocation: DeletionResponse;
    deleteStockLocations: Array<DeletionResponse>;
    deleteTableView: Scalars['Boolean']['output'];
    /** Delete an existing Tag */
    deleteTag: DeletionResponse;
    /** Deletes multiple TaxCategories */
    deleteTaxCategories: Array<DeletionResponse>;
    /** Deletes a TaxCategory */
    deleteTaxCategory: DeletionResponse;
    /** Delete a TaxRate */
    deleteTaxRate: DeletionResponse;
    /** Delete multiple TaxRates */
    deleteTaxRates: Array<DeletionResponse>;
    /** Deletes a territory nothing was ever recorded under (customers, range, transfers, violations, plans). */
    deleteTerritory: Scalars['Boolean']['output'];
    /** Delete a Zone */
    deleteZone: DeletionResponse;
    /** Delete a Zone */
    deleteZones: Array<DeletionResponse>;
    /** Resolves a failed inbox row that can never be replayed (e.g. undecodable, no entity id) with a required reason; the row leaves the failures list permanently. Needs RecoverIntegrationEvents. */
    dismissFailedIntegrationInbox: Scalars['Boolean']['output'];
    /** Records that a listed product range change or territory transfer (changeUuid is its uuid) does not affect this plan; same scope as submitting a revision. A repeat keeps the first comment; RANGE_CHANGE_NOT_PENDING when the change is already answered. */
    dismissSalesPlanRangeChange: Scalars['Boolean']['output'];
    /**
     * Duplicate an existing entity using a specific EntityDuplicator.
     * Since v2.2.0.
     */
    duplicateEntity: DuplicateEntityResult;
    endAllSessions: Scalars['Boolean']['output'];
    endOtherSessions: Scalars['Boolean']['output'];
    /** Ends a member on the last day of a month: earlier than before and not before the end of the current month (history is not rewritten). */
    endSalesSliceMember: SalesSliceMember;
    endSession: Scalars['Boolean']['output'];
    /** Files a new end date (YYYY-MM-DD) of the active reservation for approval. */
    extendOrderReservation: ReservationTermRequest;
    /** Adds the previewed addable counterparties, at most fillCeiling by id; refused when their number changed since. */
    fillTerritoryFromFilters: Scalars['Int']['output'];
    flushBufferedJobs: Success;
    generateContract: Scalars['Boolean']['output'];
    grantManagerVisibility: VisibilityGrant;
    importProducts: Maybe<ImportInfo>;
    linkPartnerCounterparty: Partner;
    /**
     * Authenticates the user using the native authentication strategy. This mutation is an alias for authenticate({ native: { ... }})
     *
     * The `rememberMe` option applies when using cookie-based sessions, and if `true` it will set the maxAge of the session cookie
     * to 1 year.
     */
    login: NativeAuthenticationResult;
    logout: Success;
    markNotificationRead: Notification;
    /** Moves every counterparty of the source to the target and retires the source; its id then resolves to the target. Returns the target. */
    mergePartners: Partner;
    /**
     * Allows an Order to be modified after it has been completed by the Customer. The Order must first
     * be in the `Modifying` state.
     */
    modifyOrder: ModifyOrderResult;
    /** Move a Collection to a different parent or index */
    moveCollection: Collection;
    /** Changes count from today. Refused when it would leave the source partner without a counterparty. Returns the target. */
    movePartnerCounterparty: Partner;
    prepareOidcSignOut: Maybe<Scalars['String']['output']>;
    previewBulkBatch: BulkBatch;
    /** Bottom-up: a line owner proposes an amount for an own line of a draft version. */
    proposeSalesPlanLines: SalesPlanVersion;
    reassignCounterpartyManager: Counterparty;
    /** Rebuilds the event of a skipped outbox row from its source data (issue #200). */
    rebuildSkippedIntegrationOutbox: RebuildSkippedOutcome;
    /** Runs the detection for one product territory now (EditTerritories, territory scope). */
    recheckTerritoryProductCoverage: Array<TerritoryProductViolation>;
    /** Recomputes the ERP-requirement checks of one visible order and returns its stored results (#237). Needs ReadCheckResults. */
    recomputeOrderChecks: Array<CheckResult>;
    /** Records a real Dispute/chargeback row for a payment — its own lifecycle, never folded into PaymentAttempt.paymentStatus. */
    recordPaymentDispute: Dispute;
    /** Records a real PaymentRefund row (the external-integration-rules skill: a refund is its own entity, never a negative payment record), modeled on Robokassa's RefundOperation API — providerRefundId mirrors Robokassa's OpKey. */
    recordPaymentRefund: PaymentRefund;
    recordWitnessedPayment: Scalars['Boolean']['output'];
    /** Re-processes the stored payload of rejected approval results (1 to 100 result row ids, the number after 'approvals:' in the inbound errors list); a result that is now valid is applied once. Needs RecoverIntegrationEvents. */
    redriveRejectedApprovalResults: Array<ApprovalRedriveResult>;
    /** Raise the manual unit price of a placed order line toward its price without a discount. Never deepens a discount. */
    reduceOrderLineDiscount: Scalars['Boolean']['output'];
    /** Retakes the composition of a territory plan draft on max(period start, today); refused once a part exists. When lines with amounts would leave, nothing changes and COMPOSITION_DROPS_LINES lists them (extensions dropped, total, confirmation); sending that confirmation back as confirmDrop accepts exactly that loss. */
    refreshSalesPlanComposition: SalesPlanVersion;
    refundOrder: RefundOrderResult;
    reindex: Job;
    rejectTradingPointChange: TradingPointChange;
    releaseOrderReservation: Scalars['Int']['output'];
    /** Removes Collections from the specified Channel */
    removeCollectionsFromChannel: Array<Collection>;
    removeCounterpartyTeamMember: Scalars['Boolean']['output'];
    /** Removes the given coupon code from the draft Order */
    removeCouponCodeFromDraftOrder: Maybe<Order>;
    /** Remove Customers from a CustomerGroup */
    removeCustomersFromGroup: CustomerGroup;
    /** Remove an OrderLine from the draft Order */
    removeDraftOrderLine: RemoveOrderItemsResult;
    /** Removes Facets from the specified Channel */
    removeFacetsFromChannel: Array<RemoveFacetFromChannelResult>;
    /** Remove members from a Zone */
    removeMembersFromZone: Zone;
    /**
     * Remove an OptionGroup from a Product. If the OptionGroup is in use by any ProductVariants
     * the mutation will return a ProductOptionInUseError, and the OptionGroup will not be removed.
     * Setting the `force` argument to `true` will override this and remove the OptionGroup anyway,
     * as well as removing any of the group's options from the Product's ProductVariants.
     */
    removeOptionGroupFromProduct: RemoveOptionGroupFromProductResult;
    removeOrderLine: Scalars['Boolean']['output'];
    /** Removes PaymentMethods from the specified Channel */
    removePaymentMethodsFromChannel: Array<PaymentMethod>;
    /** Removes ProductOptionGroups from the specified Channel */
    removeProductOptionGroupsFromChannel: Array<RemoveProductOptionGroupFromChannelResult>;
    /** Removes ProductVariants from the specified Channel */
    removeProductVariantsFromChannel: Array<ProductVariant>;
    /** Removes all ProductVariants of Product from the specified Channel */
    removeProductsFromChannel: Array<Product>;
    /** Removes Promotions from the specified Channel */
    removePromotionsFromChannel: Array<Promotion>;
    /** Removes a member that has not started yet. */
    removeSalesSliceMember: Scalars['Boolean']['output'];
    /** Remove all settled jobs in the given queues older than the given date. Returns the number of jobs deleted. */
    removeSettledJobs: Scalars['Int']['output'];
    /** Removes ShippingMethods from the specified Channel */
    removeShippingMethodsFromChannel: Array<ShippingMethod>;
    /** Removes StockLocations from the specified Channel */
    removeStockLocationsFromChannel: Array<StockLocation>;
    renameBranch: Branch;
    renameSalesChannel: SalesChannel;
    renameSalesSliceSet: SalesSliceSet;
    /** The name is an optional field: it can be fixed at any time, plans already approved keep the name they froze. */
    renameTerritory: Territory;
    /** Extend the term by whole months or to a date; writes one extension amendment */
    renewContract: Contract;
    /** Asks Integration Service to re-publish dead-lettered inbox entities (1 to 100 row ids); replayed rows become resolved. Needs RecoverIntegrationEvents. */
    replayFailedIntegrationInbox: Array<IntegrationInboxReplayResult>;
    /** Asks Integration Service to re-publish one photo (fresh download link) and resets its attempt counter (issue #181). */
    replayProductPhoto: ProductPhoto;
    requestCreditTermExtension: CreditTermExtensionRequest;
    requestDiscountGrant: DiscountGrantRequestResult;
    /** Staff action (#437): asks the approvals service for a credit limit on an unpaid prepayment order; needs ConfirmOrder. */
    requestOrderPrepaymentApproval: OrderPrepaymentApproval;
    requestPriceAdjustment: PriceAdjustmentResult;
    /** Issues (or returns the unchanged) current proforma invoice snapshots of a placed, not cancelled order; changed content makes a new version. Idempotent per order content. */
    requestProformaInvoicesForOrder: Array<ProformaInvoice>;
    /** Asking again while a request waits returns that request. Refused with PLAN_CANCEL_OPEN_REVISION. */
    requestSalesPlanCancellation: SalesPlanCancellation;
    /** Asks the approvals service to approve a draft set; asking again while it waits returns the same request. */
    requestSalesSliceSetApproval: SalesSliceSet;
    requestTwoFactorRecovery: RequestTwoFactorRecoveryResult;
    /** Returns outbox rows that gave up publishing (status failed) to pending so the next sweep retries them. Returns how many moved (issue #200). */
    requeueFailedIntegrationOutbox: Scalars['Int']['output'];
    resendAdministratorPasswordReset: Scalars['Boolean']['output'];
    resendEmailConfirmation: Scalars['Boolean']['output'];
    /** Staff action: resends the failed approval request of an order as the next version; needs ConfirmOrder. False when nothing failed. */
    resendOrderApprovalRequest: Scalars['Boolean']['output'];
    /** Sends a failed request again as its next version. */
    resendReservationTermRequest: ReservationTermRequest;
    resetAdministratorPassword: ResetAdministratorPasswordResult;
    resetCheckPolicyOverride: Scalars['Boolean']['output'];
    /** Marks an open ErpReconciliationIssue as resolved by a human, with a required free-text resolution note — never auto-resolved. */
    resolveErpReconciliationIssue: ErpReconciliationIssue;
    resolveNotification: Notification;
    resolvePartnerReview: Partner;
    /** Drop the manual price and return the line to automatic discounting. Always allowed. */
    revertOrderLineDiscount: Scalars['Boolean']['output'];
    reviseSalesPlan: SalesPlanVersion;
    revokeVisibilityGrant: VisibilityGrant;
    /**
     * Replaces the old with a new API-Key.
     * This is a convenience method to invalidate an API-Key without
     * deleting the underlying roles and permissions.
     */
    rotateApiKey: RotateApiKeyResult;
    runBulkBatch: BulkBatch;
    /** Manually runs the reconciliation comparison against Integration Service immediately, instead of waiting for the daily ScheduledTask (issue #84) — same ReconciliationService.runComparison the scheduled run uses, recorded with triggeredBy='manual' and the calling administrator's id. */
    runErpReconciliation: ErpReconciliationRunResult;
    runPendingSearchIndexUpdates: Success;
    runScheduledTask: Success;
    saveSalesPlanLines: SalesPlanVersion;
    saveTableView: SavedTableView;
    setAdministratorActive: Scalars['Boolean']['output'];
    setAdministratorRoles: Administrator;
    setBranchSettings: BranchSettings;
    /** Manual branch pick that the automatic department rule never overwrites; null clears it. */
    setCounterpartyBranchOverride: Scalars['Boolean']['output'];
    setCreditTermLimit: CreditTermLimit;
    setCreditWarningPercent: Scalars['Int']['output'];
    setCustomerForDraftOrder: SetCustomerForDraftOrderResult;
    setDefaultBranch: Branch;
    setDepartmentBranch: Scalars['Boolean']['output'];
    /** Sets the billing address for a draft Order */
    setDraftOrderBillingAddress: Order;
    /** Allows any custom fields to be set for the active order */
    setDraftOrderCustomFields: Order;
    /** Sets the shipping address for a draft Order */
    setDraftOrderShippingAddress: Order;
    /** Sets the shipping method by id, which can be obtained with the `eligibleShippingMethodsForDraftOrder` query */
    setDraftOrderShippingMethod: SetOrderShippingMethodResult;
    /** Staff pick one of the order client's trading points on a draft order; null means self-pickup. */
    setDraftOrderTradingPoint: Scalars['Boolean']['output'];
    setNewDeviceEmail: SignInSettings;
    setNotificationTypeEnabledFrom: NotificationTypeSetting;
    /** Change the contract the order is registered under; only before it is reserved (#205). */
    setOrderContract: Array<OrderContractOption>;
    setOrderCustomFields: Maybe<Order>;
    /** Allows a different Customer to be assigned to an Order. Added in v2.2.0. */
    setOrderCustomer: Maybe<Order>;
    /** Staff change of the delivery method and point of a placed order until it is sent to the ERP (#245); needs ConfirmOrder. */
    setOrderDelivery: Scalars['Boolean']['output'];
    setOrganizationLogo: Scalars['Boolean']['output'];
    setPositionRoleRule: Scalars['Boolean']['output'];
    setPreferredTradingPoint: Scalars['Boolean']['output'];
    /** Closes the current control rules of the channel on the day, opens the given ones and rebuilds the range. */
    setProductControlRules: Array<ProductControlRule>;
    setRoleAccessScopeConfig: Scalars['Boolean']['output'];
    setSalesChannelActive: SalesChannel;
    setSalesPlanKpiActive: SalesPlanKpi;
    /** Closes the rules that count from the month start and opens the given ones; earlier months keep theirs. */
    setSalesSliceRules: Array<SalesSliceRule>;
    /** Set a single key-value pair (automatically scoped based on field configuration) */
    setSettingsStoreValue: SetSettingsStoreValueResult;
    /** Set multiple key-value pairs in a transaction (each automatically scoped) */
    setSettingsStoreValues: Array<SetSettingsStoreValueResult>;
    setTableViewDefault: Maybe<SavedTableView>;
    /** The new assignee counts from today. */
    setTerritoryAssignee: TerritoryAssignee;
    /** Watch or stop watching a group in a channel; repeating it changes nothing. */
    setTerritoryControl: Scalars['Boolean']['output'];
    setTerritoryHead: Territory;
    /** Closes the current rules at the start of the next plan period, opens the given ones and rebuilds the range and the slices; refused over a limit or on a product overlap. */
    setTerritoryProductRules: Array<TerritoryProductRule>;
    setTradingPointActive: TradingPoint;
    settlePayment: SettlePaymentResult;
    settleRefund: SettleRefundResult;
    /** Cuts the short lines to what stock covers and records the rest as shortfall. */
    splitOrderLinesByStock: Array<OrderLineSplitOutcome>;
    /** Moves the listed counterparties to a new partner owned by the same manager. Returns the new partner. */
    splitPartner: Partner;
    startActingSession: ActingTicketStart;
    startOidcSignIn: OidcSignInStart;
    startTwoFactorEnrolment: StartTwoFactorEnrolmentResult;
    startTwoFactorSignIn: StartTwoFactorSignInResult;
    /** Submits the part of a line the caller answers for; the parts below must be approved first. Sending it twice is one request. The department part of a territory plan is refused with RANGE_CHANGES_NOT_ACKNOWLEDGED until every pending product range change is named in acknowledgedRangeChanges. */
    submitSalesPlanPart: SalesPlanPart;
    /** Submits the department package of every top line the caller owns. */
    submitSalesPlanVersion: SalesPlanVersion;
    /** Sends the request to the approvals service; its result, automatic or not, moves the members. */
    submitTerritoryTransferRequest: TerritoryTransferRequest;
    transitionFulfillmentToState: TransitionFulfillmentToStateResult;
    transitionOrderToState: Maybe<TransitionOrderToStateResult>;
    transitionPaymentToState: TransitionPaymentToStateResult;
    /** Manually runs one payment inbox sweep immediately, instead of waiting for the periodic worker. Ops/test visibility only — does not change the async processing contract (the external-integration-rules skill): this still goes through the same InboxService.claimBatch/PaymentInboxProcessorService path the timer uses, it just runs it on demand. */
    triggerPaymentInboxSweep: PaymentInboxSweepResult;
    undoBulkBatch: BulkBatch;
    unlinkPartnerCounterparty: Partner;
    /** Unsets the billing address for a draft Order */
    unsetDraftOrderBillingAddress: Order;
    /** Unsets the shipping address for a draft Order */
    unsetDraftOrderShippingAddress: Order;
    /** Update the active (currently logged-in) Administrator */
    updateActiveAdministrator: Administrator;
    /** Update an existing Administrator */
    updateAdministrator: Administrator;
    /** Updates an API-Key */
    updateApiKey: ApiKey;
    /** Update an existing Asset */
    updateAsset: Asset;
    /** Update an existing Channel */
    updateChannel: UpdateChannelResult;
    updateCheckPolicy: CheckPolicy;
    /** Update an existing Collection */
    updateCollection: Collection;
    updateContract: Contract;
    updateContractCommitment: ContractCommitment;
    /** Update an existing Country */
    updateCountry: Country;
    /** Update an existing Customer */
    updateCustomer: UpdateCustomerResult;
    /** Update an existing Address */
    updateCustomerAddress: Address;
    /** Update an existing CustomerGroup */
    updateCustomerGroup: CustomerGroup;
    updateCustomerNote: HistoryEntry;
    /** Update an existing Facet */
    updateFacet: Facet;
    /** Update a single FacetValue */
    updateFacetValue: FacetValue;
    /** Update one or more FacetValues */
    updateFacetValues: Array<FacetValue>;
    updateGlobalSettings: UpdateGlobalSettingsResult;
    updateLegalNameAbbreviation: LegalNameAbbreviation;
    updateNotificationRetentionRule: NotificationRetentionRule;
    updateOrderNote: HistoryEntry;
    updatePartner: Partner;
    /** Update an existing PaymentMethod */
    updatePaymentMethod: PaymentMethod;
    /** Update an existing Product */
    updateProduct: Product;
    /** Create a new ProductOption within a ProductOptionGroup */
    updateProductOption: ProductOption;
    /** Update an existing ProductOptionGroup */
    updateProductOptionGroup: ProductOptionGroup;
    /** Update an existing ProductVariant */
    updateProductVariant: ProductVariant;
    /** Update existing ProductVariants */
    updateProductVariants: Array<Maybe<ProductVariant>>;
    /** Update multiple existing Products */
    updateProducts: Array<Product>;
    updatePromotion: UpdatePromotionResult;
    /** Update an existing Province */
    updateProvince: Province;
    /** Update an existing Role */
    updateRole: Role;
    /** An edit bumps the definition version; plans already created keep what they froze. */
    updateSalesPlanKpi: SalesPlanKpi;
    updateSalesPlanLines: SalesPlanVersion;
    updateScheduledTask: ScheduledTask;
    /** Update an existing Seller */
    updateSeller: Seller;
    /** Update an existing ShippingMethod */
    updateShippingMethod: ShippingMethod;
    updateStockLocation: StockLocation;
    updateTableView: Maybe<SavedTableView>;
    /** Update an existing Tag */
    updateTag: Tag;
    /** Update an existing TaxCategory */
    updateTaxCategory: TaxCategory;
    /** Update an existing TaxRate */
    updateTaxRate: TaxRate;
    updateTradingPointComment: TradingPoint;
    updateTradingPointDetails: TradingPoint;
    updateWarehouseBranchAssignment: Warehouse;
    /** Update an existing Zone */
    updateZone: Zone;
    /** A new scan replaces the contract's previous scan. */
    uploadContractFile: ContractFile;
    upsertCounterparty: Counterparty;
    upsertDiscountRule: DiscountRule;
    /** Prices the variant's whole product: the entry is keyed by the product ERP id, so every variant of that product gets the price. */
    upsertPriceEntry: PriceEntry;
    upsertPriceType: PriceType;
    upsertTradingPoint: TradingPoint;
    /** Withdraws the current proforma invoice of an organization without a replacement (status cancelled). */
    withdrawProformaInvoice: ProformaInvoice;
};

export type MutationAcceptTradingPointChangeArgs = {
    id: Scalars['ID']['input'];
};

export type MutationActivateCounterpartyPortalAccessArgs = {
    counterpartyId: Scalars['ID']['input'];
};

export type MutationAddCounterpartyTeamMemberArgs = {
    administratorId: Scalars['ID']['input'];
    counterpartyId: Scalars['ID']['input'];
    phone?: InputMaybe<Scalars['String']['input']>;
    role: Scalars['String']['input'];
};

export type MutationAddCustomersToGroupArgs = {
    customerGroupId: Scalars['ID']['input'];
    customerIds: Array<Scalars['ID']['input']>;
};

export type MutationAddFulfillmentToOrderArgs = {
    input: FulfillOrderInput;
};

export type MutationAddItemToDraftOrderArgs = {
    input: AddItemToDraftOrderInput;
    orderId: Scalars['ID']['input'];
};

export type MutationAddManualPaymentToOrderArgs = {
    input: ManualPaymentInput;
};

export type MutationAddMembersToZoneArgs = {
    memberIds: Array<Scalars['ID']['input']>;
    zoneId: Scalars['ID']['input'];
};

export type MutationAddNoteToCustomerArgs = {
    input: AddNoteToCustomerInput;
};

export type MutationAddNoteToOrderArgs = {
    input: AddNoteToOrderInput;
};

export type MutationAddOptionGroupToProductArgs = {
    optionGroupId: Scalars['ID']['input'];
    productId: Scalars['ID']['input'];
};

export type MutationAddOrderLineBySkuArgs = {
    orderId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
    sku: Scalars['String']['input'];
};

export type MutationAddSalesSliceMembersArgs = {
    members: Array<SalesSliceMemberInput>;
    setId: Scalars['ID']['input'];
};

export type MutationAddTerritoryMembersArgs = {
    counterpartyIds: Array<Scalars['ID']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type MutationAdjustDraftOrderLineArgs = {
    input: AdjustDraftOrderLineInput;
    orderId: Scalars['ID']['input'];
};

export type MutationApplyCounterpartyPortalAccessChangesArgs = {
    changes: Array<CounterpartyPortalAccessChangeInput>;
};

export type MutationApplyCouponCodeToDraftOrderArgs = {
    couponCode: Scalars['String']['input'];
    orderId: Scalars['ID']['input'];
};

export type MutationApplyTerritoryRangeGainArgs = {
    confirmation: Scalars['String']['input'];
    effectiveDate: Scalars['String']['input'];
    territoryId: Scalars['ID']['input'];
};

export type MutationAssignAssetsToChannelArgs = {
    input: AssignAssetsToChannelInput;
};

export type MutationAssignCollectionsToChannelArgs = {
    input: AssignCollectionsToChannelInput;
};

export type MutationAssignCustomerToCounterpartyArgs = {
    customerId: Scalars['ID']['input'];
    erpId: Scalars['String']['input'];
    role: Scalars['String']['input'];
};

export type MutationAssignFacetsToChannelArgs = {
    input: AssignFacetsToChannelInput;
};

export type MutationAssignPaymentMethodsToChannelArgs = {
    input: AssignPaymentMethodsToChannelInput;
};

export type MutationAssignProductOptionGroupsToChannelArgs = {
    input: AssignProductOptionGroupsToChannelInput;
};

export type MutationAssignProductVariantsToChannelArgs = {
    input: AssignProductVariantsToChannelInput;
};

export type MutationAssignProductsToChannelArgs = {
    input: AssignProductsToChannelInput;
};

export type MutationAssignPromotionsToChannelArgs = {
    input: AssignPromotionsToChannelInput;
};

export type MutationAssignRoleToAdministratorArgs = {
    administratorId: Scalars['ID']['input'];
    roleId: Scalars['ID']['input'];
};

export type MutationAssignShippingMethodsToChannelArgs = {
    input: AssignShippingMethodsToChannelInput;
};

export type MutationAssignStockLocationsToChannelArgs = {
    input: AssignStockLocationsToChannelInput;
};

export type MutationAuthenticateArgs = {
    input: AuthenticationInput;
    rememberMe?: InputMaybe<Scalars['Boolean']['input']>;
};

export type MutationBulkUpsertDiscountRulesArgs = {
    entries: Array<DiscountRuleInput>;
};

export type MutationBulkUpsertPriceEntriesArgs = {
    entries: Array<PriceEntryInput>;
};

export type MutationCancelJobArgs = {
    jobId: Scalars['ID']['input'];
};

export type MutationCancelOrderArgs = {
    input: CancelOrderInput;
};

export type MutationCancelOrderAsStaffArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationCancelPaymentArgs = {
    id: Scalars['ID']['input'];
};

export type MutationCancelSalesPlanDraftArgs = {
    versionId: Scalars['ID']['input'];
};

export type MutationCancelTerritoryTransferRequestArgs = {
    id: Scalars['ID']['input'];
};

export type MutationChangeOrderLineQuantityArgs = {
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type MutationChangeSalesPlanLinesUnderArgs = {
    parentLineId: Scalars['ID']['input'];
    removeLineIds: Array<Scalars['ID']['input']>;
    upserts: Array<SalesPlanLineUpsertInput>;
    versionId: Scalars['ID']['input'];
};

export type MutationClearDepartmentBranchArgs = {
    departmentErpId: Scalars['String']['input'];
};

export type MutationCloseTerritoryArgs = {
    territoryId: Scalars['ID']['input'];
};

export type MutationCloseTerritoryMembersArgs = {
    counterpartyIds: Array<Scalars['ID']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type MutationCompleteOidcSignInArgs = {
    code: Scalars['String']['input'];
    state: Scalars['String']['input'];
};

export type MutationCompleteTwoFactorRecoveryArgs = {
    password: Scalars['String']['input'];
    token: Scalars['String']['input'];
};

export type MutationConfirmOrderArgs = {
    justification?: InputMaybe<Scalars['String']['input']>;
    orderId: Scalars['ID']['input'];
    reservationDays: Scalars['Int']['input'];
};

export type MutationConfirmPaymentReceivedArgs = {
    orderId: Scalars['ID']['input'];
    paymentId?: InputMaybe<Scalars['ID']['input']>;
};

export type MutationConfirmTwoFactorEnrolmentArgs = {
    code: Scalars['String']['input'];
};

export type MutationCreateAdministratorArgs = {
    input: CreateAdministratorInput;
};

export type MutationCreateAdministratorFromErpUserArgs = {
    erpId: Scalars['String']['input'];
};

export type MutationCreateApiKeyArgs = {
    input: CreateApiKeyInput;
};

export type MutationCreateAssetsArgs = {
    input: Array<CreateAssetInput>;
};

export type MutationCreateBranchArgs = {
    name: Scalars['String']['input'];
};

export type MutationCreateChannelArgs = {
    input: CreateChannelInput;
};

export type MutationCreateClientNotificationArgs = {
    input: ClientNotificationInput;
};

export type MutationCreateCollectionArgs = {
    input: CreateCollectionInput;
};

export type MutationCreateContractArgs = {
    input: CreateContractInput;
};

export type MutationCreateContractCommitmentArgs = {
    input: CreateContractCommitmentInput;
};

export type MutationCreateCountryArgs = {
    input: CreateCountryInput;
};

export type MutationCreateCustomerArgs = {
    input: CreateCustomerInput;
    password?: InputMaybe<Scalars['String']['input']>;
};

export type MutationCreateCustomerAddressArgs = {
    customerId: Scalars['ID']['input'];
    input: CreateAddressInput;
};

export type MutationCreateCustomerGroupArgs = {
    input: CreateCustomerGroupInput;
};

export type MutationCreateFacetArgs = {
    input: CreateFacetInput;
};

export type MutationCreateFacetValueArgs = {
    input: CreateFacetValueInput;
};

export type MutationCreateFacetValuesArgs = {
    input: Array<CreateFacetValueInput>;
};

export type MutationCreateLegalNameAbbreviationArgs = {
    input: LegalNameAbbreviationInput;
};

export type MutationCreatePartnerArgs = {
    input: PartnerCreateInput;
};

export type MutationCreatePaymentMethodArgs = {
    input: CreatePaymentMethodInput;
};

export type MutationCreateProductArgs = {
    input: CreateProductInput;
};

export type MutationCreateProductOptionArgs = {
    input: CreateProductOptionInput;
};

export type MutationCreateProductOptionGroupArgs = {
    input: CreateProductOptionGroupInput;
};

export type MutationCreateProductVariantsArgs = {
    input: Array<CreateProductVariantInput>;
};

export type MutationCreatePromotionArgs = {
    input: CreatePromotionInput;
};

export type MutationCreateProvinceArgs = {
    input: CreateProvinceInput;
};

export type MutationCreateRoleArgs = {
    input: CreateRoleInput;
};

export type MutationCreateSalesChannelArgs = {
    name: Scalars['String']['input'];
};

export type MutationCreateSalesPlanArgs = {
    input: CreateSalesPlanInput;
};

export type MutationCreateSalesPlanKpiArgs = {
    input: SalesPlanKpiInput;
};

export type MutationCreateSalesSliceSetArgs = {
    input: CreateSalesSliceSetInput;
};

export type MutationCreateSellerArgs = {
    input: CreateSellerInput;
};

export type MutationCreateShippingMethodArgs = {
    input: CreateShippingMethodInput;
};

export type MutationCreateStockLocationArgs = {
    input: CreateStockLocationInput;
};

export type MutationCreateTagArgs = {
    input: CreateTagInput;
};

export type MutationCreateTaxCategoryArgs = {
    input: CreateTaxCategoryInput;
};

export type MutationCreateTaxRateArgs = {
    input: CreateTaxRateInput;
};

export type MutationCreateTerritoryArgs = {
    input: CreateTerritoryInput;
};

export type MutationCreateTerritoryProductTransferRequestArgs = {
    input: CreateTerritoryProductTransferInput;
};

export type MutationCreateTerritoryTransferRequestArgs = {
    input: CreateTerritoryTransferInput;
};

export type MutationCreateZoneArgs = {
    input: CreateZoneInput;
};

export type MutationDeactivateContractCommitmentArgs = {
    id: Scalars['ID']['input'];
    reason?: InputMaybe<Scalars['String']['input']>;
};

export type MutationDeactivateCounterpartyPortalAccessArgs = {
    customerId: Scalars['ID']['input'];
};

export type MutationDeleteAdministratorArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteAdministratorsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteApiKeysArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteAssetArgs = {
    input: DeleteAssetInput;
};

export type MutationDeleteAssetsArgs = {
    input: DeleteAssetsInput;
};

export type MutationDeleteChannelArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteChannelsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteCollectionArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteCollectionsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteContractFileArgs = {
    uuid: Scalars['String']['input'];
};

export type MutationDeleteCountriesArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteCountryArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteCustomerArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteCustomerAddressArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteCustomerGroupArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteCustomerGroupsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteCustomerNoteArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteCustomersArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteDraftOrderArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationDeleteFacetArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    id: Scalars['ID']['input'];
};

export type MutationDeleteFacetValuesArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteFacetsArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteLegalNameAbbreviationArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteOrderNoteArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeletePaymentMethodArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    id: Scalars['ID']['input'];
};

export type MutationDeletePaymentMethodsArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeletePositionRoleRuleArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteProductArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteProductOptionArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteProductOptionGroupArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    id: Scalars['ID']['input'];
};

export type MutationDeleteProductOptionGroupsArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteProductVariantArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteProductVariantsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteProductsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeletePromotionArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeletePromotionsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteProvinceArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteRoleArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteRolesArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteSellerArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteSellersArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteShippingMethodArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteShippingMethodsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteStockLocationArgs = {
    input: DeleteStockLocationInput;
};

export type MutationDeleteStockLocationsArgs = {
    input: Array<DeleteStockLocationInput>;
};

export type MutationDeleteTableViewArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteTagArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteTaxCategoriesArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteTaxCategoryArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteTaxRateArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteTaxRatesArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDeleteTerritoryArgs = {
    territoryId: Scalars['ID']['input'];
};

export type MutationDeleteZoneArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteZonesArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationDismissFailedIntegrationInboxArgs = {
    id: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
};

export type MutationDismissSalesPlanRangeChangeArgs = {
    changeUuid: Scalars['String']['input'];
    comment: Scalars['String']['input'];
    planId: Scalars['ID']['input'];
};

export type MutationDuplicateEntityArgs = {
    input: DuplicateEntityInput;
};

export type MutationEndSalesSliceMemberArgs = {
    memberId: Scalars['ID']['input'];
    validTo: Scalars['DateTime']['input'];
};

export type MutationEndSessionArgs = {
    id: Scalars['ID']['input'];
};

export type MutationExtendOrderReservationArgs = {
    justification: Scalars['String']['input'];
    newEndDate: Scalars['String']['input'];
    orderId: Scalars['ID']['input'];
};

export type MutationFillTerritoryFromFiltersArgs = {
    criteria?: InputMaybe<TerritoryFillCriteriaInput>;
    expectedCount: Scalars['Int']['input'];
    territoryId: Scalars['ID']['input'];
};

export type MutationFlushBufferedJobsArgs = {
    bufferIds?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type MutationGenerateContractArgs = {
    counterpartyId: Scalars['ID']['input'];
};

export type MutationGrantManagerVisibilityArgs = {
    granteeAdministratorId: Scalars['ID']['input'];
    managerAdministratorId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
    validFrom?: InputMaybe<Scalars['DateTime']['input']>;
    validTo?: InputMaybe<Scalars['DateTime']['input']>;
};

export type MutationImportProductsArgs = {
    csvFile: Scalars['Upload']['input'];
};

export type MutationLinkPartnerCounterpartyArgs = {
    counterpartyId: Scalars['ID']['input'];
    partnerId: Scalars['ID']['input'];
};

export type MutationLoginArgs = {
    password: Scalars['String']['input'];
    rememberMe?: InputMaybe<Scalars['Boolean']['input']>;
    username: Scalars['String']['input'];
};

export type MutationMarkNotificationReadArgs = {
    id: Scalars['ID']['input'];
};

export type MutationMergePartnersArgs = {
    reason: Scalars['String']['input'];
    sourcePartnerId: Scalars['ID']['input'];
    targetPartnerId: Scalars['ID']['input'];
};

export type MutationModifyOrderArgs = {
    input: ModifyOrderInput;
};

export type MutationMoveCollectionArgs = {
    input: MoveCollectionInput;
};

export type MutationMovePartnerCounterpartyArgs = {
    counterpartyId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
    toPartnerId: Scalars['ID']['input'];
};

export type MutationPreviewBulkBatchArgs = {
    parameters?: InputMaybe<Scalars['JSON']['input']>;
    selection: BulkSelectionInput;
    type: Scalars['String']['input'];
};

export type MutationProposeSalesPlanLinesArgs = {
    proposals: Array<SalesPlanLineProposalInput>;
    versionId: Scalars['ID']['input'];
};

export type MutationReassignCounterpartyManagerArgs = {
    administratorId: Scalars['ID']['input'];
    counterpartyId: Scalars['ID']['input'];
};

export type MutationRebuildSkippedIntegrationOutboxArgs = {
    id: Scalars['ID']['input'];
};

export type MutationRecheckTerritoryProductCoverageArgs = {
    territoryId: Scalars['ID']['input'];
};

export type MutationRecomputeOrderChecksArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationRecordPaymentDisputeArgs = {
    amount: Scalars['Int']['input'];
    paymentId: Scalars['ID']['input'];
    status?: InputMaybe<Scalars['String']['input']>;
    type: Scalars['String']['input'];
};

export type MutationRecordPaymentRefundArgs = {
    amount: Scalars['Int']['input'];
    paymentId: Scalars['ID']['input'];
    providerRefundId?: InputMaybe<Scalars['String']['input']>;
    reason: Scalars['String']['input'];
    status?: InputMaybe<Scalars['String']['input']>;
};

export type MutationRecordWitnessedPaymentArgs = {
    amount: Scalars['Int']['input'];
    method: Scalars['String']['input'];
    orderId: Scalars['ID']['input'];
    organizationId?: InputMaybe<Scalars['Int']['input']>;
    outcome?: InputMaybe<Scalars['String']['input']>;
    proformaInvoiceId?: InputMaybe<Scalars['Int']['input']>;
    rrn?: InputMaybe<Scalars['String']['input']>;
};

export type MutationRedriveRejectedApprovalResultsArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationReduceOrderLineDiscountArgs = {
    justification?: InputMaybe<Scalars['String']['input']>;
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
    targetUnitPrice: Scalars['Int']['input'];
};

export type MutationRefreshSalesPlanCompositionArgs = {
    confirmDrop?: InputMaybe<Scalars['String']['input']>;
    versionId: Scalars['ID']['input'];
};

export type MutationRefundOrderArgs = {
    input: RefundOrderInput;
};

export type MutationRejectTradingPointChangeArgs = {
    comment?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
};

export type MutationReleaseOrderReservationArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationRemoveCollectionsFromChannelArgs = {
    input: RemoveCollectionsFromChannelInput;
};

export type MutationRemoveCounterpartyTeamMemberArgs = {
    administratorId: Scalars['ID']['input'];
    counterpartyId: Scalars['ID']['input'];
};

export type MutationRemoveCouponCodeFromDraftOrderArgs = {
    couponCode: Scalars['String']['input'];
    orderId: Scalars['ID']['input'];
};

export type MutationRemoveCustomersFromGroupArgs = {
    customerGroupId: Scalars['ID']['input'];
    customerIds: Array<Scalars['ID']['input']>;
};

export type MutationRemoveDraftOrderLineArgs = {
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
};

export type MutationRemoveFacetsFromChannelArgs = {
    input: RemoveFacetsFromChannelInput;
};

export type MutationRemoveMembersFromZoneArgs = {
    memberIds: Array<Scalars['ID']['input']>;
    zoneId: Scalars['ID']['input'];
};

export type MutationRemoveOptionGroupFromProductArgs = {
    force?: InputMaybe<Scalars['Boolean']['input']>;
    optionGroupId: Scalars['ID']['input'];
    productId: Scalars['ID']['input'];
};

export type MutationRemoveOrderLineArgs = {
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
};

export type MutationRemovePaymentMethodsFromChannelArgs = {
    input: RemovePaymentMethodsFromChannelInput;
};

export type MutationRemoveProductOptionGroupsFromChannelArgs = {
    input: RemoveProductOptionGroupsFromChannelInput;
};

export type MutationRemoveProductVariantsFromChannelArgs = {
    input: RemoveProductVariantsFromChannelInput;
};

export type MutationRemoveProductsFromChannelArgs = {
    input: RemoveProductsFromChannelInput;
};

export type MutationRemovePromotionsFromChannelArgs = {
    input: RemovePromotionsFromChannelInput;
};

export type MutationRemoveSalesSliceMemberArgs = {
    memberId: Scalars['ID']['input'];
};

export type MutationRemoveSettledJobsArgs = {
    olderThan?: InputMaybe<Scalars['DateTime']['input']>;
    queueNames?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type MutationRemoveShippingMethodsFromChannelArgs = {
    input: RemoveShippingMethodsFromChannelInput;
};

export type MutationRemoveStockLocationsFromChannelArgs = {
    input: RemoveStockLocationsFromChannelInput;
};

export type MutationRenameBranchArgs = {
    branchId: Scalars['ID']['input'];
    name: Scalars['String']['input'];
};

export type MutationRenameSalesChannelArgs = {
    id: Scalars['ID']['input'];
    name: Scalars['String']['input'];
};

export type MutationRenameSalesSliceSetArgs = {
    id: Scalars['ID']['input'];
    name: Scalars['String']['input'];
};

export type MutationRenameTerritoryArgs = {
    name: Scalars['String']['input'];
    territoryId: Scalars['ID']['input'];
};

export type MutationRenewContractArgs = {
    id: Scalars['ID']['input'];
    termMonths?: InputMaybe<Scalars['Int']['input']>;
    validTo?: InputMaybe<Scalars['String']['input']>;
};

export type MutationReplayFailedIntegrationInboxArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationReplayProductPhotoArgs = {
    id: Scalars['ID']['input'];
};

export type MutationRequestCreditTermExtensionArgs = {
    input: CreditTermRequestInput;
};

export type MutationRequestDiscountGrantArgs = {
    input: DiscountGrantInput;
};

export type MutationRequestOrderPrepaymentApprovalArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationRequestPriceAdjustmentArgs = {
    justification?: InputMaybe<Scalars['String']['input']>;
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
    requestedPrice: Scalars['Int']['input'];
};

export type MutationRequestProformaInvoicesForOrderArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationRequestSalesPlanCancellationArgs = {
    planId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
};

export type MutationRequestSalesSliceSetApprovalArgs = {
    id: Scalars['ID']['input'];
};

export type MutationRequestTwoFactorRecoveryArgs = {
    challenge: Scalars['String']['input'];
};

export type MutationRequeueFailedIntegrationOutboxArgs = {
    ids: Array<Scalars['ID']['input']>;
};

export type MutationResendAdministratorPasswordResetArgs = {
    administratorId: Scalars['ID']['input'];
};

export type MutationResendEmailConfirmationArgs = {
    customerId: Scalars['ID']['input'];
};

export type MutationResendOrderApprovalRequestArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationResendReservationTermRequestArgs = {
    requestId: Scalars['ID']['input'];
};

export type MutationResetAdministratorPasswordArgs = {
    password: Scalars['String']['input'];
    token: Scalars['String']['input'];
};

export type MutationResetCheckPolicyOverrideArgs = {
    branchId: Scalars['String']['input'];
    checkCode: Scalars['String']['input'];
    stage: Scalars['String']['input'];
};

export type MutationResolveErpReconciliationIssueArgs = {
    id: Scalars['ID']['input'];
    resolution: Scalars['String']['input'];
};

export type MutationResolveNotificationArgs = {
    id: Scalars['ID']['input'];
    resolution: Scalars['String']['input'];
};

export type MutationResolvePartnerReviewArgs = {
    partnerId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
};

export type MutationRevertOrderLineDiscountArgs = {
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
};

export type MutationReviseSalesPlanArgs = {
    justification?: InputMaybe<Scalars['String']['input']>;
    planId: Scalars['ID']['input'];
};

export type MutationRevokeVisibilityGrantArgs = {
    id: Scalars['ID']['input'];
    reason?: InputMaybe<Scalars['String']['input']>;
};

export type MutationRotateApiKeyArgs = {
    id: Scalars['ID']['input'];
};

export type MutationRunBulkBatchArgs = {
    uuid: Scalars['String']['input'];
};

export type MutationRunScheduledTaskArgs = {
    id: Scalars['String']['input'];
};

export type MutationSaveSalesPlanLinesArgs = {
    lines: Array<SalesPlanLineInput>;
    versionId: Scalars['ID']['input'];
};

export type MutationSaveTableViewArgs = {
    filters: Scalars['String']['input'];
    name: Scalars['String']['input'];
    pageKey: Scalars['String']['input'];
    scope?: InputMaybe<SavedTableViewScope>;
    visibleColumns: Array<Scalars['String']['input']>;
};

export type MutationSetAdministratorActiveArgs = {
    administratorId: Scalars['ID']['input'];
    isActive: Scalars['Boolean']['input'];
};

export type MutationSetAdministratorRolesArgs = {
    administratorId: Scalars['ID']['input'];
    roleIds: Array<Scalars['ID']['input']>;
};

export type MutationSetBranchSettingsArgs = {
    branchId: Scalars['String']['input'];
    defaultPriceTypeId: Scalars['String']['input'];
    defaultWarehouseId: Scalars['String']['input'];
    deferredMaxReservationDays?: InputMaybe<Scalars['Int']['input']>;
    packagesOnly?: InputMaybe<Scalars['Boolean']['input']>;
    prepaymentMaxReservationDays?: InputMaybe<Scalars['Int']['input']>;
    prepaymentReserveDays?: InputMaybe<Scalars['Int']['input']>;
    proformaPaymentTermDays?: InputMaybe<Scalars['Int']['input']>;
    visiblePriceTypeIds?: InputMaybe<Array<Scalars['String']['input']>>;
    visibleWarehouseIds?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type MutationSetCounterpartyBranchOverrideArgs = {
    branchId?: InputMaybe<Scalars['String']['input']>;
    counterpartyId: Scalars['ID']['input'];
};

export type MutationSetCreditTermLimitArgs = {
    maxAmount?: InputMaybe<Scalars['Int']['input']>;
    maxExtraDays: Scalars['Int']['input'];
    roleCode: Scalars['String']['input'];
};

export type MutationSetCreditWarningPercentArgs = {
    percent: Scalars['Int']['input'];
};

export type MutationSetCustomerForDraftOrderArgs = {
    customerId?: InputMaybe<Scalars['ID']['input']>;
    input?: InputMaybe<CreateCustomerInput>;
    orderId: Scalars['ID']['input'];
};

export type MutationSetDefaultBranchArgs = {
    branchId: Scalars['ID']['input'];
};

export type MutationSetDepartmentBranchArgs = {
    branchId: Scalars['String']['input'];
    departmentErpId: Scalars['String']['input'];
};

export type MutationSetDraftOrderBillingAddressArgs = {
    input: CreateAddressInput;
    orderId: Scalars['ID']['input'];
};

export type MutationSetDraftOrderCustomFieldsArgs = {
    input: UpdateOrderInput;
    orderId: Scalars['ID']['input'];
};

export type MutationSetDraftOrderShippingAddressArgs = {
    input: CreateAddressInput;
    orderId: Scalars['ID']['input'];
};

export type MutationSetDraftOrderShippingMethodArgs = {
    orderId: Scalars['ID']['input'];
    shippingMethodId: Scalars['ID']['input'];
};

export type MutationSetDraftOrderTradingPointArgs = {
    orderId: Scalars['ID']['input'];
    tradingPointId?: InputMaybe<Scalars['ID']['input']>;
};

export type MutationSetNewDeviceEmailArgs = {
    enabled: Scalars['Boolean']['input'];
};

export type MutationSetNotificationTypeEnabledFromArgs = {
    code: Scalars['String']['input'];
    enabledFrom?: InputMaybe<Scalars['String']['input']>;
};

export type MutationSetOrderContractArgs = {
    contractId: Scalars['String']['input'];
    orderId: Scalars['ID']['input'];
};

export type MutationSetOrderCustomFieldsArgs = {
    input: UpdateOrderInput;
};

export type MutationSetOrderCustomerArgs = {
    input: SetOrderCustomerInput;
};

export type MutationSetOrderDeliveryArgs = {
    method: OrderDeliveryMethod;
    orderId: Scalars['ID']['input'];
    tradingPointId?: InputMaybe<Scalars['ID']['input']>;
};

export type MutationSetOrganizationLogoArgs = {
    assetId: Scalars['ID']['input'];
    erpId: Scalars['String']['input'];
};

export type MutationSetPositionRoleRuleArgs = {
    input: PositionRoleRuleInput;
};

export type MutationSetPreferredTradingPointArgs = {
    tradingPointId: Scalars['ID']['input'];
};

export type MutationSetProductControlRulesArgs = {
    channelId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput>;
    validFrom?: InputMaybe<Scalars['String']['input']>;
};

export type MutationSetRoleAccessScopeConfigArgs = {
    accessScopeConfig: Scalars['String']['input'];
    roleCode: Scalars['String']['input'];
};

export type MutationSetSalesChannelActiveArgs = {
    active: Scalars['Boolean']['input'];
    id: Scalars['ID']['input'];
};

export type MutationSetSalesPlanKpiActiveArgs = {
    active: Scalars['Boolean']['input'];
    code: Scalars['String']['input'];
};

export type MutationSetSalesSliceRulesArgs = {
    rules: Array<TerritoryProductRuleInput>;
    setId: Scalars['ID']['input'];
    validFrom?: InputMaybe<Scalars['String']['input']>;
};

export type MutationSetSettingsStoreValueArgs = {
    input: SettingsStoreInput;
};

export type MutationSetSettingsStoreValuesArgs = {
    inputs: Array<SettingsStoreInput>;
};

export type MutationSetTableViewDefaultArgs = {
    id: Scalars['ID']['input'];
    isDefault: Scalars['Boolean']['input'];
};

export type MutationSetTerritoryAssigneeArgs = {
    administratorId: Scalars['ID']['input'];
    territoryId: Scalars['ID']['input'];
};

export type MutationSetTerritoryControlArgs = {
    channelId: Scalars['ID']['input'];
    controlled: Scalars['Boolean']['input'];
    groupErpId: Scalars['String']['input'];
};

export type MutationSetTerritoryHeadArgs = {
    administratorId: Scalars['ID']['input'];
    territoryId: Scalars['ID']['input'];
};

export type MutationSetTerritoryProductRulesArgs = {
    rules: Array<TerritoryProductRuleInput>;
    territoryId: Scalars['ID']['input'];
};

export type MutationSetTradingPointActiveArgs = {
    id: Scalars['ID']['input'];
    isActive: Scalars['Boolean']['input'];
};

export type MutationSettlePaymentArgs = {
    id: Scalars['ID']['input'];
};

export type MutationSettleRefundArgs = {
    input: SettleRefundInput;
};

export type MutationSplitOrderLinesByStockArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationSplitPartnerArgs = {
    counterpartyIds: Array<Scalars['ID']['input']>;
    newName: Scalars['String']['input'];
    partnerId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
};

export type MutationStartActingSessionArgs = {
    counterpartyId: Scalars['ID']['input'];
    tradingPointId?: InputMaybe<Scalars['ID']['input']>;
};

export type MutationStartTwoFactorEnrolmentArgs = {
    challenge?: InputMaybe<Scalars['String']['input']>;
    currentCode?: InputMaybe<Scalars['String']['input']>;
    password?: InputMaybe<Scalars['String']['input']>;
};

export type MutationStartTwoFactorSignInArgs = {
    password: Scalars['String']['input'];
    username: Scalars['String']['input'];
};

export type MutationSubmitSalesPlanPartArgs = {
    acknowledgedRangeChanges?: InputMaybe<Array<Scalars['String']['input']>>;
    anchorLineId: Scalars['ID']['input'];
};

export type MutationSubmitSalesPlanVersionArgs = {
    acknowledgedRangeChanges?: InputMaybe<Array<Scalars['String']['input']>>;
    versionId: Scalars['ID']['input'];
};

export type MutationSubmitTerritoryTransferRequestArgs = {
    id: Scalars['ID']['input'];
};

export type MutationTransitionFulfillmentToStateArgs = {
    id: Scalars['ID']['input'];
    state: Scalars['String']['input'];
};

export type MutationTransitionOrderToStateArgs = {
    id: Scalars['ID']['input'];
    state: Scalars['String']['input'];
};

export type MutationTransitionPaymentToStateArgs = {
    id: Scalars['ID']['input'];
    state: Scalars['String']['input'];
};

export type MutationUndoBulkBatchArgs = {
    uuid: Scalars['String']['input'];
};

export type MutationUnlinkPartnerCounterpartyArgs = {
    counterpartyId: Scalars['ID']['input'];
    partnerId: Scalars['ID']['input'];
};

export type MutationUnsetDraftOrderBillingAddressArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationUnsetDraftOrderShippingAddressArgs = {
    orderId: Scalars['ID']['input'];
};

export type MutationUpdateActiveAdministratorArgs = {
    input: UpdateActiveAdministratorInput;
};

export type MutationUpdateAdministratorArgs = {
    input: UpdateAdministratorInput;
};

export type MutationUpdateApiKeyArgs = {
    input: UpdateApiKeyInput;
};

export type MutationUpdateAssetArgs = {
    input: UpdateAssetInput;
};

export type MutationUpdateChannelArgs = {
    input: UpdateChannelInput;
};

export type MutationUpdateCheckPolicyArgs = {
    input: UpdateCheckPolicyInput;
};

export type MutationUpdateCollectionArgs = {
    input: UpdateCollectionInput;
};

export type MutationUpdateContractArgs = {
    input: UpdateContractInput;
};

export type MutationUpdateContractCommitmentArgs = {
    input: UpdateContractCommitmentInput;
};

export type MutationUpdateCountryArgs = {
    input: UpdateCountryInput;
};

export type MutationUpdateCustomerArgs = {
    input: UpdateCustomerInput;
};

export type MutationUpdateCustomerAddressArgs = {
    input: UpdateAddressInput;
};

export type MutationUpdateCustomerGroupArgs = {
    input: UpdateCustomerGroupInput;
};

export type MutationUpdateCustomerNoteArgs = {
    input: UpdateCustomerNoteInput;
};

export type MutationUpdateFacetArgs = {
    input: UpdateFacetInput;
};

export type MutationUpdateFacetValueArgs = {
    input: UpdateFacetValueInput;
};

export type MutationUpdateFacetValuesArgs = {
    input: Array<UpdateFacetValueInput>;
};

export type MutationUpdateGlobalSettingsArgs = {
    input: UpdateGlobalSettingsInput;
};

export type MutationUpdateLegalNameAbbreviationArgs = {
    id: Scalars['ID']['input'];
    input: LegalNameAbbreviationInput;
};

export type MutationUpdateNotificationRetentionRuleArgs = {
    id: Scalars['ID']['input'];
    input: NotificationRetentionRuleInput;
};

export type MutationUpdateOrderNoteArgs = {
    input: UpdateOrderNoteInput;
};

export type MutationUpdatePartnerArgs = {
    id: Scalars['ID']['input'];
    input: PartnerInput;
};

export type MutationUpdatePaymentMethodArgs = {
    input: UpdatePaymentMethodInput;
};

export type MutationUpdateProductArgs = {
    input: UpdateProductInput;
};

export type MutationUpdateProductOptionArgs = {
    input: UpdateProductOptionInput;
};

export type MutationUpdateProductOptionGroupArgs = {
    input: UpdateProductOptionGroupInput;
};

export type MutationUpdateProductVariantArgs = {
    input: UpdateProductVariantInput;
};

export type MutationUpdateProductVariantsArgs = {
    input: Array<UpdateProductVariantInput>;
};

export type MutationUpdateProductsArgs = {
    input: Array<UpdateProductInput>;
};

export type MutationUpdatePromotionArgs = {
    input: UpdatePromotionInput;
};

export type MutationUpdateProvinceArgs = {
    input: UpdateProvinceInput;
};

export type MutationUpdateRoleArgs = {
    input: UpdateRoleInput;
};

export type MutationUpdateSalesPlanKpiArgs = {
    code: Scalars['String']['input'];
    input: SalesPlanKpiInput;
};

export type MutationUpdateSalesPlanLinesArgs = {
    changes: Array<SalesPlanLineChangeInput>;
    versionId: Scalars['ID']['input'];
};

export type MutationUpdateScheduledTaskArgs = {
    input: UpdateScheduledTaskInput;
};

export type MutationUpdateSellerArgs = {
    input: UpdateSellerInput;
};

export type MutationUpdateShippingMethodArgs = {
    input: UpdateShippingMethodInput;
};

export type MutationUpdateStockLocationArgs = {
    input: UpdateStockLocationInput;
};

export type MutationUpdateTableViewArgs = {
    filters?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
    visibleColumns?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type MutationUpdateTagArgs = {
    input: UpdateTagInput;
};

export type MutationUpdateTaxCategoryArgs = {
    input: UpdateTaxCategoryInput;
};

export type MutationUpdateTaxRateArgs = {
    input: UpdateTaxRateInput;
};

export type MutationUpdateTradingPointCommentArgs = {
    comment?: InputMaybe<Scalars['String']['input']>;
    tradingPointId: Scalars['ID']['input'];
};

export type MutationUpdateTradingPointDetailsArgs = {
    id: Scalars['ID']['input'];
    input: TradingPointDetailsInput;
};

export type MutationUpdateWarehouseBranchAssignmentArgs = {
    branchId: Scalars['String']['input'];
    includedInBranchAtp: Scalars['Boolean']['input'];
    warehouseId: Scalars['ID']['input'];
};

export type MutationUpdateZoneArgs = {
    input: UpdateZoneInput;
};

export type MutationUploadContractFileArgs = {
    contractId: Scalars['ID']['input'];
    file: Scalars['Upload']['input'];
    kind: Scalars['String']['input'];
};

export type MutationUpsertCounterpartyArgs = {
    creditBalance: Scalars['Int']['input'];
    creditLimit: Scalars['Int']['input'];
    departmentId?: InputMaybe<Scalars['String']['input']>;
    erpGroupLabel?: InputMaybe<Scalars['String']['input']>;
    erpId: Scalars['String']['input'];
    inn?: InputMaybe<Scalars['String']['input']>;
    isActive: Scalars['Boolean']['input'];
    legalName: Scalars['String']['input'];
    paymentDelayDays: Scalars['Int']['input'];
    priceType: Scalars['String']['input'];
    shortName: Scalars['String']['input'];
};

export type MutationUpsertDiscountRuleArgs = {
    input: DiscountRuleInput;
};

export type MutationUpsertPriceEntryArgs = {
    price: Scalars['Int']['input'];
    priceTypeCode: Scalars['String']['input'];
    variantId: Scalars['ID']['input'];
};

export type MutationUpsertPriceTypeArgs = {
    code: Scalars['String']['input'];
    name: Scalars['String']['input'];
};

export type MutationUpsertTradingPointArgs = {
    address: Scalars['String']['input'];
    counterpartyErpId: Scalars['String']['input'];
    erpId: Scalars['String']['input'];
    isActive: Scalars['Boolean']['input'];
    latitude?: InputMaybe<Scalars['Float']['input']>;
    longitude?: InputMaybe<Scalars['Float']['input']>;
    name: Scalars['String']['input'];
    workingHours?: InputMaybe<Scalars['String']['input']>;
};

export type MutationWithdrawProformaInvoiceArgs = {
    id: Scalars['ID']['input'];
};

export type NativeAuthInput = {
    password: Scalars['String']['input'];
    username: Scalars['String']['input'];
};

/** Returned when attempting an operation that relies on the NativeAuthStrategy, if that strategy is not configured. */
export type NativeAuthStrategyError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type NativeAuthenticationResult =
    | CurrentUser
    | InvalidCredentialsError
    | NativeAuthStrategyError;

/** Returned when attempting to set a negative OrderLine quantity. */
export type NegativeQuantityError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/**
 * Returned when invoking a mutation which depends on there being an active Order on the
 * current session.
 */
export type NoActiveOrderError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned when a call to modifyOrder fails to specify any changes */
export type NoChangesSpecifiedError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Node = {
    id: Scalars['ID']['output'];
};

/** Returned if an attempting to refund an Order but neither items nor shipping refund was specified */
export type NothingToRefundError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Notification = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    kind: NotificationKind;
    message: Scalars['String']['output'];
    readAt: Maybe<Scalars['DateTime']['output']>;
    resolution: Maybe<Scalars['String']['output']>;
    resolvedAt: Maybe<Scalars['DateTime']['output']>;
    sourceId: Maybe<Scalars['String']['output']>;
    sourceType: Scalars['String']['output'];
    status: NotificationStatus;
    title: Scalars['String']['output'];
};

export type NotificationKind = 'error' | 'info' | 'success' | 'warning';

export type NotificationList = {
    items: Array<Notification>;
    totalItems: Scalars['Int']['output'];
};

export type NotificationListOptions = {
    /** Case-insensitive contains match against title or message (issue #92 — the full notifications page's search box). */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    status?: InputMaybe<NotificationStatus>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

/** How long notifications of one source type are kept; null days inherit the default rule ('*'). */
export type NotificationRetentionRule = Node & {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    /** Read and resolved notifications. */
    readDays: Maybe<Scalars['Int']['output']>;
    sourceType: Scalars['String']['output'];
    unreadDays: Maybe<Scalars['Int']['output']>;
    updatedAt: Scalars['DateTime']['output'];
    uuid: Scalars['String']['output'];
};

export type NotificationRetentionRuleFilterParameter = {
    _and?: InputMaybe<Array<NotificationRetentionRuleFilterParameter>>;
    _or?: InputMaybe<Array<NotificationRetentionRuleFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    /** Read and resolved notifications. */
    readDays?: InputMaybe<NumberOperators>;
    sourceType?: InputMaybe<StringOperators>;
    unreadDays?: InputMaybe<NumberOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    uuid?: InputMaybe<StringOperators>;
};

/** Whole days, 1 to 3650; null inherits the default rule and is refused on the default rule itself. */
export type NotificationRetentionRuleInput = {
    readDays?: InputMaybe<Scalars['Int']['input']>;
    unreadDays?: InputMaybe<Scalars['Int']['input']>;
};

export type NotificationRetentionRuleList = PaginatedList & {
    items: Array<NotificationRetentionRule>;
    totalItems: Scalars['Int']['output'];
};

export type NotificationRetentionRuleListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<NotificationRetentionRuleFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<NotificationRetentionRuleSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type NotificationRetentionRuleSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    /** Read and resolved notifications. */
    readDays?: InputMaybe<SortOrder>;
    sourceType?: InputMaybe<SortOrder>;
    unreadDays?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    uuid?: InputMaybe<SortOrder>;
};

export type NotificationStatus = 'read' | 'resolved' | 'unread';

/** A notification type a plugin registered; the client labels it by code. No date means nothing of this type is sent. */
export type NotificationTypeSetting = {
    code: Scalars['String']['output'];
    /** Calendar day YYYY-MM-DD: sent on that day and after. */
    enabledFrom: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    uuid: Scalars['String']['output'];
};

/** Operators for filtering on a list of Number fields */
export type NumberListOperators = {
    inList: Scalars['Float']['input'];
};

/** Operators for filtering on a Int or Float field */
export type NumberOperators = {
    between?: InputMaybe<NumberRange>;
    eq?: InputMaybe<Scalars['Float']['input']>;
    gt?: InputMaybe<Scalars['Float']['input']>;
    gte?: InputMaybe<Scalars['Float']['input']>;
    isNull?: InputMaybe<Scalars['Boolean']['input']>;
    lt?: InputMaybe<Scalars['Float']['input']>;
    lte?: InputMaybe<Scalars['Float']['input']>;
};

export type NumberRange = {
    end: Scalars['Float']['input'];
    start: Scalars['Float']['input'];
};

export type OidcAuthInput = {
    state: Scalars['String']['input'];
};

export type OidcSignInInfo = {
    host: Scalars['String']['output'];
    iconUrl: Scalars['String']['output'];
};

export type OidcSignInResult = 'EMAIL_NOT_VERIFIED' | 'FAILED' | 'OK';

export type OidcSignInStart = {
    authorizationUrl: Scalars['String']['output'];
};

export type OpenErpReconciliationIssueListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type OpenPaymentReconciliationIssueListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type OpenReservationReconciliationIssueListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type Order = Node & {
    /** An order is active as long as the payment process has not been completed */
    active: Scalars['Boolean']['output'];
    aggregateOrder: Maybe<Order>;
    aggregateOrderId: Maybe<Scalars['ID']['output']>;
    billingAddress: Maybe<OrderAddress>;
    /** True while the customer or staff may still cancel this order. */
    cancellable: Scalars['Boolean']['output'];
    channels: Array<Channel>;
    /** A unique code for the Order */
    code: Scalars['String']['output'];
    /** The order's own counterparty, else its customer's */
    counterparty: Maybe<Counterparty>;
    /** An array of all coupon codes applied to the Order */
    couponCodes: Array<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    creditLimitExceeded: Scalars['Boolean']['output'];
    /** The order is held for overdue debt. */
    creditOverdue: Scalars['Boolean']['output'];
    currencyCode: CurrencyCode;
    customFields: Maybe<OrderCustomFields>;
    customer: Maybe<Customer>;
    discounts: Array<Discount>;
    fulfillments: Maybe<Array<Fulfillment>>;
    history: HistoryEntryList;
    id: Scalars['ID']['output'];
    /** Every quantity change from the ERP documents, accounting-reflected or not */
    lineChanges: Array<OrderLineChange>;
    lines: Array<OrderLine>;
    modifications: Array<OrderModification>;
    multiplicityEnforced: Scalars['Boolean']['output'];
    nextStates: Array<Scalars['String']['output']>;
    /**
     * The date & time that the Order was placed, i.e. the Customer
     * completed the checkout and the Order is no longer "active"
     */
    orderPlacedAt: Maybe<Scalars['DateTime']['output']>;
    packagesOnlySales: Scalars['Boolean']['output'];
    payments: Maybe<Array<Payment>>;
    /** Promotions applied to the order. Only gets populated after the payment process has completed. */
    promotions: Array<Promotion>;
    sellerOrders: Maybe<Array<Order>>;
    /** What can ship now from warehouse stock; the credit limit is judged on it. */
    shippableAmount: Scalars['Money']['output'];
    shipping: Scalars['Money']['output'];
    shippingAddress: Maybe<OrderAddress>;
    shippingLines: Array<ShippingLine>;
    shippingWithTax: Scalars['Money']['output'];
    /** Order total after corrections and returns; null when the order has no changes */
    soldTotalWithTax: Maybe<Scalars['Money']['output']>;
    state: Scalars['String']['output'];
    statusHistory: Array<OrderStatusHistoryEntry>;
    /**
     * The subTotal is the total of all OrderLines in the Order. This figure also includes any Order-level
     * discounts which have been prorated (proportionally distributed) amongst the items of each OrderLine.
     * To get a total of all OrderLines which does not account for prorated discounts, use the
     * sum of `OrderLine.discountedLinePrice` values.
     */
    subTotal: Scalars['Money']['output'];
    /** Same as subTotal, but inclusive of tax */
    subTotalWithTax: Scalars['Money']['output'];
    /**
     * Surcharges are arbitrary modifications to the Order total which are neither
     * ProductVariants nor discounts resulting from applied Promotions. For example,
     * one-off discounts based on customer interaction, or surcharges based on payment
     * methods.
     */
    surcharges: Array<Surcharge>;
    /** A summary of the taxes being applied to this Order */
    taxSummary: Array<OrderTaxSummary>;
    /** Equal to subTotal plus shipping */
    total: Scalars['Money']['output'];
    totalQuantity: Scalars['Int']['output'];
    /** The final payable amount. Equal to subTotalWithTax plus shippingWithTax */
    totalWithTax: Scalars['Money']['output'];
    type: OrderType;
    updatedAt: Scalars['DateTime']['output'];
};

export type OrderHistoryArgs = {
    options?: InputMaybe<HistoryEntryListOptions>;
};

export type OrderAddress = {
    city: Maybe<Scalars['String']['output']>;
    company: Maybe<Scalars['String']['output']>;
    country: Maybe<Scalars['String']['output']>;
    countryCode: Maybe<Scalars['String']['output']>;
    customFields: Maybe<Scalars['JSON']['output']>;
    fullName: Maybe<Scalars['String']['output']>;
    phoneNumber: Maybe<Scalars['String']['output']>;
    postalCode: Maybe<Scalars['String']['output']>;
    province: Maybe<Scalars['String']['output']>;
    streetLine1: Maybe<Scalars['String']['output']>;
    streetLine2: Maybe<Scalars['String']['output']>;
};

export type OrderAnalytics = {
    limitedToVisibleCustomers: Scalars['Boolean']['output'];
    rows: Array<OrderAnalyticsRow>;
    state: OrderAnalyticsState;
};

export type OrderAnalyticsDimension =
    | 'COUNTERPARTY_MANAGER'
    | 'CUSTOMER'
    | 'MANAGER'
    | 'NONE'
    | 'ORGANIZATION'
    | 'POINT_OF_SALE';

export type OrderAnalyticsEntityFilterInput = {
    exact?: InputMaybe<Scalars['Boolean']['input']>;
    /** Leaves the matching objects out; the names are whole names. */
    exclude?: InputMaybe<Scalars['Boolean']['input']>;
    kind: OrderAnalyticsFilterKind;
    values: Array<Scalars['String']['input']>;
};

export type OrderAnalyticsFilterKind =
    | 'CONTRACT'
    | 'COUNTERPARTY_MANAGER'
    | 'CUSTOMER'
    | 'MANAGER'
    | 'MANUFACTURER'
    | 'ORDER_STATUS'
    | 'ORGANIZATION'
    | 'POINT_OF_SALE'
    | 'PRODUCT'
    /** Order filters matched by the exact text the source sends; the empty value means not specified. */
    | 'SHIPMENT_SCHEME';

export type OrderAnalyticsFilterValue = {
    orderCount: Scalars['Int']['output'];
    /** Empty means orders without a value. */
    value: Scalars['String']['output'];
};

export type OrderAnalyticsFilterValues = {
    state: OrderAnalyticsState;
    values: Array<OrderAnalyticsFilterValue>;
};

export type OrderAnalyticsGranularity = 'DAY' | 'MONTH' | 'NONE';

export type OrderAnalyticsGroupFilterInput = {
    exclude?: InputMaybe<Scalars['Boolean']['input']>;
    ids: Array<Scalars['ID']['input']>;
    kind: OrderAnalyticsGroupKind;
};

export type OrderAnalyticsGroupKind = 'CUSTOMER_GROUP' | 'MANUFACTURER_GROUP' | 'PRODUCT_CATEGORY';

export type OrderAnalyticsGroupOption = {
    id: Scalars['ID']['output'];
    /** The group's name with its parents. */
    name: Scalars['String']['output'];
};

export type OrderAnalyticsInput = {
    administratorId?: InputMaybe<Scalars['ID']['input']>;
    /** A card pins its entity; the id is mivend's, the ERP id never reaches the browser. */
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    dimension: OrderAnalyticsDimension;
    /** Names typed in the filter builder; the server resolves them to ids inside the viewer's scope. */
    entityFilters?: InputMaybe<Array<OrderAnalyticsEntityFilterInput>>;
    from: Scalars['DateTime']['input'];
    granularity: OrderAnalyticsGranularity;
    /** Groups picked in the filter builder (mivend ids); the analytics service expands them. */
    groupFilters?: InputMaybe<Array<OrderAnalyticsGroupFilterInput>>;
    /** Limits counterparty-manager filter and dimension to the main manager of a counterparty. */
    mainManagerOnly?: InputMaybe<Scalars['Boolean']['input']>;
    timeZone?: InputMaybe<Scalars['String']['input']>;
    to: Scalars['DateTime']['input'];
};

export type OrderAnalyticsRow = {
    currency: Scalars['String']['output'];
    dimensionId: Scalars['String']['output'];
    label: Scalars['String']['output'];
    orderCount: Scalars['Int']['output'];
    ordersWithoutAmount: Scalars['Int']['output'];
    periodStart: Maybe<Scalars['DateTime']['output']>;
    productAmount: Scalars['String']['output'];
    productLinesWithoutAmount: Scalars['Int']['output'];
    /** Filled only when a product or manufacturer filter is set; the amounts above are then empty. */
    productQuantity: Scalars['String']['output'];
    turnover: Scalars['String']['output'];
    turnoverExcludingVat: Scalars['String']['output'];
    vatTotal: Scalars['String']['output'];
};

export type OrderAnalyticsState = 'NOT_CONFIGURED' | 'OK' | 'TOO_LARGE' | 'UNAVAILABLE';

export type OrderAnalyticsValueKind = 'ORDER_STATUS' | 'SHIPMENT_SCHEME';

export type OrderCancelOutcome = 'ALREADY_CANCELLED' | 'CANCELLED' | 'CANCEL_REQUESTED';

export type OrderCancelRefusalReason = 'IN_PROGRESS' | 'PAID' | 'REGISTRATION_REJECTED' | 'SHIPPED';

export type OrderCancelRefused = {
    message: Scalars['String']['output'];
    reason: OrderCancelRefusalReason;
};

export type OrderCancelResult = OrderCancelRefused | OrderCancelSuccess;

export type OrderCancelSuccess = {
    outcome: OrderCancelOutcome;
};

export type OrderCheckHealthRow = {
    checkCode: Scalars['String']['output'];
    orderCount: Scalars['Int']['output'];
    /** Reason from the finding facts, e.g. line-organization-stock-short; null when the check has one. */
    reason: Maybe<Scalars['String']['output']>;
    /** Of those, orders whose stored result is marked stale (needs recompute). */
    staleOrderCount: Scalars['Int']['output'];
};

/** Why a staff confirmation of an order is not possible. */
export type OrderConfirmBlocker =
    | 'ALREADY_PROCESSED'
    | 'APPROVAL_NOT_PASSED'
    | 'APPROVAL_PENDING'
    | 'CANCELLED'
    | 'CHECKS_UNAVAILABLE'
    | 'ERP_CONTRACT_MISSING'
    | 'ERP_COUNTERPARTY_MISSING'
    | 'ERP_LINE_DATA_MISSING'
    | 'ERP_REGISTERED'
    | 'EXTERNAL_ORDER'
    | 'HELD_BY_CHECKS'
    | 'INVALID_MULTIPLICITY'
    | 'NO_ERP_USER'
    | 'NO_LINES'
    | 'TERM_REQUEST_OPEN';

export type OrderConfirmability = {
    allowed: Scalars['Boolean']['output'];
    reasons: Array<OrderConfirmBlocker>;
};

export type OrderContractOption = {
    erpId: Scalars['String']['output'];
    isMain: Scalars['Boolean']['output'];
    isSelected: Scalars['Boolean']['output'];
    name: Maybe<Scalars['String']['output']>;
    organizationId: Scalars['String']['output'];
    organizationName: Maybe<Scalars['String']['output']>;
    paymentKind: Maybe<Scalars['String']['output']>;
};

export type OrderCustomFields = {
    actingAdministratorId: Maybe<Scalars['String']['output']>;
    actingSessionId: Maybe<Scalars['String']['output']>;
    approvalDetail: Maybe<Scalars['String']['output']>;
    approvalReason: Maybe<Scalars['String']['output']>;
    approvalState: Maybe<Scalars['String']['output']>;
    branchId: Maybe<Scalars['String']['output']>;
    cancelReason: Maybe<Scalars['String']['output']>;
    cancelRefusalReason: Maybe<Scalars['String']['output']>;
    cancelRequestStatus: Maybe<Scalars['String']['output']>;
    cancelRequestedAt: Maybe<Scalars['DateTime']['output']>;
    counterpartyId: Maybe<Scalars['String']['output']>;
    deliveryAddress: Maybe<Scalars['String']['output']>;
    erpAccounting: Maybe<Scalars['String']['output']>;
    erpChangedVersion: Maybe<Scalars['String']['output']>;
    erpContractId: Maybe<Scalars['String']['output']>;
    erpIsPosted: Maybe<Scalars['Boolean']['output']>;
    erpLinkedDocuments: Maybe<Scalars['String']['output']>;
    erpMarkedForDeletion: Maybe<Scalars['Boolean']['output']>;
    erpOrderId: Maybe<Scalars['String']['output']>;
    erpOrderStatus: Maybe<Scalars['String']['output']>;
    erpPaidAmount: Maybe<Scalars['Float']['output']>;
    erpRegistrationDocumentNumber: Maybe<Scalars['String']['output']>;
    erpRegistrationStatus: Maybe<Scalars['String']['output']>;
    erpRejectionReasonCode: Maybe<Scalars['String']['output']>;
    erpRejectionReasonText: Maybe<Scalars['String']['output']>;
    erpReserveUntil: Maybe<Scalars['DateTime']['output']>;
    erpShippedInSettlements: Maybe<Scalars['String']['output']>;
    erpStateVersion: Maybe<Scalars['String']['output']>;
    erpStatus: Maybe<Scalars['String']['output']>;
    erpStatusAt: Maybe<Scalars['DateTime']['output']>;
    erpStatusBeforeUnposted: Maybe<Scalars['String']['output']>;
    externalLinesIncomplete: Maybe<Scalars['Boolean']['output']>;
    hasCheckFindings: Maybe<Scalars['Boolean']['output']>;
    isExternal: Maybe<Scalars['Boolean']['output']>;
    latestFulfillmentState: Maybe<Scalars['String']['output']>;
    paymentStatus: Maybe<Scalars['String']['output']>;
    pendingCounterpartyErpId: Maybe<Scalars['String']['output']>;
    placedByAdministratorId: Maybe<Scalars['String']['output']>;
    reservationFailedAt: Maybe<Scalars['DateTime']['output']>;
    reservationFailureDetail: Maybe<Scalars['String']['output']>;
    reservationFailureReason: Maybe<Scalars['String']['output']>;
    reservationState: Maybe<Scalars['String']['output']>;
    selectedContractId: Maybe<Scalars['String']['output']>;
    sourceOrderId: Maybe<Scalars['String']['output']>;
    tradingPointId: Maybe<Scalars['String']['output']>;
    uuid: Maybe<Scalars['String']['output']>;
};

export type OrderDeliveryMethod = 'COURIER' | 'PICKUP';

export type OrderFilterParameter = {
    _and?: InputMaybe<Array<OrderFilterParameter>>;
    _or?: InputMaybe<Array<OrderFilterParameter>>;
    actingAdministratorId?: InputMaybe<StringOperators>;
    actingSessionId?: InputMaybe<StringOperators>;
    /** An order is active as long as the payment process has not been completed */
    active?: InputMaybe<BooleanOperators>;
    aggregateOrderId?: InputMaybe<IdOperators>;
    approvalDetail?: InputMaybe<StringOperators>;
    approvalReason?: InputMaybe<StringOperators>;
    approvalState?: InputMaybe<StringOperators>;
    branchId?: InputMaybe<StringOperators>;
    cancelReason?: InputMaybe<StringOperators>;
    cancelRefusalReason?: InputMaybe<StringOperators>;
    cancelRequestStatus?: InputMaybe<StringOperators>;
    cancelRequestedAt?: InputMaybe<DateOperators>;
    /** True while the customer or staff may still cancel this order. */
    cancellable?: InputMaybe<BooleanOperators>;
    /** A unique code for the Order */
    code?: InputMaybe<StringOperators>;
    counterpartyId?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    creditLimitExceeded?: InputMaybe<BooleanOperators>;
    /** The order is held for overdue debt. */
    creditOverdue?: InputMaybe<BooleanOperators>;
    currencyCode?: InputMaybe<StringOperators>;
    customerLastName?: InputMaybe<StringOperators>;
    deliveryAddress?: InputMaybe<StringOperators>;
    erpAccounting?: InputMaybe<StringOperators>;
    erpChangedVersion?: InputMaybe<StringOperators>;
    erpContractId?: InputMaybe<StringOperators>;
    erpIsPosted?: InputMaybe<BooleanOperators>;
    erpLinkedDocuments?: InputMaybe<StringOperators>;
    erpMarkedForDeletion?: InputMaybe<BooleanOperators>;
    erpOrderId?: InputMaybe<StringOperators>;
    erpOrderStatus?: InputMaybe<StringOperators>;
    erpPaidAmount?: InputMaybe<NumberOperators>;
    erpRegistrationDocumentNumber?: InputMaybe<StringOperators>;
    erpRegistrationStatus?: InputMaybe<StringOperators>;
    erpRejectionReasonCode?: InputMaybe<StringOperators>;
    erpRejectionReasonText?: InputMaybe<StringOperators>;
    erpReserveUntil?: InputMaybe<DateOperators>;
    erpShippedInSettlements?: InputMaybe<StringOperators>;
    erpStateVersion?: InputMaybe<StringOperators>;
    erpStatus?: InputMaybe<StringOperators>;
    erpStatusAt?: InputMaybe<DateOperators>;
    erpStatusBeforeUnposted?: InputMaybe<StringOperators>;
    externalLinesIncomplete?: InputMaybe<BooleanOperators>;
    hasCheckFindings?: InputMaybe<BooleanOperators>;
    id?: InputMaybe<IdOperators>;
    isExternal?: InputMaybe<BooleanOperators>;
    latestFulfillmentState?: InputMaybe<StringOperators>;
    multiplicityEnforced?: InputMaybe<BooleanOperators>;
    /**
     * The date & time that the Order was placed, i.e. the Customer
     * completed the checkout and the Order is no longer "active"
     */
    orderPlacedAt?: InputMaybe<DateOperators>;
    packagesOnlySales?: InputMaybe<BooleanOperators>;
    paymentStatus?: InputMaybe<StringOperators>;
    pendingCounterpartyErpId?: InputMaybe<StringOperators>;
    placedByAdministratorId?: InputMaybe<StringOperators>;
    reservationFailedAt?: InputMaybe<DateOperators>;
    reservationFailureDetail?: InputMaybe<StringOperators>;
    reservationFailureReason?: InputMaybe<StringOperators>;
    reservationState?: InputMaybe<StringOperators>;
    selectedContractId?: InputMaybe<StringOperators>;
    /** What can ship now from warehouse stock; the credit limit is judged on it. */
    shippableAmount?: InputMaybe<NumberOperators>;
    shipping?: InputMaybe<NumberOperators>;
    shippingWithTax?: InputMaybe<NumberOperators>;
    /** Order total after corrections and returns; null when the order has no changes */
    soldTotalWithTax?: InputMaybe<NumberOperators>;
    sourceOrderId?: InputMaybe<StringOperators>;
    state?: InputMaybe<StringOperators>;
    /**
     * The subTotal is the total of all OrderLines in the Order. This figure also includes any Order-level
     * discounts which have been prorated (proportionally distributed) amongst the items of each OrderLine.
     * To get a total of all OrderLines which does not account for prorated discounts, use the
     * sum of `OrderLine.discountedLinePrice` values.
     */
    subTotal?: InputMaybe<NumberOperators>;
    /** Same as subTotal, but inclusive of tax */
    subTotalWithTax?: InputMaybe<NumberOperators>;
    /** Equal to subTotal plus shipping */
    total?: InputMaybe<NumberOperators>;
    totalQuantity?: InputMaybe<NumberOperators>;
    /** The final payable amount. Equal to subTotalWithTax plus shippingWithTax */
    totalWithTax?: InputMaybe<NumberOperators>;
    tradingPointId?: InputMaybe<StringOperators>;
    transactionId?: InputMaybe<StringOperators>;
    type?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    uuid?: InputMaybe<StringOperators>;
};

/** Returned when an order operation is rejected by an OrderInterceptor method. */
export type OrderInterceptorError = ErrorResult & {
    errorCode: ErrorCode;
    interceptorError: Scalars['String']['output'];
    message: Scalars['String']['output'];
};

/** Returned when the maximum order size limit has been reached. */
export type OrderLimitError = ErrorResult & {
    errorCode: ErrorCode;
    maxItems: Scalars['Int']['output'];
    message: Scalars['String']['output'];
};

export type OrderLine = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<OrderLineCustomFields>;
    /** The price of the line including discounts, excluding tax */
    discountedLinePrice: Scalars['Money']['output'];
    /** The price of the line including discounts and tax */
    discountedLinePriceWithTax: Scalars['Money']['output'];
    /**
     * The price of a single unit including discounts, excluding tax.
     *
     * If Order-level discounts have been applied, this will not be the
     * actual taxable unit price (see `proratedUnitPrice`), but is generally the
     * correct price to display to customers to avoid confusion
     * about the internal handling of distributed Order-level discounts.
     */
    discountedUnitPrice: Scalars['Money']['output'];
    /** The price of a single unit including discounts and tax */
    discountedUnitPriceWithTax: Scalars['Money']['output'];
    discounts: Array<Discount>;
    featuredAsset: Maybe<Asset>;
    fulfillmentLines: Maybe<Array<FulfillmentLine>>;
    id: Scalars['ID']['output'];
    /** The total price of the line excluding tax and discounts. */
    linePrice: Scalars['Money']['output'];
    /** The total price of the line including tax but excluding discounts. */
    linePriceWithTax: Scalars['Money']['output'];
    /** The total tax on this line */
    lineTax: Scalars['Money']['output'];
    order: Order;
    /** The quantity at the time the Order was placed */
    orderPlacedQuantity: Scalars['Int']['output'];
    productVariant: ProductVariant;
    /**
     * The actual line price, taking into account both item discounts _and_ prorated (proportionally-distributed)
     * Order-level discounts. This value is the true economic value of the OrderLine, and is used in tax
     * and refund calculations.
     */
    proratedLinePrice: Scalars['Money']['output'];
    /** The proratedLinePrice including tax */
    proratedLinePriceWithTax: Scalars['Money']['output'];
    /**
     * The actual unit price, taking into account both item discounts _and_ prorated (proportionally-distributed)
     * Order-level discounts. This value is the true economic value of the OrderItem, and is used in tax
     * and refund calculations.
     */
    proratedUnitPrice: Scalars['Money']['output'];
    /** The proratedUnitPrice including tax */
    proratedUnitPriceWithTax: Scalars['Money']['output'];
    /** The quantity of items purchased */
    quantity: Scalars['Int']['output'];
    taxLines: Array<TaxLine>;
    taxRate: Scalars['Float']['output'];
    /** The price of a single unit, excluding tax and discounts */
    unitPrice: Scalars['Money']['output'];
    /** Non-zero if the unitPrice has changed since it was initially added to Order */
    unitPriceChangeSinceAdded: Scalars['Money']['output'];
    /** The price of a single unit, including tax but excluding discounts */
    unitPriceWithTax: Scalars['Money']['output'];
    /** Non-zero if the unitPriceWithTax has changed since it was initially added to Order */
    unitPriceWithTaxChangeSinceAdded: Scalars['Money']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type OrderLineAvailability = {
    /** What the warehouse and the line's own organization can cover now. */
    available: Scalars['Int']['output'];
    /** available capped at the ordered quantity. */
    fitting: Scalars['Int']['output'];
    /** warehouse | organization, null when the line is fully covered. */
    limitedBy: Maybe<Scalars['String']['output']>;
    needed: Scalars['Int']['output'];
    orderLineId: Scalars['ID']['output'];
    organizations: Array<OrderLineOrganizationStock>;
    /** The pack multiple the quantity must respect. */
    step: Scalars['Int']['output'];
    /** The order.warehouse-stock condition computed now. */
    warehouseShort: Scalars['Boolean']['output'];
    warehouses: Array<OrderLineWarehouseStock>;
};

export type OrderLineChange = {
    /** Ordered plus all shown events */
    actual: Scalars['Float']['output'];
    events: Array<OrderLineChangeEvent>;
    orderLineId: Scalars['ID']['output'];
    ordered: Scalars['Float']['output'];
};

export type OrderLineChangeEvent = {
    documentDate: Maybe<Scalars['DateTime']['output']>;
    documentNumber: Scalars['String']['output'];
    /** realization, realization-correction or return; the client picks icon and wording by it */
    kind: Scalars['String']['output'];
    /** Signed, in the order line's unit */
    quantity: Scalars['Float']['output'];
    /** Quantity left after this event */
    remainder: Scalars['Float']['output'];
    subtitleKey: Scalars['String']['output'];
    titleKey: Scalars['String']['output'];
};

export type OrderLineCustomFields = {
    manualPriceReason: Maybe<Scalars['String']['output']>;
    manualPriceSetterErpId: Maybe<Scalars['String']['output']>;
    manualUnitPrice: Maybe<Scalars['Int']['output']>;
    organizationId: Maybe<Scalars['Int']['output']>;
};

export type OrderLineCustomFieldsInput = {
    manualPriceReason?: InputMaybe<Scalars['String']['input']>;
    manualPriceSetterErpId?: InputMaybe<Scalars['String']['input']>;
    manualUnitPrice?: InputMaybe<Scalars['Int']['input']>;
    organizationId?: InputMaybe<Scalars['Int']['input']>;
};

/** The discount of one order line in percent of the customer's price without any manual or order-dependent discount. */
export type OrderLineDiscount = {
    discountPercent: Maybe<Scalars['Float']['output']>;
    orderLineId: Scalars['ID']['output'];
};

export type OrderLineInput = {
    customFields?: InputMaybe<OrderLineCustomFieldsInput>;
    orderLineId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type OrderLineOrganizationStock = {
    hasContract: Scalars['Boolean']['output'];
    id: Scalars['String']['output'];
    name: Maybe<Scalars['String']['output']>;
    selling: Scalars['Boolean']['output'];
    stock: Scalars['Float']['output'];
};

export type OrderLineQuote = {
    /** What the branch warehouses can cover now (the line's own organization cap applies once it is added). */
    available: Scalars['Int']['output'];
    /** The order's customer price for one unit, in the order's price terms. */
    customerPrice: Scalars['Int']['output'];
    /** The quantity must be a multiple of this (pack rule or enforced multiplicity); 1 when free. */
    multiple: Scalars['Int']['output'];
    name: Scalars['String']['output'];
    /** What the line discount is measured from; the customer price itself (a placed line list price already carries it). */
    referencePrice: Scalars['Int']['output'];
    sku: Scalars['String']['output'];
    /** The variant's sales unit from the ERP unit data; null when it has none. */
    unitName: Maybe<Scalars['String']['output']>;
    variantId: Scalars['ID']['output'];
};

export type OrderLineRetroBonus = {
    /** Null when the rule has a threshold. */
    amount: Maybe<Scalars['Money']['output']>;
    orderLineId: Scalars['ID']['output'];
    percent: Scalars['Float']['output'];
};

export type OrderLineShortfall = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    keptQuantity: Scalars['Int']['output'];
    /** warehouse | organization: the source that limited the line when it was cut. */
    limitedBy: Maybe<Scalars['String']['output']>;
    name: Maybe<Scalars['String']['output']>;
    orderLineId: Scalars['ID']['output'];
    productVariantId: Scalars['ID']['output'];
    requestedQuantity: Scalars['Int']['output'];
    shortfallQuantity: Scalars['Int']['output'];
    sku: Maybe<Scalars['String']['output']>;
};

export type OrderLineSplitOutcome = {
    kept: Scalars['Int']['output'];
    orderLineId: Scalars['ID']['output'];
    requested: Scalars['Int']['output'];
    shortfall: Scalars['Int']['output'];
};

export type OrderLineWarehouseStock = {
    free: Scalars['Int']['output'];
    name: Maybe<Scalars['String']['output']>;
    warehouseErpId: Scalars['String']['output'];
};

export type OrderList = PaginatedList & {
    items: Array<Order>;
    totalItems: Scalars['Int']['output'];
};

export type OrderListFilter = {
    _and?: InputMaybe<Array<OrderListFilter>>;
    /** The customer's assigned manager (administrator id); the empty value matches none assigned. */
    assignedManagerId?: InputMaybe<StringOperators>;
    branchId?: InputMaybe<StringOperators>;
    code?: InputMaybe<StringOperators>;
    counterpartyId?: InputMaybe<IdOperators>;
    createdAt?: InputMaybe<DateOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    erpStatus?: InputMaybe<StringOperators>;
    hasCheckFindings?: InputMaybe<BooleanOperators>;
    orderPlacedAt?: InputMaybe<DateOperators>;
    placedByAdministratorId?: InputMaybe<StringOperators>;
    reservationFailureReason?: InputMaybe<StringOperators>;
    reservationState?: InputMaybe<StringOperators>;
    state?: InputMaybe<StringOperators>;
    totalWithTax?: InputMaybe<NumberOperators>;
    tradingPointId?: InputMaybe<StringOperators>;
};

/** Paging, filter and sort for visibleOrders; field names are a fixed whitelist, at most 20 conditions. */
export type OrderListInput = {
    filter?: InputMaybe<OrderListFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<OrderListSort>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type OrderListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<OrderFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<OrderSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type OrderListSort = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    orderPlacedAt?: InputMaybe<SortOrder>;
    state?: InputMaybe<SortOrder>;
    totalWithTax?: InputMaybe<SortOrder>;
};

export type OrderModification = Node & {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    isSettled: Scalars['Boolean']['output'];
    lines: Array<OrderModificationLine>;
    note: Scalars['String']['output'];
    payment: Maybe<Payment>;
    priceChange: Scalars['Money']['output'];
    refund: Maybe<Refund>;
    surcharges: Maybe<Array<Surcharge>>;
    updatedAt: Scalars['DateTime']['output'];
};

/** Returned when attempting to modify the contents of an Order that is not in the `AddingItems` state. */
export type OrderModificationError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type OrderModificationLine = {
    modification: OrderModification;
    modificationId: Scalars['ID']['output'];
    orderLine: OrderLine;
    orderLineId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
};

/** Returned when attempting to modify the contents of an Order that is not in the `Modifying` state. */
export type OrderModificationStateError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type OrderPaymentSummary = {
    /** Sum of paymentStatus='captured' PaymentAttempt rows for this order — see PaymentAttemptQueryService.sumCapturedAmountsByOrderIds for what's deliberately not netted out (refunds/disputes). */
    capturedAmount: Scalars['Int']['output'];
    orderId: Scalars['ID']['output'];
};

export type OrderPrepaymentApproval = {
    /** True when staff can still request a credit limit for this unpaid prepayment order. */
    canRequest: Scalars['Boolean']['output'];
    /** waiting, approved or rejected; null while no prepayment request exists. */
    state: Maybe<Scalars['String']['output']>;
};

export type OrderProcessState = {
    name: Scalars['String']['output'];
    to: Array<Scalars['String']['output']>;
};

export type OrderReservationDetail = {
    orderLineId: Scalars['ID']['output'];
    productVariantId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
    sku: Scalars['String']['output'];
    source: ReservationSource;
    status: Scalars['String']['output'];
    until: Maybe<Scalars['DateTime']['output']>;
};

export type OrderReservationEnd = {
    endsAt: Scalars['DateTime']['output'];
    orderId: Scalars['ID']['output'];
};

/** The retro bonus the customer's active rules promise on one order line; display only, never part of the price. */
export type OrderRetroBonus = {
    /** True when the customer has at least one active rule, even if none covers a line of this order. */
    hasRules: Scalars['Boolean']['output'];
    lines: Array<OrderLineRetroBonus>;
};

export type OrderSortParameter = {
    actingAdministratorId?: InputMaybe<SortOrder>;
    actingSessionId?: InputMaybe<SortOrder>;
    aggregateOrderId?: InputMaybe<SortOrder>;
    approvalDetail?: InputMaybe<SortOrder>;
    approvalReason?: InputMaybe<SortOrder>;
    approvalState?: InputMaybe<SortOrder>;
    branchId?: InputMaybe<SortOrder>;
    cancelReason?: InputMaybe<SortOrder>;
    cancelRefusalReason?: InputMaybe<SortOrder>;
    cancelRequestStatus?: InputMaybe<SortOrder>;
    cancelRequestedAt?: InputMaybe<SortOrder>;
    /** A unique code for the Order */
    code?: InputMaybe<SortOrder>;
    counterpartyId?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    customerLastName?: InputMaybe<SortOrder>;
    deliveryAddress?: InputMaybe<SortOrder>;
    erpAccounting?: InputMaybe<SortOrder>;
    erpChangedVersion?: InputMaybe<SortOrder>;
    erpContractId?: InputMaybe<SortOrder>;
    erpIsPosted?: InputMaybe<SortOrder>;
    erpLinkedDocuments?: InputMaybe<SortOrder>;
    erpMarkedForDeletion?: InputMaybe<SortOrder>;
    erpOrderId?: InputMaybe<SortOrder>;
    erpOrderStatus?: InputMaybe<SortOrder>;
    erpPaidAmount?: InputMaybe<SortOrder>;
    erpRegistrationDocumentNumber?: InputMaybe<SortOrder>;
    erpRegistrationStatus?: InputMaybe<SortOrder>;
    erpRejectionReasonCode?: InputMaybe<SortOrder>;
    erpRejectionReasonText?: InputMaybe<SortOrder>;
    erpReserveUntil?: InputMaybe<SortOrder>;
    erpShippedInSettlements?: InputMaybe<SortOrder>;
    erpStateVersion?: InputMaybe<SortOrder>;
    erpStatus?: InputMaybe<SortOrder>;
    erpStatusAt?: InputMaybe<SortOrder>;
    erpStatusBeforeUnposted?: InputMaybe<SortOrder>;
    externalLinesIncomplete?: InputMaybe<SortOrder>;
    hasCheckFindings?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    isExternal?: InputMaybe<SortOrder>;
    latestFulfillmentState?: InputMaybe<SortOrder>;
    /**
     * The date & time that the Order was placed, i.e. the Customer
     * completed the checkout and the Order is no longer "active"
     */
    orderPlacedAt?: InputMaybe<SortOrder>;
    paymentStatus?: InputMaybe<SortOrder>;
    pendingCounterpartyErpId?: InputMaybe<SortOrder>;
    placedByAdministratorId?: InputMaybe<SortOrder>;
    reservationFailedAt?: InputMaybe<SortOrder>;
    reservationFailureDetail?: InputMaybe<SortOrder>;
    reservationFailureReason?: InputMaybe<SortOrder>;
    reservationState?: InputMaybe<SortOrder>;
    selectedContractId?: InputMaybe<SortOrder>;
    /** What can ship now from warehouse stock; the credit limit is judged on it. */
    shippableAmount?: InputMaybe<SortOrder>;
    shipping?: InputMaybe<SortOrder>;
    shippingWithTax?: InputMaybe<SortOrder>;
    /** Order total after corrections and returns; null when the order has no changes */
    soldTotalWithTax?: InputMaybe<SortOrder>;
    sourceOrderId?: InputMaybe<SortOrder>;
    state?: InputMaybe<SortOrder>;
    /**
     * The subTotal is the total of all OrderLines in the Order. This figure also includes any Order-level
     * discounts which have been prorated (proportionally distributed) amongst the items of each OrderLine.
     * To get a total of all OrderLines which does not account for prorated discounts, use the
     * sum of `OrderLine.discountedLinePrice` values.
     */
    subTotal?: InputMaybe<SortOrder>;
    /** Same as subTotal, but inclusive of tax */
    subTotalWithTax?: InputMaybe<SortOrder>;
    /** Equal to subTotal plus shipping */
    total?: InputMaybe<SortOrder>;
    totalQuantity?: InputMaybe<SortOrder>;
    /** The final payable amount. Equal to subTotalWithTax plus shippingWithTax */
    totalWithTax?: InputMaybe<SortOrder>;
    tradingPointId?: InputMaybe<SortOrder>;
    transactionId?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    uuid?: InputMaybe<SortOrder>;
};

/** Returned if there is an error in transitioning the Order state */
export type OrderStateTransitionError = ErrorResult & {
    errorCode: ErrorCode;
    fromState: Scalars['String']['output'];
    message: Scalars['String']['output'];
    toState: Scalars['String']['output'];
    transitionError: Scalars['String']['output'];
};

export type OrderStatusHistoryEntry = {
    occurredAt: Scalars['DateTime']['output'];
    previousStatus: Maybe<Scalars['String']['output']>;
    reference: Maybe<OrderStatusReferenceInfo>;
    status: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type OrderStatusInfo = {
    cancelled: Scalars['Boolean']['output'];
    code: Scalars['String']['output'];
    customerGroup: Scalars['String']['output'];
    customerVisible: Scalars['Boolean']['output'];
    delivered: Scalars['Boolean']['output'];
    description: Scalars['String']['output'];
    name: Scalars['String']['output'];
    rank: Scalars['Int']['output'];
    rejected: Scalars['Boolean']['output'];
    shipped: Scalars['Boolean']['output'];
    terminal: Scalars['Boolean']['output'];
    warehouseStarted: Scalars['Boolean']['output'];
};

export type OrderStatusReferenceInfo = {
    code: Scalars['String']['output'];
    customerVisible: Scalars['Boolean']['output'];
    description: Scalars['String']['output'];
    name: Scalars['String']['output'];
};

/**
 * A summary of the taxes being applied to this order, grouped
 * by taxRate.
 */
export type OrderTaxSummary = {
    /** A description of this tax */
    description: Scalars['String']['output'];
    /** The total net price of OrderLines to which this taxRate applies */
    taxBase: Scalars['Money']['output'];
    /** The taxRate as a percentage */
    taxRate: Scalars['Float']['output'];
    /** The total tax being applied to the Order at this taxRate */
    taxTotal: Scalars['Money']['output'];
};

export type OrderType = 'Aggregate' | 'Regular' | 'Seller';

export type OrganizationRequisites = {
    createdAt: Scalars['DateTime']['output'];
    erpId: Scalars['String']['output'];
    /** True when both inn and legalAddress are non-null (see OrganizationFieldResolver). */
    hasCompleteRequisites: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    legalName: Scalars['String']['output'];
};

export type PaginatedList = {
    items: Array<Node>;
    totalItems: Scalars['Int']['output'];
};

/** The commercial relationship a manager works with; legal requisites stay on its counterparties. */
export type Partner = {
    /** Counterparties linked today. */
    counterpartyCount: Scalars['Int']['output'];
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    /** Numeric reference for people; never an identifier. */
    number: Scalars['String']['output'];
    responsibleAdministratorId: Maybe<Scalars['ID']['output']>;
    /** Empty when the administrator no longer exists. */
    responsibleName: Maybe<Scalars['String']['output']>;
    /** Why staff must review the partner, for example oversized; empty when there is nothing to review. */
    reviewReason: Maybe<Scalars['String']['output']>;
    reviewedAt: Maybe<Scalars['DateTime']['output']>;
    reviewedById: Maybe<Scalars['ID']['output']>;
    /** active or inactive. */
    status: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

/** A counterparty of a partner, shown by reference: its requisites are read from the counterparty. */
export type PartnerCounterparty = {
    counterpartyId: Scalars['ID']['output'];
    erpId: Scalars['String']['output'];
    inn: Maybe<Scalars['String']['output']>;
    kpp: Maybe<Scalars['String']['output']>;
    name: Scalars['String']['output'];
    /** Calendar day YYYY-MM-DD the counterparty joined the partner. */
    validFrom: Scalars['String']['output'];
};

export type PartnerCounterpartyList = {
    items: Array<PartnerCounterparty>;
    totalItems: Scalars['Int']['output'];
};

export type PartnerCreateInput = {
    /** The partner starts with this counterparty; it must not belong to another partner. */
    counterpartyId: Scalars['ID']['input'];
    /** Defaults to the counterparty name. */
    name?: InputMaybe<Scalars['String']['input']>;
    /** Defaults to the creator. */
    responsibleAdministratorId?: InputMaybe<Scalars['ID']['input']>;
    status?: InputMaybe<Scalars['String']['input']>;
};

export type PartnerFilterParameter = {
    _and?: InputMaybe<Array<PartnerFilterParameter>>;
    _or?: InputMaybe<Array<PartnerFilterParameter>>;
    counterpartyName?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    inn?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    number?: InputMaybe<StringOperators>;
    responsibleId?: InputMaybe<StringOperators>;
    reviewReason?: InputMaybe<StringOperators>;
    status?: InputMaybe<StringOperators>;
};

export type PartnerInput = {
    name: Scalars['String']['input'];
    responsibleAdministratorId?: InputMaybe<Scalars['ID']['input']>;
    status?: InputMaybe<Scalars['String']['input']>;
};

export type PartnerList = {
    items: Array<Partner>;
    totalItems: Scalars['Int']['output'];
};

export type PartnerListOptions = {
    filter?: InputMaybe<PartnerFilterParameter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<PartnerSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type PartnerPerson = {
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

export type PartnerPopulationBucket = {
    count: Scalars['Int']['output'];
    label: Scalars['String']['output'];
};

export type PartnerPopulationFlagCount = {
    count: Scalars['Int']['output'];
    /** head-missing, head-other-tax-id, tax-id-placeholder, same-tax-id-other-registration or oversized; informational, every component is written. */
    flag: Scalars['String']['output'];
};

export type PartnerPopulationLargest = {
    name: Scalars['String']['output'];
    partnerKey: Scalars['ID']['output'];
    reasons: Array<Scalars['String']['output']>;
    responsibleManagerId: Maybe<Scalars['String']['output']>;
    size: Scalars['Int']['output'];
    status: Scalars['String']['output'];
};

export type PartnerPopulationLargestList = {
    items: Array<PartnerPopulationLargest>;
    totalItems: Scalars['Int']['output'];
};

/** Dry run of forming partners from counterparties; writes nothing. Reasons are informational, only oversized components are flagged for staff review. */
export type PartnerPopulationPreview = {
    alreadyLinked: Scalars['Int']['output'];
    counterparties: Scalars['Int']['output'];
    largest: PartnerPopulationLargestList;
    partnersToCreate: Scalars['Int']['output'];
    reasonCounts: Array<PartnerPopulationFlagCount>;
    samples: PartnerPopulationSampleList;
    singles: Scalars['Int']['output'];
    sizeBuckets: Array<PartnerPopulationBucket>;
};

export type PartnerPopulationSample = {
    counterpartyId: Maybe<Scalars['ID']['output']>;
    flag: Scalars['String']['output'];
    /** Smallest counterparty id of the component; not a partner id. */
    partnerKey: Scalars['ID']['output'];
    partnerName: Scalars['String']['output'];
    size: Scalars['Int']['output'];
};

export type PartnerPopulationSampleList = {
    items: Array<PartnerPopulationSample>;
    totalItems: Scalars['Int']['output'];
};

export type PartnerSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
};

/** One audited structure operation; reasons are written by the person who did it. */
export type PartnerStructureLogEntry = {
    actorAdministratorId: Maybe<Scalars['ID']['output']>;
    counterpartyIds: Array<Scalars['ID']['output']>;
    createdAt: Scalars['DateTime']['output'];
    /** Calendar day YYYY-MM-DD the change counts from. */
    effectiveDate: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    /** move, split, merge or review-resolve. */
    operation: Scalars['String']['output'];
    partnerIds: Array<Scalars['ID']['output']>;
    reason: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type PartnerStructureLogList = {
    items: Array<PartnerStructureLogEntry>;
    totalItems: Scalars['Int']['output'];
};

export type PasswordResetIdentity = {
    emailAddress: Scalars['String']['output'];
    firstName: Scalars['String']['output'];
    lastName: Scalars['String']['output'];
};

export type Payment = Node & {
    amount: Scalars['Money']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    errorMessage: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    metadata: Maybe<Scalars['JSON']['output']>;
    method: Scalars['String']['output'];
    nextStates: Array<Scalars['String']['output']>;
    refunds: Array<Refund>;
    state: Scalars['String']['output'];
    transactionId: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

export type PaymentAttempt = {
    amount: Scalars['Int']['output'];
    channel: Scalars['String']['output'];
    /** Only populated when returned from visiblePayments (joined from its ProformaInvoice) — null elsewhere. */
    counterpartyId: Maybe<Scalars['ID']['output']>;
    /** visiblePayments only: the customer's short name. */
    counterpartyShortName: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    currencyCode: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    /** The payment's own internal, human-facing business number — generated the same way as Order.code/ProformaInvoice.number/DiscountGrant.number. See PaymentAttempt.number's own doc comment (payment-attempt.entity.ts) for why this is distinct from providerPaymentId below (the external-integration-rules skill). */
    number: Scalars['String']['output'];
    /** visiblePayments only: the number of the order the payment belongs to. */
    orderCode: Maybe<Scalars['String']['output']>;
    paymentStatus: Scalars['String']['output'];
    proformaInvoiceId: Maybe<Scalars['ID']['output']>;
    /** visiblePayments only: the number of the proforma invoice this payment belongs to. */
    proformaInvoiceNumber: Maybe<Scalars['String']['output']>;
    /** The payment's real external reference — an acquirer RRN, a branch kassa receipt number, an ERP payment-document id, or (until a real acquirer is wired in) a clearly-marked stub value. Mandatory for every channel; used for reconciliation, never as this payment's own displayed identity. */
    providerPaymentId: Scalars['String']['output'];
};

export type PaymentAttemptList = {
    items: Array<PaymentAttempt>;
    totalItems: Scalars['Int']['output'];
};

/** Manager payment card: one visible payment with its customer, proforma invoice, order and the 50 newest refunds. */
export type PaymentCard = {
    amount: Scalars['Int']['output'];
    channel: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    currencyCode: Scalars['String']['output'];
    customer: Maybe<PaymentCardCustomer>;
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    order: Maybe<PaymentCardOrder>;
    paymentStatus: Scalars['String']['output'];
    proformaInvoice: Maybe<PaymentCardProforma>;
    providerPaymentId: Scalars['String']['output'];
    refunds: Array<PaymentCardRefund>;
};

export type PaymentCardCustomer = {
    id: Scalars['ID']['output'];
    inn: Maybe<Scalars['String']['output']>;
    shortName: Maybe<Scalars['String']['output']>;
};

export type PaymentCardOrder = {
    code: Scalars['String']['output'];
    currencyCode: Scalars['String']['output'];
    orderTotal: Scalars['Int']['output'];
    state: Scalars['String']['output'];
};

export type PaymentCardProforma = {
    amount: Scalars['Int']['output'];
    currencyCode: Scalars['String']['output'];
    /** current | superseded | cancelled; never the stored status. */
    displayStatus: Scalars['String']['output'];
    dueDate: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    version: Scalars['Int']['output'];
};

export type PaymentCardRefund = {
    amount: Scalars['Int']['output'];
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    reason: Scalars['String']['output'];
    status: Scalars['String']['output'];
};

/** Filtered on the server inside the caller's visible set; field names are a fixed whitelist. */
export type PaymentFilterParameter = {
    _and?: InputMaybe<Array<PaymentFilterParameter>>;
    _or?: InputMaybe<Array<PaymentFilterParameter>>;
    amount?: InputMaybe<NumberOperators>;
    branchId?: InputMaybe<StringOperators>;
    channel?: InputMaybe<StringOperators>;
    counterpartyId?: InputMaybe<IdOperators>;
    createdAt?: InputMaybe<DateOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    customerInn?: InputMaybe<StringOperators>;
    number?: InputMaybe<StringOperators>;
    orderCode?: InputMaybe<StringOperators>;
    organization?: InputMaybe<StringOperators>;
    organizationErpId?: InputMaybe<StringOperators>;
    organizationId?: InputMaybe<IdOperators>;
    proformaInvoiceNumber?: InputMaybe<StringOperators>;
    /** Payment status. */
    status?: InputMaybe<StringOperators>;
    tradingPointId?: InputMaybe<StringOperators>;
};

export type PaymentInboxSweepResult = {
    failed: Scalars['Int']['output'];
    processed: Scalars['Int']['output'];
};

export type PaymentListOptions = {
    channel?: InputMaybe<Scalars['String']['input']>;
    filter?: InputMaybe<PaymentFilterParameter>;
    /** Substring match against the payment's own internal number (PaymentAttempt.number) — never providerPaymentId — the customer name and INN. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<PaymentSortParameter>;
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type PaymentMethod = Node & {
    checker: Maybe<ConfigurableOperation>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    handler: ConfigurableOperation;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    translations: Array<PaymentMethodTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type PaymentMethodFilterParameter = {
    _and?: InputMaybe<Array<PaymentMethodFilterParameter>>;
    _or?: InputMaybe<Array<PaymentMethodFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    id?: InputMaybe<IdOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type PaymentMethodList = PaginatedList & {
    items: Array<PaymentMethod>;
    totalItems: Scalars['Int']['output'];
};

export type PaymentMethodListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<PaymentMethodFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<PaymentMethodSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

/**
 * Returned when a call to modifyOrder fails to include a paymentMethod even
 * though the price has increased as a result of the changes.
 */
export type PaymentMethodMissingError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type PaymentMethodQuote = {
    code: Scalars['String']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    eligibilityMessage: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    isEligible: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
};

export type PaymentMethodSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type PaymentMethodTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type PaymentMethodTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

/** Returned if an attempting to refund a Payment against OrderLines from a different Order */
export type PaymentOrderMismatchError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type PaymentReconciliationIssue = {
    actualAmount: Maybe<Scalars['Int']['output']>;
    actualCurrency: Maybe<Scalars['String']['output']>;
    detectedAt: Scalars['DateTime']['output'];
    erpDocumentId: Maybe<Scalars['String']['output']>;
    expectedAmount: Maybe<Scalars['Int']['output']>;
    expectedCurrency: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    issueType: Scalars['String']['output'];
    organizationId: Maybe<Scalars['ID']['output']>;
    paymentId: Maybe<Scalars['ID']['output']>;
    proformaInvoiceId: Maybe<Scalars['ID']['output']>;
    providerPaymentId: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
};

export type PaymentReconciliationIssueList = {
    items: Array<PaymentReconciliationIssue>;
    totalItems: Scalars['Int']['output'];
};

export type PaymentRefund = {
    amount: Scalars['Int']['output'];
    id: Scalars['ID']['output'];
    paymentId: Scalars['ID']['output'];
    providerRefundId: Maybe<Scalars['String']['output']>;
    reason: Scalars['String']['output'];
    status: Scalars['String']['output'];
};

export type PaymentSortParameter = {
    amount?: InputMaybe<SortOrder>;
    channel?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    customer?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
};

/** Returned when there is an error in transitioning the Payment state */
export type PaymentStateTransitionError = ErrorResult & {
    errorCode: ErrorCode;
    fromState: Scalars['String']['output'];
    message: Scalars['String']['output'];
    toState: Scalars['String']['output'];
    transitionError: Scalars['String']['output'];
};

/**
 * @description
 * Permissions for administrators and customers. Used to control access to
 * GraphQL resolvers via the {@link Allow} decorator.
 *
 * ## Understanding Permission.Owner
 *
 * `Permission.Owner` is a special permission which is used in some Vendure resolvers to indicate that that resolver should only
 * be accessible to the "owner" of that resource.
 *
 * For example, the Shop API `activeCustomer` query resolver should only return the Customer object for the "owner" of that Customer, i.e.
 * based on the activeUserId of the current session. As a result, the resolver code looks like this:
 *
 * @example
 * ```TypeScript
 * \@Query()
 * \@Allow(Permission.Owner)
 * async activeCustomer(\@Ctx() ctx: RequestContext): Promise<Customer | undefined> {
 *   const userId = ctx.activeUserId;
 *   if (userId) {
 *     return this.customerService.findOneByUserId(ctx, userId);
 *   }
 * }
 * ```
 *
 * Here we can see that the "ownership" must be enforced by custom logic inside the resolver. Since "ownership" cannot be defined generally
 * nor statically encoded at build-time, any resolvers using `Permission.Owner` **must** include logic to enforce that only the owner
 * of the resource has access. If not, then it is the equivalent of using `Permission.Public`.
 *
 *
 * @docsCategory common
 */
export type Permission =
    /** Adjust an order line price directly, as long as it stays at/above the floor price (layer 5 gate) */
    | 'AdjustPriceWithinLimit'
    /** Authenticated means simply that the user is logged in */
    | 'Authenticated'
    /** May be chosen as the assignee (the responsible person) of a sales territory; the territory pickers list only holders of this right (#433) */
    | 'BeTerritoryAssignee'
    /** Run the bulk operation that extends the term of many contracts at once; each contract is checked against the actor scope (#469) */
    | 'BulkRenewContracts'
    /** Cancel a pending order on behalf of a customer (refused once an order or sale exists in the ERP, see docs/order-contracts.md) */
    | 'CancelOrder'
    /** Confirm or release a manual order reservation (order-confirmation flow, see docs/order-flow.md) */
    | 'ConfirmOrder'
    /** Mark a cash or bank-transfer payment as received (settles the order payment, see docs/payments.md) */
    | 'ConfirmPaymentReceived'
    /** Grants permission to create Administrator */
    | 'CreateAdministrator'
    /** Grants permission to create ApiKey */
    | 'CreateApiKey'
    /** Grants permission to create Asset */
    | 'CreateAsset'
    /** Grants permission to create Products, Facets, Assets, Collections */
    | 'CreateCatalog'
    /** Grants permission to create Channel */
    | 'CreateChannel'
    /** Grants permission to create Collection */
    | 'CreateCollection'
    /** Grants permission to create Country */
    | 'CreateCountry'
    /** Grants permission to create Customer */
    | 'CreateCustomer'
    /** Grants permission to create CustomerGroup */
    | 'CreateCustomerGroup'
    /** Grants permission to create Facet */
    | 'CreateFacet'
    /** Grants permission to create Order */
    | 'CreateOrder'
    /** Grants permission to create PaymentMethod */
    | 'CreatePaymentMethod'
    /** Grants permission to create Product */
    | 'CreateProduct'
    /** Grants permission to create Promotion */
    | 'CreatePromotion'
    /** Grants permission to create Seller */
    | 'CreateSeller'
    /** Grants permission to create PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    | 'CreateSettings'
    /** Grants permission to create ShippingMethod */
    | 'CreateShippingMethod'
    /** Grants permission to create StockLocation */
    | 'CreateStockLocation'
    /** Grants permission to create System */
    | 'CreateSystem'
    /** Grants permission to create Tag */
    | 'CreateTag'
    /** Grants permission to create TaxCategory */
    | 'CreateTaxCategory'
    /** Grants permission to create TaxRate */
    | 'CreateTaxRate'
    /** Grants permission to create Zone */
    | 'CreateZone'
    /** Grants permission to delete Administrator */
    | 'DeleteAdministrator'
    /** Grants permission to delete ApiKey */
    | 'DeleteApiKey'
    /** Grants permission to delete Asset */
    | 'DeleteAsset'
    /** Grants permission to delete Products, Facets, Assets, Collections */
    | 'DeleteCatalog'
    /** Grants permission to delete Channel */
    | 'DeleteChannel'
    /** Grants permission to delete Collection */
    | 'DeleteCollection'
    /** Grants permission to delete Country */
    | 'DeleteCountry'
    /** Grants permission to delete Customer */
    | 'DeleteCustomer'
    /** Grants permission to delete CustomerGroup */
    | 'DeleteCustomerGroup'
    /** Grants permission to delete Facet */
    | 'DeleteFacet'
    /** Grants permission to delete Order */
    | 'DeleteOrder'
    /** Grants permission to delete PaymentMethod */
    | 'DeletePaymentMethod'
    /** Grants permission to delete Product */
    | 'DeleteProduct'
    /** Grants permission to delete Promotion */
    | 'DeletePromotion'
    /** Grants permission to delete Seller */
    | 'DeleteSeller'
    /** Grants permission to delete PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    | 'DeleteSettings'
    /** Grants permission to delete ShippingMethod */
    | 'DeleteShippingMethod'
    /** Grants permission to delete StockLocation */
    | 'DeleteStockLocation'
    /** Grants permission to delete System */
    | 'DeleteSystem'
    /** Grants permission to delete Tag */
    | 'DeleteTag'
    /** Grants permission to delete TaxCategory */
    | 'DeleteTaxCategory'
    /** Grants permission to delete TaxRate */
    | 'DeleteTaxRate'
    /** Grants permission to delete Zone */
    | 'DeleteZone'
    /** Create and edit partners and link or unlink their counterparties inside the caller scope (#470) */
    | 'EditPartners'
    /** Change a draft sales plan inside the caller scope: targets for department heads and above, own proposals for a manager */
    | 'EditSalesPlans'
    /** Create territories, add and close their members and set the assignee inside the caller scope; a manager only reads (#433) */
    | 'EditTerritories'
    /** Manage role scope configuration (departmentId/branchId, max scope per resource) */
    | 'ManageAccessControl'
    /** Decide who has an Administrator login at all — review ErpUser candidates, create an Administrator anchored on erpId, and manually activate/deactivate one (issue #119); distinct from ManageAccessControl, which is RBAC role/scope configuration once a login already exists */
    | 'ManageAdministratorLifecycle'
    /** Read and change the consequence policy of each check (docs/checks-and-policies.md) */
    | 'ManageCheckPolicies'
    /** Upload, replace and delete the scan files of a visible counterparty's contracts (#405); reading them needs ReadCounterparty */
    | 'ManageContractFiles'
    /** Create and edit a counterparty's contracts in mivend (portal-owned fields only, never credit terms); scope as for the counterparty (#469) */
    | 'ManageContracts'
    /** Activate/deactivate a Counterparty's storefront portal login (Customer created from its phone/officialEmail) and view/deactivate its already-created portal sub-users (issue #120) — scoped via AccessScopeService.resolveCounterpartyScope, same own/department/all model as ReassignCounterpartyManager */
    | 'ManageCounterpartyPortalAccess'
    /** Add/remove CounterpartyTeamMember rows (backup/observer) for a counterparty — same department/all scoping as ReassignCounterpartyManager, but for the additional team beyond the Owner */
    | 'ManageCounterpartyTeam'
    /** Read reconciliation discrepancies against Integration Service and manually trigger a re-check (issue #84) */
    | 'ManageErpIntegration'
    /** Move counterparties between partners, split and merge partners and resolve partner reviews, each with a reason and an audit entry (#474) */
    | 'ManagePartnerStructure'
    /** Maintain the directory of sales channels in system settings: create, rename, activate and deactivate (#433) */
    | 'ManageSalesChannels'
    /** Define the sales plan KPIs and the slice sets (focus brands, product groups, customer groups) with their dated members; managers only read the KPI names (#432) */
    | 'ManageSalesPlanKpis'
    /** Create, edit, delete team-wide table views and assign the team default view of a list */
    | 'ManageSharedTableViews'
    /** Grant/revoke visibility of other managers' clients and read the unsorted list (issue #123); a holder without ManageAccessControl can grant only managers they see themselves */
    | 'ManageVisibilityGrants'
    /** Owner means the user owns this entity, e.g. a Customer's own Order */
    | 'Owner'
    /** Public means any unauthenticated user may perform the operation */
    | 'Public'
    /** Grants permission to read Administrator */
    | 'ReadAdministrator'
    /** Read customer price types of every branch, beyond the branch allow-list */
    | 'ReadAllCustomerPriceTypes'
    /** Open the Analytics section and its report catalog; rows of a report stay inside the viewer scope (#363) */
    | 'ReadAnalytics'
    /** Grants permission to read ApiKey */
    | 'ReadApiKey'
    /** Grants permission to read Asset */
    | 'ReadAsset'
    /** Grants permission to read Products, Facets, Assets, Collections */
    | 'ReadCatalog'
    /** Read the change journal (who changed which entity, when, before/after values); entity scope still applies */
    | 'ReadChangeJournal'
    /** Grants permission to read Channel */
    | 'ReadChannel'
    /** Read stored check results and the registered check definitions */
    | 'ReadCheckResults'
    /** Grants permission to read Collection */
    | 'ReadCollection'
    /** Read confidential price types (purchase price, floor price) and values derived from them (layer 4) */
    | 'ReadConfidentialPriceTypes'
    /** Read counterparty records (scope resolved separately by AccessScopeService) */
    | 'ReadCounterparty'
    /** Read a counterparty's creditLimit/creditBalance (financial data, layer 4 redaction) */
    | 'ReadCounterpartyCredit'
    /** Grants permission to read Country */
    | 'ReadCountry'
    /** Grants permission to read Customer */
    | 'ReadCustomer'
    /** Grants permission to read CustomerGroup */
    | 'ReadCustomerGroup'
    /** Grants permission to read DashboardGlobalViews */
    | 'ReadDashboardGlobalViews'
    /** See powers of attorney whose contract the ERP deleted (marked as such); without it those rows are hidden from the list (#333) */
    | 'ReadDeletedContractPowerOfAttorney'
    /** Read the generic entity-version audit trail (who changed what, when) — leadership roles only, distinct from the operational edit permissions on the versioned entities themselves */
    | 'ReadEntityHistory'
    /** Open the read-only exchange health views (data drift, ERP reconciliation, inbox issues, integration health, outbound problems); no replay, dismiss, requeue or rebuild (#409) */
    | 'ReadExchangeHealth'
    /** Grants permission to read Facet */
    | 'ReadFacet'
    /** Open a manager's analytics card (sales, receivables, lost customers, dynamics); whose card is decided by the team visibility and counterparty scopes (#362) */
    | 'ReadManagerCard'
    /** Grants permission to read Order */
    | 'ReadOrder'
    /** Open the partners (commercial relationships grouping counterparties) owned by the caller or the reporting subtree, or all (resource partner) (#470) */
    | 'ReadPartners'
    /** Read payment records for the manager portal — a resource derived from ProformaInvoice, scoped the same way (AccessScopeService.resolveProformaInvoiceScope) */
    | 'ReadPayment'
    /** Grants permission to read PaymentMethod */
    | 'ReadPaymentMethod'
    /** Grants permission to read Product */
    | 'ReadProduct'
    /** Read proforma invoice records for the manager portal (scope resolved separately by AccessScopeService.resolveProformaInvoiceScope) */
    | 'ReadProformaInvoice'
    /** Grants permission to read Promotion */
    | 'ReadPromotion'
    /** Open the sales plans inside the caller scope (own lines, the reporting team or all, resource salesPlan); plan against fact needs ReadAnalytics too */
    | 'ReadSalesPlans'
    /** Grants permission to read Seller */
    | 'ReadSeller'
    /** Grants permission to read PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    | 'ReadSettings'
    /** Read the ERP settlement documents (sales invoices, payments, returns) of the counterparties the caller may see; no credit limits or balances */
    | 'ReadSettlementDocument'
    /** Grants permission to read ShippingMethod */
    | 'ReadShippingMethod'
    /** Grants permission to read StockLocation */
    | 'ReadStockLocation'
    /** Grants permission to read System */
    | 'ReadSystem'
    /** Grants permission to read Tag */
    | 'ReadTag'
    /** Grants permission to read TaxCategory */
    | 'ReadTaxCategory'
    /** Grants permission to read TaxRate */
    | 'ReadTaxRate'
    /** Open the sales territories inside the caller scope (assigned to the caller, the department subtree or all, resource territory) (#433) */
    | 'ReadTerritories'
    /** Grants permission to read Zone */
    | 'ReadZone'
    /** Change a counterparty's assignedManagerId — department-head only within their own department, portal-admin unrestricted (see manager-portal-concept.md §3.3) */
    | 'ReassignCounterpartyManager'
    /** Requeue failed and rebuild skipped outbound integration events (issue #200); a write action, separate from the read-only ManageErpIntegration health views */
    | 'RecoverIntegrationEvents'
    /** Leave counterparties without a primary manager (the client then follows the ERP's manager again) — general director by default, one operation with its own confirmation (#366) */
    | 'RemoveCounterpartyManager'
    /** Create a credit-term approval request (layer 5) */
    | 'RequestCreditTermApproval'
    /** Create/renew a standing discount grant approval request (layer 5) */
    | 'RequestDiscountGrantApproval'
    /** Create a one-off price adjustment approval request (layer 5) */
    | 'RequestPriceAdjustmentApproval'
    /** Send a draft sales plan to the external approvals service; the decision itself belongs to that service, not to a mivend right */
    | 'SubmitSalesPlans'
    /** SuperAdmin has unrestricted access to all operations */
    | 'SuperAdmin'
    /** Grants permission to update Administrator */
    | 'UpdateAdministrator'
    /** Grants permission to update ApiKey */
    | 'UpdateApiKey'
    /** Grants permission to update Asset */
    | 'UpdateAsset'
    /** Grants permission to update Products, Facets, Assets, Collections */
    | 'UpdateCatalog'
    /** Grants permission to update Channel */
    | 'UpdateChannel'
    /** Grants permission to update Collection */
    | 'UpdateCollection'
    /** Grants permission to update Country */
    | 'UpdateCountry'
    /** Grants permission to update Customer */
    | 'UpdateCustomer'
    /** Grants permission to update CustomerGroup */
    | 'UpdateCustomerGroup'
    /** Grants permission to update Facet */
    | 'UpdateFacet'
    /** Grants permission to update GlobalSettings */
    | 'UpdateGlobalSettings'
    /** Grants permission to update Order */
    | 'UpdateOrder'
    /** Grants permission to update PaymentMethod */
    | 'UpdatePaymentMethod'
    /** Grants permission to update Product */
    | 'UpdateProduct'
    /** Grants permission to update Promotion */
    | 'UpdatePromotion'
    /** Grants permission to update Seller */
    | 'UpdateSeller'
    /** Grants permission to update PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    | 'UpdateSettings'
    /** Grants permission to update ShippingMethod */
    | 'UpdateShippingMethod'
    /** Grants permission to update StockLocation */
    | 'UpdateStockLocation'
    /** Grants permission to update System */
    | 'UpdateSystem'
    /** Grants permission to update Tag */
    | 'UpdateTag'
    /** Grants permission to update TaxCategory */
    | 'UpdateTaxCategory'
    /** Grants permission to update TaxRate */
    | 'UpdateTaxRate'
    /** Grants permission to update Zone */
    | 'UpdateZone'
    /** Grants permission to write DashboardGlobalViews */
    | 'WriteDashboardGlobalViews';

export type PermissionDefinition = {
    assignable: Scalars['Boolean']['output'];
    description: Scalars['String']['output'];
    name: Scalars['String']['output'];
};

export type PortalUserStatus = 'active' | 'inactive';

export type PositionRoleConflict = {
    holderCount: Scalars['Int']['output'];
    name: Scalars['String']['output'];
    positionErpId: Scalars['String']['output'];
    votes: Array<PositionRoleVote>;
};

export type PositionRoleExactProposal = {
    agreeCount: Scalars['Int']['output'];
    currentRoleCode: Maybe<Scalars['String']['output']>;
    holderCount: Scalars['Int']['output'];
    name: Scalars['String']['output'];
    positionErpId: Scalars['String']['output'];
    roleCode: Scalars['String']['output'];
};

export type PositionRoleKeywordProposal = {
    agreeCount: Scalars['Int']['output'];
    ambiguousCount: Scalars['Int']['output'];
    holderCount: Scalars['Int']['output'];
    keyword: Scalars['String']['output'];
    matchCount: Scalars['Int']['output'];
    priority: Scalars['Int']['output'];
    roleCode: Scalars['String']['output'];
};

export type PositionRoleProposal = {
    conflicts: Array<PositionRoleConflict>;
    keywords: Array<PositionRoleKeywordProposal>;
    positions: Array<PositionRoleExactProposal>;
};

export type PositionRoleRule = {
    holderCount: Scalars['Int']['output'];
    id: Scalars['ID']['output'];
    keyword: Maybe<Scalars['String']['output']>;
    kind: Scalars['String']['output'];
    matchCount: Scalars['Int']['output'];
    positionErpId: Maybe<Scalars['String']['output']>;
    positionName: Maybe<Scalars['String']['output']>;
    priority: Scalars['Int']['output'];
    roleCode: Scalars['String']['output'];
};

export type PositionRoleRuleInput = {
    id?: InputMaybe<Scalars['ID']['input']>;
    keyword?: InputMaybe<Scalars['String']['input']>;
    kind: Scalars['String']['input'];
    positionErpId?: InputMaybe<Scalars['String']['input']>;
    priority?: InputMaybe<Scalars['Int']['input']>;
    roleCode: Scalars['String']['input'];
};

export type PositionRoleRuleRef = {
    id: Scalars['ID']['output'];
    keyword: Maybe<Scalars['String']['output']>;
    kind: Scalars['String']['output'];
    positionErpId: Maybe<Scalars['String']['output']>;
    priority: Scalars['Int']['output'];
    roleCode: Scalars['String']['output'];
};

/** status is suggested, ambiguous (several rules of equal priority disagree) or none. */
export type PositionRoleSuggestion = {
    positionName: Maybe<Scalars['String']['output']>;
    roleCode: Maybe<Scalars['String']['output']>;
    rules: Array<PositionRoleRuleRef>;
    status: Scalars['String']['output'];
};

export type PositionRoleVote = {
    count: Scalars['Int']['output'];
    roleCode: Scalars['String']['output'];
};

export type PowerOfAttorneyFilter = {
    _and?: InputMaybe<Array<PowerOfAttorneyFilter>>;
    contract?: InputMaybe<StringOperators>;
    contractDeleted?: InputMaybe<BooleanOperators>;
    contractId?: InputMaybe<IdOperators>;
    counterpartyId?: InputMaybe<IdOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    hasScan?: InputMaybe<BooleanOperators>;
    holder?: InputMaybe<StringOperators>;
    number?: InputMaybe<StringOperators>;
    status?: InputMaybe<StringOperators>;
    validFrom?: InputMaybe<DateOperators>;
    validUntil?: InputMaybe<DateOperators>;
};

/** Paging, search, filter and sort of the powers of attorney; field names are a fixed whitelist. */
export type PowerOfAttorneyListInput = {
    filter?: InputMaybe<PowerOfAttorneyFilter>;
    /** Substring match against the number, the holder and the counterparty name and INN. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<PowerOfAttorneySort>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

/** One power of attorney row from the ERP contract; the scan is only indicated, the file is not delivered. */
export type PowerOfAttorneyListItem = {
    /** True when the ERP deleted the contract; such rows are returned only to holders of ReadDeletedContractPowerOfAttorney. */
    contractDeleted: Scalars['Boolean']['output'];
    contractId: Maybe<Scalars['ID']['output']>;
    contractName: Maybe<Scalars['String']['output']>;
    counterpartyId: Maybe<Scalars['ID']['output']>;
    counterpartyName: Maybe<Scalars['String']['output']>;
    hasScan: Scalars['Boolean']['output'];
    holderName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    scanId: Maybe<Scalars['String']['output']>;
    /** active or expired, computed from the validity end date. */
    status: Scalars['String']['output'];
    validFrom: Maybe<Scalars['DateTime']['output']>;
    validUntil: Maybe<Scalars['DateTime']['output']>;
};

export type PowerOfAttorneyPage = {
    items: Array<PowerOfAttorneyListItem>;
    totalItems: Scalars['Int']['output'];
};

export type PowerOfAttorneySort = {
    customer?: InputMaybe<SortOrder>;
    holder?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    validFrom?: InputMaybe<SortOrder>;
    validUntil?: InputMaybe<SortOrder>;
};

export type PreviewCollectionVariantsInput = {
    filters: Array<ConfigurableOperationInput>;
    inheritFilters: Scalars['Boolean']['input'];
    parentId?: InputMaybe<Scalars['ID']['input']>;
};

export type PriceAdjustmentResult = {
    decision: Scalars['String']['output'];
};

export type PriceEntry = {
    id: Scalars['ID']['output'];
    price: Scalars['Int']['output'];
    priceTypeCode: Scalars['String']['output'];
    variantId: Scalars['ID']['output'];
};

export type PriceEntryInput = {
    price: Scalars['Int']['input'];
    priceTypeCode: Scalars['String']['input'];
    variantId: Scalars['ID']['input'];
};

/** The price range where the result has more than one price */
export type PriceRange = {
    max: Scalars['Money']['output'];
    min: Scalars['Money']['output'];
};

export type PriceRangeBucket = {
    count: Scalars['Int']['output'];
    to: Scalars['Int']['output'];
};

export type PriceRangeInput = {
    max: Scalars['Int']['input'];
    min: Scalars['Int']['input'];
};

export type PriceType = {
    code: Scalars['String']['output'];
    /** The ERP id contracts and prices refer to */
    externalId: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    visibility: Scalars['String']['output'];
};

export type PriceTypeGapCounterparty = {
    id: Scalars['ID']['output'];
    inn: Maybe<Scalars['String']['output']>;
    legalName: Scalars['String']['output'];
    mainContractId: Maybe<Scalars['String']['output']>;
    /** no-main-contract | contract-not-found | contract-inactive | price-type-not-synced (the price type is missing, inactive or not set on an active contract) */
    reason: Scalars['String']['output'];
    shortName: Scalars['String']['output'];
};

export type PriceTypeGapPage = {
    items: Array<PriceTypeGapCounterparty>;
    totalItems: Scalars['Int']['output'];
};

export type Product = Node & {
    assets: Array<Asset>;
    channels: Array<Channel>;
    collections: Array<Collection>;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<ProductCustomFields>;
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    facetValues: Array<FacetValue>;
    featuredAsset: Maybe<Asset>;
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    optionGroups: Array<ProductOptionGroup>;
    slug: Scalars['String']['output'];
    translations: Array<ProductTranslation>;
    updatedAt: Scalars['DateTime']['output'];
    /** Returns a paginated, sortable, filterable list of ProductVariants */
    variantList: ProductVariantList;
    /** Returns all ProductVariants */
    variants: Array<ProductVariant>;
};

export type ProductVariantListArgs = {
    options?: InputMaybe<ProductVariantListOptions>;
};

export type ProductControlPreview = {
    /** Counted up to the limit plus one. */
    effectiveProducts: Scalars['Int']['output'];
    overProductsLimit: Scalars['Boolean']['output'];
    productsLimit: Scalars['Int']['output'];
    /** Pairs of the visible controlled customers with a product no product territory serves today; null over the limit. */
    uncoveredPairs: Maybe<Scalars['Float']['output']>;
};

/** The last automatic rebuild of a channel's controlled range (status: ok, over_limit or failed). */
export type ProductControlRefreshState = {
    /** When the rebuild last changed the range; null if it never did. */
    changedAt: Maybe<Scalars['DateTime']['output']>;
    /** Products changed by that rebuild. */
    changedProducts: Scalars['Int']['output'];
    channelId: Scalars['ID']['output'];
    channelName: Scalars['String']['output'];
    checkedAt: Scalars['DateTime']['output'];
    status: Scalars['String']['output'];
};

export type ProductControlRule = {
    channelId: Scalars['ID']['output'];
    exclude: Scalars['Boolean']['output'];
    filter: TerritoryProductRuleFilter;
    id: Scalars['ID']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Scalars['String']['output'];
    validTo: Maybe<Scalars['String']['output']>;
};

/** Numbers of the controlled product ranges over the caller's visible customers. */
export type ProductControlSummary = {
    controlledCustomers: Scalars['Float']['output'];
    controlledProducts: Scalars['Float']['output'];
    customersWithUncovered: Scalars['Float']['output'];
    uncoveredPairs: Scalars['Float']['output'];
};

export type ProductCrossReference = {
    id: Scalars['ID']['output'];
    oemBrand: Scalars['String']['output'];
    oemCode: Scalars['String']['output'];
    productId: Scalars['ID']['output'];
};

export type ProductCustomFields = {
    erpCreatedAt: Maybe<Scalars['DateTime']['output']>;
    erpSourceFields: Maybe<Scalars['String']['output']>;
    erpStorageUnitId: Maybe<Scalars['String']['output']>;
    externalId: Maybe<Scalars['String']['output']>;
    fullName: Maybe<Scalars['String']['output']>;
    manufacturer: Maybe<Manufacturer>;
    manufacturerPartNumber: Maybe<Scalars['String']['output']>;
    onSale: Maybe<Scalars['Boolean']['output']>;
};

export type ProductFilterParameter = {
    _and?: InputMaybe<Array<ProductFilterParameter>>;
    _or?: InputMaybe<Array<ProductFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    erpCreatedAt?: InputMaybe<DateOperators>;
    erpSourceFields?: InputMaybe<StringOperators>;
    erpStorageUnitId?: InputMaybe<StringOperators>;
    externalId?: InputMaybe<StringOperators>;
    facetValueId?: InputMaybe<IdOperators>;
    fullName?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    manufacturerPartNumber?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    onSale?: InputMaybe<BooleanOperators>;
    optionGroupId?: InputMaybe<IdOperators>;
    sku?: InputMaybe<StringOperators>;
    slug?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ProductList = PaginatedList & {
    items: Array<Product>;
    totalItems: Scalars['Int']['output'];
};

export type ProductListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ProductFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ProductSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProductOption = Node & {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    group: ProductOptionGroup;
    groupId: Scalars['ID']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    translations: Array<ProductOptionTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductOptionFilterParameter = {
    _and?: InputMaybe<Array<ProductOptionFilterParameter>>;
    _or?: InputMaybe<Array<ProductOptionFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    groupId?: InputMaybe<IdOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ProductOptionGroup = Node & {
    channels: Array<Channel>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    options: Array<ProductOption>;
    /** The number of products that use this option group */
    productCount: Scalars['Int']['output'];
    translations: Array<ProductOptionGroupTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductOptionGroupFilterParameter = {
    _and?: InputMaybe<Array<ProductOptionGroupFilterParameter>>;
    _or?: InputMaybe<Array<ProductOptionGroupFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    /** The number of products that use this option group */
    productCount?: InputMaybe<NumberOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ProductOptionGroupInUseError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    optionGroupCode: Scalars['String']['output'];
    productCount: Scalars['Int']['output'];
    variantCount: Scalars['Int']['output'];
};

export type ProductOptionGroupList = PaginatedList & {
    items: Array<ProductOptionGroup>;
    totalItems: Scalars['Int']['output'];
};

export type ProductOptionGroupListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ProductOptionGroupFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ProductOptionGroupSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProductOptionGroupSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    /** The number of products that use this option group */
    productCount?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ProductOptionGroupTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductOptionGroupTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type ProductOptionInUseError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    optionGroupCode: Scalars['String']['output'];
    productVariantCount: Scalars['Int']['output'];
};

export type ProductOptionList = PaginatedList & {
    items: Array<ProductOption>;
    totalItems: Scalars['Int']['output'];
};

export type ProductOptionListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ProductOptionFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ProductOptionSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProductOptionSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    groupId?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ProductOptionTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductOptionTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

/** A product photo that is not downloaded yet (pending) or gave up (failed) — issue #181. */
export type ProductPhoto = Node & {
    externalId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    lastError: Maybe<Scalars['String']['output']>;
    lastReplayAt: Maybe<Scalars['DateTime']['output']>;
    position: Scalars['Int']['output'];
    productExternalId: Scalars['String']['output'];
    replayAttempts: Scalars['Int']['output'];
    status: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductPhotoFilterParameter = {
    _and?: InputMaybe<Array<ProductPhotoFilterParameter>>;
    _or?: InputMaybe<Array<ProductPhotoFilterParameter>>;
    externalId?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    lastError?: InputMaybe<StringOperators>;
    lastReplayAt?: InputMaybe<DateOperators>;
    position?: InputMaybe<NumberOperators>;
    productExternalId?: InputMaybe<StringOperators>;
    replayAttempts?: InputMaybe<NumberOperators>;
    status?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ProductPhotoList = PaginatedList & {
    items: Array<ProductPhoto>;
    totalItems: Scalars['Int']['output'];
};

export type ProductPhotoListOptions = {
    filter?: InputMaybe<ProductPhotoFilterParameter>;
    filterOperator?: InputMaybe<LogicalOperator>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<ProductPhotoSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProductPhotoSortParameter = {
    externalId?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastError?: InputMaybe<SortOrder>;
    lastReplayAt?: InputMaybe<SortOrder>;
    position?: InputMaybe<SortOrder>;
    productExternalId?: InputMaybe<SortOrder>;
    replayAttempts?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ProductSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    erpCreatedAt?: InputMaybe<SortOrder>;
    erpSourceFields?: InputMaybe<SortOrder>;
    erpStorageUnitId?: InputMaybe<SortOrder>;
    externalId?: InputMaybe<SortOrder>;
    fullName?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    manufacturer?: InputMaybe<SortOrder>;
    manufacturerPartNumber?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    onSale?: InputMaybe<SortOrder>;
    slug?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ProductTaxCodeFlag = {
    detail: Scalars['String']['output'];
    detectedAt: Scalars['DateTime']['output'];
    externalProductId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    rawVatCode: Scalars['String']['output'];
    reason: Scalars['String']['output'];
};

export type ProductTaxCodeFlagList = {
    items: Array<ProductTaxCodeFlag>;
    totalItems: Scalars['Int']['output'];
};

export type ProductTaxCodeFlagListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProductTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    slug: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
    slug?: InputMaybe<Scalars['String']['input']>;
};

export type ProductUncoveredCustomer = {
    channelId: Scalars['ID']['output'];
    channelName: Scalars['String']['output'];
    counterpartyId: Scalars['ID']['output'];
    counterpartyName: Scalars['String']['output'];
    uncoveredProducts: Scalars['Int']['output'];
};

export type ProductUncoveredCustomerList = {
    items: Array<ProductUncoveredCustomer>;
    totalItems: Scalars['Int']['output'];
};

export type ProductUncoveredFilterParameter = {
    _and?: InputMaybe<Array<ProductUncoveredFilterParameter>>;
    _or?: InputMaybe<Array<ProductUncoveredFilterParameter>>;
    channelId?: InputMaybe<StringOperators>;
    channelName?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    uncovered?: InputMaybe<NumberOperators>;
};

export type ProductUncoveredListOptions = {
    filter?: InputMaybe<ProductUncoveredFilterParameter>;
    /** Part of the customer name, at least 3 characters. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<ProductUncoveredSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProductUncoveredSortParameter = {
    name?: InputMaybe<SortOrder>;
    uncovered?: InputMaybe<SortOrder>;
};

export type ProductVariant = Node & {
    assets: Array<Asset>;
    channels: Array<Channel>;
    createdAt: Scalars['DateTime']['output'];
    currencyCode: CurrencyCode;
    customFields: Maybe<ProductVariantCustomFields>;
    enabled: Scalars['Boolean']['output'];
    facetValues: Array<FacetValue>;
    featuredAsset: Maybe<Asset>;
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    options: Array<ProductOption>;
    outOfStockThreshold: Scalars['Int']['output'];
    price: Scalars['Money']['output'];
    priceWithTax: Scalars['Money']['output'];
    prices: Array<ProductVariantPrice>;
    product: Product;
    productId: Scalars['ID']['output'];
    sku: Scalars['String']['output'];
    /** @deprecated use stockLevels */
    stockAllocated: Scalars['Int']['output'];
    stockLevel: Scalars['String']['output'];
    stockLevels: Array<StockLevel>;
    stockMovements: StockMovementList;
    /** @deprecated use stockLevels */
    stockOnHand: Scalars['Int']['output'];
    taxCategory: TaxCategory;
    taxRateApplied: TaxRate;
    trackInventory: GlobalFlag;
    translations: Array<ProductVariantTranslation>;
    updatedAt: Scalars['DateTime']['output'];
    useGlobalOutOfStockThreshold: Scalars['Boolean']['output'];
};

export type ProductVariantStockMovementsArgs = {
    options?: InputMaybe<StockMovementListOptions>;
};

export type ProductVariantCustomFields = {
    defaultSalesUnitId: Maybe<Scalars['String']['output']>;
    multiplicity: Maybe<Scalars['Int']['output']>;
    organizationId: Maybe<Scalars['Int']['output']>;
    organizationPriority: Maybe<Scalars['Int']['output']>;
    organizationSourceEntityId: Maybe<Scalars['String']['output']>;
    unitName: Maybe<Scalars['String']['output']>;
    unitRatioToBase: Maybe<Scalars['Float']['output']>;
    unitVolumeM3: Maybe<Scalars['Float']['output']>;
    unitWeightKg: Maybe<Scalars['Float']['output']>;
    weight: Maybe<Scalars['Float']['output']>;
    weightUnitId: Maybe<Scalars['String']['output']>;
};

export type ProductVariantFilterParameter = {
    _and?: InputMaybe<Array<ProductVariantFilterParameter>>;
    _or?: InputMaybe<Array<ProductVariantFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    currencyCode?: InputMaybe<StringOperators>;
    defaultSalesUnitId?: InputMaybe<StringOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    facetValueId?: InputMaybe<IdOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    multiplicity?: InputMaybe<NumberOperators>;
    name?: InputMaybe<StringOperators>;
    organizationId?: InputMaybe<NumberOperators>;
    organizationPriority?: InputMaybe<NumberOperators>;
    organizationSourceEntityId?: InputMaybe<StringOperators>;
    outOfStockThreshold?: InputMaybe<NumberOperators>;
    price?: InputMaybe<NumberOperators>;
    priceWithTax?: InputMaybe<NumberOperators>;
    productId?: InputMaybe<IdOperators>;
    sku?: InputMaybe<StringOperators>;
    stockAllocated?: InputMaybe<NumberOperators>;
    stockLevel?: InputMaybe<StringOperators>;
    stockOnHand?: InputMaybe<NumberOperators>;
    trackInventory?: InputMaybe<StringOperators>;
    unitName?: InputMaybe<StringOperators>;
    unitRatioToBase?: InputMaybe<NumberOperators>;
    unitVolumeM3?: InputMaybe<NumberOperators>;
    unitWeightKg?: InputMaybe<NumberOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    useGlobalOutOfStockThreshold?: InputMaybe<BooleanOperators>;
    weight?: InputMaybe<NumberOperators>;
    weightUnitId?: InputMaybe<StringOperators>;
};

export type ProductVariantList = PaginatedList & {
    items: Array<ProductVariant>;
    totalItems: Scalars['Int']['output'];
};

export type ProductVariantListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ProductVariantFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ProductVariantSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProductVariantPrice = {
    currencyCode: CurrencyCode;
    customFields: Maybe<Scalars['JSON']['output']>;
    price: Scalars['Money']['output'];
};

export type ProductVariantSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    defaultSalesUnitId?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    multiplicity?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    organizationId?: InputMaybe<SortOrder>;
    organizationPriority?: InputMaybe<SortOrder>;
    organizationSourceEntityId?: InputMaybe<SortOrder>;
    outOfStockThreshold?: InputMaybe<SortOrder>;
    price?: InputMaybe<SortOrder>;
    priceWithTax?: InputMaybe<SortOrder>;
    productId?: InputMaybe<SortOrder>;
    sku?: InputMaybe<SortOrder>;
    stockAllocated?: InputMaybe<SortOrder>;
    stockLevel?: InputMaybe<SortOrder>;
    stockOnHand?: InputMaybe<SortOrder>;
    unitName?: InputMaybe<SortOrder>;
    unitRatioToBase?: InputMaybe<SortOrder>;
    unitVolumeM3?: InputMaybe<SortOrder>;
    unitWeightKg?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    weight?: InputMaybe<SortOrder>;
    weightUnitId?: InputMaybe<SortOrder>;
};

export type ProductVariantTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductVariantTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type ProformaInvoice = {
    amount: Scalars['Int']['output'];
    branchId: Maybe<Scalars['ID']['output']>;
    /** Set only on contract payment kinds. */
    contractName: Maybe<Scalars['String']['output']>;
    counterpartyId: Scalars['ID']['output'];
    /** Filled only by visibleProformaInvoices; null elsewhere. */
    counterpartyShortName: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    currencyCode: Scalars['String']['output'];
    /** User-facing status: current | superseded | cancelled. Never 'paid': payment is shown at order level. */
    displayStatus: Scalars['String']['output'];
    /** The printable document of this snapshot; null until the document row exists. */
    document: Maybe<Document>;
    /** Pay-by date of this version: issue date plus the branch's payment term. */
    dueDate: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    /** When this version was issued; each version has its own date. */
    issuedAt: Scalars['DateTime']['output'];
    /** order-placed | order-changed | by-shipment | debt-repayment | advance */
    kind: Scalars['String']['output'];
    /** Snapshot lines, resolved via ProformaInvoiceFieldResolver.lines. */
    lines: Array<ProformaInvoiceLine>;
    /** Human-facing business number — generated at creation, distinct from the order's own code — see ProformaInvoice.number's own doc comment (proforma-invoice.entity.ts). */
    number: Scalars['String']['output'];
    /** The proforma's order; null for contract payment kinds. */
    order: Maybe<ProformaInvoiceOrder>;
    /** Current order content minus this paid snapshot; null unless the order changed after payment. */
    orderChangedDifference: Maybe<Scalars['Int']['output']>;
    /** Null for contract payment kinds (debt-repayment, advance). */
    orderId: Maybe<Scalars['ID']['output']>;
    organizationId: Scalars['ID']['output'];
    /** Payment attempts applied to this version, newest first; scoped like the proforma invoice itself. */
    payments: Array<PaymentAttempt>;
    /** ERP sales invoice (realization) number; set only on a by-shipment version. */
    salesInvoiceNumber: Maybe<Scalars['String']['output']>;
    seller: Maybe<ProformaInvoiceSeller>;
    status: Scalars['String']['output'];
    supersededBy: Maybe<ProformaInvoiceVersionRef>;
    supersedes: Maybe<ProformaInvoiceVersionRef>;
    version: Scalars['Int']['output'];
    /** All versions of this document (same order and organization), newest first; the version itself when it has no order. */
    versions: Array<ProformaInvoice>;
};

/** Filtered on the server inside the caller's visible set; field names are a fixed whitelist. */
export type ProformaInvoiceFilterParameter = {
    _and?: InputMaybe<Array<ProformaInvoiceFilterParameter>>;
    _or?: InputMaybe<Array<ProformaInvoiceFilterParameter>>;
    amount?: InputMaybe<NumberOperators>;
    branchId?: InputMaybe<StringOperators>;
    counterpartyId?: InputMaybe<IdOperators>;
    createdAt?: InputMaybe<DateOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    customerInn?: InputMaybe<StringOperators>;
    dueDate?: InputMaybe<DateOperators>;
    number?: InputMaybe<StringOperators>;
    orderCode?: InputMaybe<StringOperators>;
    organization?: InputMaybe<StringOperators>;
    organizationErpId?: InputMaybe<StringOperators>;
    organizationId?: InputMaybe<IdOperators>;
    /** Display status: current | superseded | cancelled. */
    status?: InputMaybe<StringOperators>;
    tradingPointId?: InputMaybe<StringOperators>;
};

/** A line of the immutable snapshot taken when the proforma invoice was issued. */
export type ProformaInvoiceLine = {
    /** Total of the line discounts of the snapshot, positive; linePriceWithTax minus this is the line total. */
    discountAmount: Scalars['Int']['output'];
    linePriceWithTax: Scalars['Int']['output'];
    productVariant: ProformaInvoiceLineProductVariant;
    quantity: Scalars['Int']['output'];
    unitPriceWithTax: Scalars['Int']['output'];
};

export type ProformaInvoiceLineProductVariant = {
    name: Scalars['String']['output'];
    sku: Scalars['String']['output'];
};

export type ProformaInvoiceList = {
    items: Array<ProformaInvoice>;
    totalItems: Scalars['Int']['output'];
};

export type ProformaInvoiceListOptions = {
    filter?: InputMaybe<ProformaInvoiceFilterParameter>;
    /** Substring match against the proforma invoice's number, the customer name and INN. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<ProformaInvoiceSortParameter>;
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

/** Mirrors shop.schema.ts's ProformaInvoiceOrder — a lightweight ref, not the full core Order type. */
export type ProformaInvoiceOrder = {
    code: Scalars['String']['output'];
    id: Scalars['ID']['output'];
};

/** Seller requisites of the organization that issued a proforma invoice. */
export type ProformaInvoiceSeller = {
    bankAccount: Maybe<Scalars['String']['output']>;
    bankBik: Maybe<Scalars['String']['output']>;
    bankName: Maybe<Scalars['String']['output']>;
    correspondentAccount: Maybe<Scalars['String']['output']>;
    inn: Maybe<Scalars['String']['output']>;
    kpp: Maybe<Scalars['String']['output']>;
    legalAddress: Maybe<Scalars['String']['output']>;
    legalName: Scalars['String']['output'];
};

export type ProformaInvoiceSortParameter = {
    amount?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    customer?: InputMaybe<SortOrder>;
    dueDate?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
};

/** Another version of the same proforma invoice (a new version is a new document with its own number). */
export type ProformaInvoiceVersionRef = {
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    version: Scalars['Int']['output'];
};

export type Promotion = Node & {
    actions: Array<ConfigurableOperation>;
    conditions: Array<ConfigurableOperation>;
    couponCode: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    endsAt: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    perCustomerUsageLimit: Maybe<Scalars['Int']['output']>;
    startsAt: Maybe<Scalars['DateTime']['output']>;
    translations: Array<PromotionTranslation>;
    updatedAt: Scalars['DateTime']['output'];
    usageLimit: Maybe<Scalars['Int']['output']>;
};

export type PromotionFilterParameter = {
    _and?: InputMaybe<Array<PromotionFilterParameter>>;
    _or?: InputMaybe<Array<PromotionFilterParameter>>;
    couponCode?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    endsAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    name?: InputMaybe<StringOperators>;
    perCustomerUsageLimit?: InputMaybe<NumberOperators>;
    startsAt?: InputMaybe<DateOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    usageLimit?: InputMaybe<NumberOperators>;
};

export type PromotionList = PaginatedList & {
    items: Array<Promotion>;
    totalItems: Scalars['Int']['output'];
};

export type PromotionListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<PromotionFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<PromotionSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type PromotionSortParameter = {
    couponCode?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    endsAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    perCustomerUsageLimit?: InputMaybe<SortOrder>;
    startsAt?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    usageLimit?: InputMaybe<SortOrder>;
};

export type PromotionTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type PromotionTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type Province = Node &
    Region & {
        code: Scalars['String']['output'];
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        enabled: Scalars['Boolean']['output'];
        id: Scalars['ID']['output'];
        languageCode: LanguageCode;
        name: Scalars['String']['output'];
        parent: Maybe<Region>;
        parentId: Maybe<Scalars['ID']['output']>;
        translations: Array<RegionTranslation>;
        type: Scalars['String']['output'];
        updatedAt: Scalars['DateTime']['output'];
    };

export type ProvinceFilterParameter = {
    _and?: InputMaybe<Array<ProvinceFilterParameter>>;
    _or?: InputMaybe<Array<ProvinceFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    parentId?: InputMaybe<IdOperators>;
    type?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ProvinceList = PaginatedList & {
    items: Array<Province>;
    totalItems: Scalars['Int']['output'];
};

export type ProvinceListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ProvinceFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ProvinceSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProvinceSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    parentId?: InputMaybe<SortOrder>;
    type?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ProvinceTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

/** Returned if the specified quantity of an OrderLine is greater than the number of items in that line */
export type QuantityTooGreatError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Query = {
    activeAdministrator: Maybe<Administrator>;
    activeChannel: Channel;
    activeDiscountCounts: Array<CounterpartyDiscountCount>;
    administrator: Maybe<Administrator>;
    administratorForPasswordResetToken: Maybe<PasswordResetIdentity>;
    administrators: AdministratorList;
    analyticsFilterCapabilities: AnalyticsFilterCapabilities;
    analyticsReports: Array<AnalyticsReport>;
    apiKey: Maybe<ApiKey>;
    apiKeys: ApiKeyList;
    /** Get a single Asset by id */
    asset: Maybe<Asset>;
    /** Get a list of Assets */
    assets: AssetList;
    assignableAdministratorRoles: Array<Role>;
    availableStock: Scalars['Int']['output'];
    branchList: BranchList;
    branchSettings: Maybe<BranchSettings>;
    branches: Array<Branch>;
    bulkBatch: BulkBatch;
    bulkBatchItems: BulkBatchItemList;
    bulkBatches: BulkBatchList;
    bulkOperationCatalog: Array<BulkOperation>;
    /** Seed-script helper only — lists real captured online-acquiring payments to attach mock refunds/disputes to (backend-plugin-rules skill's Dev seed rules exception, see seed-payment-refunds.mjs). */
    capturedOnlinePayments: Array<PaymentAttempt>;
    changeJournal: ChangeJournalPage;
    changeJournalForEntity: ChangeJournalPage;
    /** Typeahead for the page's user filter: distinct user ids by prefix, counterparty scope 'all' only. */
    changeJournalUserSuggestions: Array<Scalars['String']['output']>;
    channel: Maybe<Channel>;
    channels: ChannelList;
    /** Characteristic keys usable as filters: kind, product count, number range and sample text values (issue #453). */
    characteristicFilterKeys: Array<CharacteristicFilterKey>;
    checkDefinitions: Array<CheckDefinition>;
    checkPolicies: Array<CheckPolicy>;
    checkResults: Array<CheckResult>;
    /** Get a Collection either by id or slug. If neither id nor slug is specified, an error will result. */
    collection: Maybe<Collection>;
    collectionFilters: Array<ConfigurableOperationDefinition>;
    collections: CollectionList;
    /** Typeahead for the report filters: distinct source, type or entityType values, language-forgiving prefix. */
    consistencyReportFilterSuggestions: Array<Scalars['String']['output']>;
    /** Collected data-drift reports from external systems, newest detection first (issue #303). */
    consistencyReports: ConsistencyReportList;
    /** Per-source health, last provider summary and local open counts (issue #303); empty when no source is configured. */
    consistencySources: Array<ConsistencySource>;
    contract: Maybe<Contract>;
    /** Append-only amendments of a contract the caller can see, newest first */
    contractAmendments: Array<ContractAmendment>;
    contractCommitments: Array<ContractCommitment>;
    contracts: Array<Contract>;
    /** Live contracts ending within N days (default: the expiring setting) or already ended, of counterparties the caller can see */
    contractsExpiring: ExpiringContractList;
    counterparties: CounterpartyList;
    /** Counterparties whose portal-owned fields differ from the last state the ERP sent (people edited them; issue #368). */
    counterpartiesDifferingFromErp: CounterpartyList;
    /** Counterparties edited here whose latest version the ERP has not echoed back yet (issue #368). */
    counterpartiesNotConfirmedByErp: CounterpartyList;
    /** Counterparties with an owner or team member whose Administrator has no ERP user link; that manager is left out of what is sent to the ERP (issue #368). */
    counterpartiesWithUnlinkedManagers: CounterpartyList;
    /** Active counterparties with no current territory in the channel, inside the department scope of the caller. */
    counterpartiesWithoutTerritory: UnassignedCounterpartyList;
    counterparty: Maybe<Counterparty>;
    counterpartyCommitments: CounterpartyCommitments;
    /** search matches the contract name or ERP id; withoutScan keeps active contracts lacking a scan. */
    counterpartyContracts: CounterpartyContractPage;
    /** Typeahead for the list filter: shortName | inn values among the counterparties the caller may list */
    counterpartyFilterSuggestions: Array<Scalars['String']['output']>;
    counterpartyGroups: Array<CounterpartyGroup>;
    /** The managers (ERP id and name) of the counterparties the caller may list, for the manager filter */
    counterpartyManagerOptions: Array<CounterpartyManagerOption>;
    /** Balance, turnover and open orders of one counterparty; null when it is outside the caller's scope; needs the credit right. */
    counterpartyMetrics: Maybe<CounterpartyMetrics>;
    counterpartyOverdue: Maybe<CounterpartyOverdue>;
    counterpartySummary: CounterpartySummary;
    countries: CountryList;
    country: Maybe<Country>;
    creditLimitExceededCounterpartyIds: Array<Scalars['ID']['output']>;
    /** Payment term extension requests of every counterparty the caller can see; filter builder conditions and a fixed sort whitelist */
    creditTermExtensionRequestList: CreditTermExtensionRequestList;
    /** Payment term extension requests of a counterparty the caller can see, newest first */
    creditTermExtensionRequests: Array<CreditTermExtensionRequest>;
    creditTermLimit: Maybe<CreditTermLimit>;
    /** Share of the credit limit, in percent, from which it counts as nearly used */
    creditWarningPercent: Scalars['Int']['output'];
    customer: Maybe<Customer>;
    customerGroup: Maybe<CustomerGroup>;
    customerGroups: CustomerGroupList;
    /** Real DB-level filtered + paginated order list for one customer, bucketed by real captured-payment status (unpaid/partial/paid) — see AdminOrderPaymentViewResolver. Used by CustomerOrdersTab.vue's Unpaid/Partially paid/Paid view chips. */
    customerOrdersByPaymentView: OrderList;
    /** Needs ReadTerritories and ReadSalesPlans; territory scope and reporting hierarchy. */
    customerPlanTotalLevel: CustomerPlanTotalLevel;
    customerPlanTotals: CustomerPlanTotalList;
    /** At most 200 customers; one with no visible part is left out. */
    customerPlanTotalsFor: Array<CustomerPlanTotal>;
    customers: CustomerList;
    /** Get metrics for the given date range and metric types. */
    dashboardMetricSummary: Array<DashboardMetricSummary>;
    deactivatedAdministrators: AdministratorList;
    departmentBranchOverview: Array<DepartmentBranchNode>;
    departments: Array<Department>;
    discountFacetOptions: Array<DiscountFacetOption>;
    discountGrantsForCounterparty: DiscountGrantForCustomerList;
    discountRegistryPage: DiscountRegistryEntryList;
    discountRules: DiscountRuleList;
    discountSetupCounts: DiscountSetupCounts;
    discountSetups: DiscountSetupList;
    documentTypes: Array<Scalars['String']['output']>;
    documents: DocumentList;
    /** Returns a list of eligible shipping methods for the draft Order */
    eligibleShippingMethodsForDraftOrder: Array<ShippingMethodQuote>;
    /** Returns all configured EntityDuplicators. */
    entityDuplicators: Array<EntityDuplicatorDefinition>;
    entityVersions: Array<EntityVersion>;
    entityVersionsForEntities: EntityVersionList;
    /** Typeahead for the contract and organization filters of the ERP document lists. */
    erpDocumentFilterSuggestions: Array<Scalars['String']['output']>;
    /** Per compared aggregate: comparison state (in-sync, seeding, converging, stalled), the filter both sides count with, counts, gap, explained gap and the last healing outcome (issue #410). */
    erpReconciliationStates: Array<ErpReconciliationKindState>;
    /** ERP exchange health read from the Integration Service on a schedule (issue #386); UNKNOWN with a reason when it cannot be read. */
    exchangeHealth: ExchangeHealthReport;
    /** Top soonest-expiring grants plus the total count, so an alert is not sized by the whole set. */
    expiringDiscountGrants: ExpiringDiscountGrantList;
    /** Approval requests sent versus results received, with the oldest problems (issue #425). */
    externalApprovalHealth: ExternalApprovalHealth;
    /** External approval requests of the orders and sales plans the caller can see (issue #435). */
    externalApprovals: ExternalApprovalList;
    facet: Maybe<Facet>;
    facetValue: Maybe<FacetValue>;
    facetValues: FacetValueList;
    facets: FacetList;
    /** Needs ReadTerritories and ReadAnalytics; customers of the caller's territories and reporting team, figures from the analytics service. */
    fadingCustomers: FadingCustomerList;
    /** Dead-lettered inbound Kafka events, newest first — for the manager-portal dashboard's integration-health panel (issue #76). */
    failedIntegrationInboxEvents: FailedIntegrationInboxEventList;
    floorPrice: Maybe<Scalars['Float']['output']>;
    floorPricesForVariants: Array<FloorPriceEntry>;
    fulfillmentHandlers: Array<ConfigurableOperationDefinition>;
    geoConfig: GeoConfig;
    /** Get value for a specific key (automatically scoped based on field configuration) */
    getSettingsStoreValue: Maybe<Scalars['JSON']['output']>;
    /** Get multiple key-value pairs (each automatically scoped) */
    getSettingsStoreValues: Maybe<Scalars['JSON']['output']>;
    globalSearch: Array<GlobalSearchGroup>;
    globalSettings: GlobalSettings;
    grantedRetroBonuses: GrantedRetroBonusList;
    highUsageCounterparties: Array<Counterparty>;
    /** Typeahead for the inbox stream and the outbox event type filters: registered values, best match first. list is inbox or outbox. */
    integrationEventFilterSuggestions: Array<Scalars['String']['output']>;
    /** Live count of not-yet-fully-processed IntegrationInboxEvent rows per stream (pending/processing/failed) — a different number from Kafka lag: these rows were already consumed and committed, this is Postgres-side processing backlog. */
    integrationInboxBacklog: Array<IntegrationInboxBacklogByStream>;
    /** Failed and no-op inbox rows, newest first, server-side filtered/sorted/paginated (issue #200). */
    integrationInboxIssues: IntegrationInboxIssueList;
    /** Outbound events written to the outbox per event type: not yet published, dead-lettered, oldest pending age, last error. */
    integrationOutboxHealth: Array<IntegrationOutboxHealth>;
    /** Failed and skipped outbox rows, newest first, server-side filtered/sorted/paginated (issue #200). */
    integrationOutboxProblems: IntegrationOutboxProblemList;
    /** One row per stream: union of the event contract, configured topics and inbox rows, with Kafka lag, inbox backlog and drift (issue #195). */
    integrationStreamHealth: IntegrationStreamHealthReport;
    job: Maybe<Job>;
    jobBufferSize: Array<JobBufferSize>;
    jobQueues: Array<JobQueue>;
    jobs: JobList;
    jobsById: Array<Job>;
    /** Per-topic/per-partition Kafka consumer lag for every inbound ERP stream (issue #91), as of the last scheduled poll. */
    kafkaConsumerLag: Array<KafkaTopicLag>;
    /** Latest placed-order date per listed counterparty, visible orders only */
    lastOrderDates: Array<CounterpartyLastOrder>;
    legalNameAbbreviations: LegalNameAbbreviationList;
    /** Needs ReadManagerCard; null when the manager is outside the caller's scope. lostAfterDays is 60, 90 or 180. */
    managerCard: Maybe<ManagerCard>;
    /** Brands a product rule can filter on: by ids (at most 200) or a name search; one page of at most 50. */
    manufacturers: Array<TerritoryBrand>;
    me: Maybe<CurrentUser>;
    mySessions: Array<SessionSummary>;
    mySignInSettings: SignInSettings;
    notificationRetentionRules: NotificationRetentionRuleList;
    notificationTypeSettings: Array<NotificationTypeSetting>;
    /** The calling administrator's own notifications plus visible broadcast notifications, newest first, server-paginated (issue #87). */
    notifications: NotificationList;
    oidcSignIn: Maybe<OidcSignInInfo>;
    /** Open entity-completeness discrepancies against Integration Service's reconciliation summary (issue #84), newest first. */
    openErpReconciliationIssues: ErpReconciliationIssueList;
    /** Open payment reconciliation issues, newest first — for the manager-portal dashboard's integration-health panel (issue #76). */
    openPaymentReconciliationIssues: PaymentReconciliationIssueList;
    /** Open reservation/ERP drift issues, newest first — for the manager-portal dashboard's integration-health panel (issue #76). */
    openReservationReconciliationIssues: ReservationReconciliationIssueList;
    order: Maybe<Order>;
    orderAnalytics: OrderAnalytics;
    orderAnalyticsFilterValues: OrderAnalyticsFilterValues;
    orderAnalyticsGroupSuggest: Array<OrderAnalyticsGroupOption>;
    orderAnalyticsSuggest: Array<Scalars['String']['output']>;
    /** Orders with a failing ERP-requirement check, per check code and reason (issue #237). */
    orderCheckHealth: Array<OrderCheckHealthRow>;
    /** Whether the caller can confirm one visible order now, by the gates of confirmOrder; reads only. */
    orderConfirmability: OrderConfirmability;
    /** Active contracts of the order's counterparty; the one the order is registered under is marked (#205). */
    orderContracts: Array<OrderContractOption>;
    /** Stock that applies to each line, per warehouse and per organization (#233). Needs ReadOrder. */
    orderLineAvailability: Array<OrderLineAvailability>;
    orderLineDiscounts: Array<OrderLineDiscount>;
    /** Price (for the given quantity, default 1) and stock of an article for this order's customer, refused like addOrderLineBySku. Needs ConfirmOrder and order visibility. */
    orderLineQuote: OrderLineQuote;
    /** Demand cut from the order by 'cut to available stock' (#233). Needs ReadOrder and order visibility. */
    orderLineShortfalls: Array<OrderLineShortfall>;
    /** Batched captured-payment total per order, for the manager portal's order-list Payment badge. Returns one summary per orderId requested, capturedAmount 0 if none captured yet. */
    orderPaymentSummaries: Array<OrderPaymentSummary>;
    orderPrepaymentApproval: OrderPrepaymentApproval;
    /** Every hold behind an order's lines: our own reservation rows and what the ERP reports. */
    orderReservationDetails: Array<OrderReservationDetail>;
    /** Latest end of our active reservation for each of the visible orders that has one (up to 100 ids). */
    orderReservationEnds: Array<OrderReservationEnd>;
    /** Manual reservation term requests of one visible order, newest first. */
    orderReservationTermRequests: Array<ReservationTermRequest>;
    orderReservations: Array<Reservation>;
    orderRetroBonus: OrderRetroBonus;
    orderStatuses: Array<OrderStatusInfo>;
    orders: OrderList;
    organizationRequisites: Array<OrganizationRequisites>;
    partner: Maybe<Partner>;
    partnerCounterparties: PartnerCounterpartyList;
    /** Whole-company scope only (EditPartners). */
    partnerPopulationPreview: PartnerPopulationPreview;
    /** Whom the caller may name responsible: themselves and the reporting subtree (EditPartners). */
    partnerResponsibleCandidates: Array<PartnerPerson>;
    /** History of the structure operations that touched the partner (ManagePartnerStructure). */
    partnerStructureLog: PartnerStructureLogList;
    partners: PartnerList;
    /** One payment card by id, scoped like visiblePayments; a foreign, unknown or malformed id is null. */
    payment: Maybe<PaymentCard>;
    /** Seed-script idempotency helper only — see seed-payment-refunds.mjs. */
    paymentDisputeExists: Scalars['Boolean']['output'];
    paymentMethod: Maybe<PaymentMethod>;
    paymentMethodEligibilityCheckers: Array<ConfigurableOperationDefinition>;
    paymentMethodHandlers: Array<ConfigurableOperationDefinition>;
    paymentMethods: PaymentMethodList;
    /** Seed-script idempotency helper only — see seed-payment-refunds.mjs. */
    paymentRefundExists: Scalars['Boolean']['output'];
    pendingErpUsers: ErpUserList;
    pendingSearchIndexUpdates: Scalars['Int']['output'];
    pendingTradingPointChanges: Array<TradingPointChange>;
    portalUsers: AdministratorList;
    positionRoleProposal: PositionRoleProposal;
    positionRoleRules: Array<PositionRoleRule>;
    positionRoleSuggestionForName: PositionRoleSuggestion;
    positions: Array<ErpPosition>;
    /** Typeahead for the holder and contract filters, inside the rows the caller's own list shows. */
    powerOfAttorneyFilterSuggestions: Array<Scalars['String']['output']>;
    /** Used for real-time previews of the contents of a Collection */
    previewCollectionVariants: ProductVariantList;
    /** One page (take at most 50) of the products of a draft controlled range (ManageSalesChannels). */
    previewProductControlList: TerritoryProductList;
    /** Products and uncovered pairs of a draft controlled range, nothing saved (ManageSalesChannels). */
    previewProductControlRules: ProductControlPreview;
    /** One page (take at most 50) of the products of a draft rule set. */
    previewSalesSliceProductList: TerritoryProductList;
    /** Counts the products of a draft rule set, nothing saved. */
    previewSalesSliceRules: SalesSliceRulePreview;
    previewTerritoryFill: TerritoryFillPreview;
    /** One page (take at most 50) of the effective products of a draft rule set; a search needs 3 characters (EditTerritories). */
    previewTerritoryProductList: TerritoryProductList;
    /** Counts and conflicts of a rule set without saving anything (EditTerritories). */
    previewTerritoryProductRules: TerritoryProductRulesPreview;
    priceEntriesForVariants: Array<VariantPriceEntry>;
    priceTypeCodes: Array<Scalars['String']['output']>;
    /** Counterparties of the caller's scope whose price type cannot be resolved from the main contract (#192). */
    priceTypeGapCounterparties: PriceTypeGapPage;
    priceTypes: Array<PriceType>;
    /** Product photos still pending or failed, newest first (issue #181). */
    problemProductPhotos: ProductPhotoList;
    /** Get a Product either by id or slug. If neither id nor slug is specified, an error will result. */
    product: Maybe<Product>;
    productControlRefreshStates: Array<ProductControlRefreshState>;
    /** Current and future controlled range rules of a channel; includeClosed adds the closed ones. */
    productControlRules: Array<ProductControlRule>;
    productControlSummary: ProductControlSummary;
    productCrossReferences: Array<ProductCrossReference>;
    productOption: Maybe<ProductOption>;
    productOptionGroup: Maybe<ProductOptionGroup>;
    productOptionGroups: ProductOptionGroupList;
    productOptions: ProductOptionList;
    /** Customers with the number of controlled products no product territory serves; a page of at most 50. */
    productUncoveredCustomers: ProductUncoveredCustomerList;
    /** The uncovered products of one controlled customer in a channel; a page of at most 50. */
    productUncoveredProducts: TerritoryProductList;
    /** Get a ProductVariant by id */
    productVariant: Maybe<ProductVariant>;
    /** List ProductVariants either all or for the specific product. */
    productVariants: ProductVariantList;
    /** List Products */
    products: ProductList;
    /** One proforma invoice of the manager portal card; null when unknown or outside the caller's scope (same rule as visibleProformaInvoices). */
    proformaInvoice: Maybe<ProformaInvoice>;
    /** Sum of a counterparty's unpaid (pending/issued) proforma invoices, scoped the same way visibleProformaInvoices is. Null if the counterparty has no unpaid proforma invoices, not zero-with-a-currency. */
    proformaInvoiceOutstandingBalance: Maybe<MoneyAmount>;
    proformaInvoicesForOrder: Array<ProformaInvoice>;
    promotion: Maybe<Promotion>;
    promotionActions: Array<ConfigurableOperationDefinition>;
    promotionConditions: Array<ConfigurableOperationDefinition>;
    promotions: PromotionList;
    province: Maybe<Province>;
    provinces: ProvinceList;
    /** Non-blocking VAT-code review flags raised while importing products, newest first (issue #79). */
    recentProductTaxCodeFlags: ProductTaxCodeFlagList;
    /** Orders currently refused by the ERP (Order.customFields.erpStatus = REJECTED), issue #204. */
    rejectedOrderCount: Scalars['Int']['output'];
    /** Visible documents of all three types tied to an order and/or a counterparty (local ids). */
    relatedErpDocumentCounts: ErpDocumentCounts;
    retroBonusRules: Array<RetroBonusRule>;
    reverseGeocode: Maybe<Scalars['String']['output']>;
    role: Maybe<Role>;
    roleAccessScopeConfig: Maybe<Scalars['String']['output']>;
    roleAccessScopeProvisioningStatus: Array<RoleAccessScopeProvisioningStatusItem>;
    roles: RoleList;
    salesAnalytics: SalesAnalytics;
    salesChannels: SalesChannelList;
    salesPlan: Maybe<SalesPlan>;
    salesPlanCancellationState: SalesPlanCancellationState;
    salesPlanCapabilities: SalesPlanCapabilities;
    /** Active customers of a count KPI in one month per value of a dimension. A customer can sit in several values, so the rows are never added up; there are no plans per value. */
    salesPlanCountSplit: SalesPlanCountSplit;
    /** Departments the caller may create a plan for, with the plan of the period when one exists; empty for a manager. */
    salesPlanCreatableDepartments: Array<SalesPlanCreatableDepartment>;
    /** Newest first. */
    salesPlanDismissedChanges: Array<SalesPlanDismissedChange>;
    /** Fact of the plan basis from the analytics service; rows of the top-level lines, or of the children of parentLineId. */
    salesPlanFact: SalesPlanFact;
    /** Customers of the frozen composition inside the caller's visible lines; empty for a plan without a territory. */
    salesPlanFrozenCustomers: SalesPlanFrozenCustomerList;
    /** Frozen (customer, product) pairs of product territories for the visible customers: the own range of a product plan, the carved-out part of a primary plan. */
    salesPlanFrozenPairs: SalesPlanFrozenPairList;
    /** KPI definitions; inactive ones only for a caller who manages KPIs. */
    salesPlanKpis: Array<SalesPlanKpi>;
    /** Fact rows of the named visible lines (at most 200). */
    salesPlanLineFacts: SalesPlanFact;
    /** Lines of one version and one metric, only those inside the caller's scope; a parent outside the scope is shown as a read-only total. */
    salesPlanLines: Array<SalesPlanLine>;
    salesPlanMetrics: Array<SalesPlanMetric>;
    /** The parts of a version the caller sees: one per visible department, head or manager line. */
    salesPlanParts: Array<SalesPlanPart>;
    /** Product range changes that took responsibility from the primary territory of the plan and no revision covers yet (empty for other plans). */
    salesPlanRangeChanges: Array<SalesPlanRangeChange>;
    /** Suggested amounts for the customer lines the pending range changes touch: the amount of the revision less the moved range's share of the last three months' fact. Nothing is saved; empty when the fact is unavailable. */
    salesPlanRangeSuggestions: Array<SalesPlanRangeSuggestion>;
    /** Plan counts per status of the latest version for the same search and filter (the status itself is ignored), for the chips. */
    salesPlanStatusCounts: Array<SalesPlanStatusCount>;
    /** Pick values for customer lines (at most 20): the customers the caller sees; other kinds are refused. subjectId is what the line stores. */
    salesPlanSubjectOptions: Array<SalesPlanSubjectOption>;
    salesPlanTransferChanges: Array<SalesPlanTransferChange>;
    salesPlanVersionDiff: Array<SalesPlanVersionDiffRow>;
    /** The KPIs a version froze, with the size of their sets. */
    salesPlanVersionKpis: Array<SalesPlanVersionKpi>;
    salesPlanVersions: Array<SalesPlanVersion>;
    /** Plans visible to the caller (own lines for a manager, the department subtree for a head, all for a director). */
    salesPlans: SalesPlanList;
    /** One page (take at most 50) of the products the saved rules match from today on; a search needs 3 characters. */
    salesSliceProducts: TerritoryProductList;
    salesSliceRuleDates: SalesSliceRuleDates;
    /** Current and future rules of a product set; includeClosed adds the closed ones (the newest 2000). */
    salesSliceRules: Array<SalesSliceRule>;
    /** One set by exactly one of id or code; an unknown one is a not-found error. */
    salesSliceSet: SalesSliceSet;
    salesSliceSetMembers: SalesSliceMemberPage;
    salesSliceSets: SalesSliceSetPage;
    /** Picker for the members of a set: names from the real masters, at most 20. */
    salesSliceSubjectOptions: Array<SalesSliceSubjectOption>;
    scheduledTasks: Array<ScheduledTask>;
    search: SearchResponse;
    searchAddress: Array<AddressSuggestion>;
    seller: Maybe<Seller>;
    sellers: SellerList;
    /** Returns all registered settings store field definitions with their current values */
    settingsStoreFieldDefinitions: Array<SettingsStoreFieldDefinition>;
    /** Every document type known to the system (registry plus types seen only on documents), no counts; needs ReadSettlementDocument. */
    settlementDocumentTypes: Array<SettlementDocumentTypeInfo>;
    /** Typeahead values (up to limit, at most 20) for a filter field that starts with the prefix (2+ characters), from the documents the caller may list; field is one of customer, number. */
    settlementFilterSuggestions: Array<Scalars['String']['output']>;
    shippingCalculators: Array<ConfigurableOperationDefinition>;
    shippingEligibilityCheckers: Array<ConfigurableOperationDefinition>;
    shippingMethod: Maybe<ShippingMethod>;
    shippingMethods: ShippingMethodList;
    signInCaptchaRequirement: SignInCaptchaRequirement;
    siteDefaultLanguage: Maybe<Scalars['String']['output']>;
    /** Generate slug for entity */
    slugForEntity: Scalars['String']['output'];
    stockLocation: Maybe<StockLocation>;
    stockLocations: StockLocationList;
    suggestAddress: Array<Scalars['String']['output']>;
    systemHealthChecklist: Array<SystemHealthCheckItem>;
    tableViews: Array<SavedTableView>;
    tag: Tag;
    tags: TagList;
    taxCategories: TaxCategoryList;
    taxCategory: Maybe<TaxCategory>;
    taxRate: Maybe<TaxRate>;
    taxRates: TaxRateList;
    teamDirectory: TeamDirectoryMemberList;
    teamMembers: Array<TeamMember>;
    territories: TerritoryList;
    territory: Maybe<Territory>;
    /** Administrators of the reporting team (the caller and everybody below) who may be the assignee of a territory (EditTerritories). */
    territoryAssigneeCandidates: Array<TerritoryAssigneeCandidate>;
    territoryAssignees: Array<TerritoryAssignee>;
    territoryControls: Array<TerritoryControl>;
    territoryCoverage: Array<TerritoryCoverageCard>;
    /** Heads and current assignees of the territories the caller sees, for the list filters (ReadTerritories). */
    territoryFilterPeople: TerritoryFilterPeople;
    /** Who may head a territory: the caller and everybody below in the reporting hierarchy (EditTerritories). */
    territoryHeadCandidates: Array<TerritoryAssigneeCandidate>;
    /** Journal entries of the territory, its members and its assignees (ReadChangeJournal), newest first. */
    territoryJournal: ChangeJournalPage;
    territoryMembers: TerritoryMemberList;
    territoryOutsidePlanCustomers: TerritoryOutsidePlanCustomerList;
    /** Products of one customer of a product territory outside its approved plan; a page of at most 50. */
    territoryOutsidePlanProducts: TerritoryOutsidePlanProductList;
    /** type is primary or product. Needs ReadTerritories and ReadSalesPlans; territory scope. */
    territoryPlanCoverage: TerritoryPlanCoverage;
    territoryPlanStates: TerritoryPlanStateList;
    /** Product overlaps the stored members and range would have with other product territories. */
    territoryProductConflicts: TerritoryProductConflictList;
    territoryProductCoverage: TerritoryProductCoverage;
    /** Current and future rules of a product territory; includeClosed adds the closed ones. */
    territoryProductRules: Array<TerritoryProductRule>;
    /** Null until the first background pass. */
    territoryProductSize: Maybe<TerritoryProductSize>;
    territoryProductTransferPreview: TerritoryProductTransferPreview;
    /** Product coverage violations inside the caller's territory scope, newest first. */
    territoryProductViolations: TerritoryProductViolationList;
    territoryRangeGain: TerritoryRangeGain;
    territoryTransferPreview: TerritoryTransferPreview;
    /** Requests where the territory is the source or the target, newest first. */
    territoryTransferRequests: TerritoryTransferRequestList;
    /** Active territories of the channel and type from every department, by name. */
    territoryTransferTargets: TerritoryTransferTargetList;
    testEligibleShippingMethods: Array<ShippingMethodQuote>;
    testShippingMethod: TestShippingMethodResult;
    tradingPoint: Maybe<TradingPoint>;
    /** Typeahead for trading point list filters: id and name among points of counterparties the caller may list */
    tradingPointFilterSuggestions: Array<TradingPointSuggestion>;
    /** Trading points whose mivend record differs from the last state the ERP sent (people edited them; issue #328). */
    tradingPointsDifferingFromErp: TradingPointList;
    /** Trading points the ERP never sent: customer-created and not yet confirmed by the ERP (issue #328). A customer-added point does not leave this list on its own, because the ERP assigns its own id; the list is informational, not an alarm. */
    tradingPointsNotConfirmedByErp: TradingPointList;
    /** Active trading points with no coordinates (ERP-sourced or legacy), for backfill (issue #315). */
    tradingPointsWithoutLocation: TradingPointList;
    twoFactorRequired: Scalars['Boolean']['output'];
    twoFactorStatus: TwoFactorStatus;
    unassignedCounterpartyCount: Scalars['Int']['output'];
    unsortedAdministrators: UnsortedAdministratorPage;
    unsortedCounterparties: UnsortedCounterpartyPage;
    /** Enabled variants and how many have no organization (cannot be ordered). Integration health. */
    variantOrganizationHealth: VariantOrganizationHealth;
    /** Visible orders that currently hold stock of this variant, earliest expiry first (#112). */
    variantReservationHolders: Array<VariantReservationHolder>;
    /** How many variants reference a unit that has not arrived (soft link, issue #200). */
    variantUnitHealth: VariantUnitHealth;
    /** Administrators the caller may pick in a grant: everyone for ManageAccessControl, else their team and granted managers. */
    visibilityGrantCandidates: Array<VisibilityCandidate>;
    visibilityGrants: VisibilityGrantPage;
    visibleCustomerClaims: ErpDocumentPage;
    visibleOrderCorrections: ErpDocumentPage;
    visibleOrders: OrderList;
    /** Sum of totalWithTax over the caller's visible orders matching options.filter */
    visibleOrdersAmount: Scalars['Money']['output'];
    /** Manager-portal payment list — derived-from-ProformaInvoice scoping, see PaymentVisibilityService. */
    visiblePayments: PaymentAttemptList;
    visiblePowersOfAttorney: PowerOfAttorneyPage;
    /** Manager-portal proforma invoice list, branch-scoped via AccessScopeService.resolveProformaInvoiceScope — see AdminProformaInvoiceVisibilityResolver / docs/access-control.md. */
    visibleProformaInvoices: ProformaInvoiceList;
    visibleSalesCorrections: ErpDocumentPage;
    /** Manager-portal settlement documents of the customers the caller may see; needs ReadSettlementDocument. */
    visibleSettlementDocuments: SettlementListPage;
    /** Document counts per type for the same search and filter (the type itself is ignored), for the type chips. */
    visibleSettlementTypeCounts: Array<SettlementTypeCount>;
    warehouses: Array<Warehouse>;
    workAccess: Maybe<WorkAccess>;
    zone: Maybe<Zone>;
    zones: ZoneList;
};

export type QueryActiveDiscountCountsArgs = {
    counterpartyIds: Array<Scalars['ID']['input']>;
};

export type QueryAdministratorArgs = {
    id: Scalars['ID']['input'];
};

export type QueryAdministratorForPasswordResetTokenArgs = {
    token: Scalars['String']['input'];
};

export type QueryAdministratorsArgs = {
    options?: InputMaybe<AdministratorListOptions>;
};

export type QueryApiKeyArgs = {
    id: Scalars['ID']['input'];
};

export type QueryApiKeysArgs = {
    options?: InputMaybe<ApiKeyListOptions>;
};

export type QueryAssetArgs = {
    id: Scalars['ID']['input'];
};

export type QueryAssetsArgs = {
    options?: InputMaybe<AssetListOptions>;
};

export type QueryAvailableStockArgs = {
    orderId?: InputMaybe<Scalars['ID']['input']>;
    productVariantId: Scalars['ID']['input'];
};

export type QueryBranchListArgs = {
    options?: InputMaybe<BranchListOptions>;
};

export type QueryBranchSettingsArgs = {
    branchId: Scalars['String']['input'];
};

export type QueryBulkBatchArgs = {
    uuid: Scalars['String']['input'];
};

export type QueryBulkBatchItemsArgs = {
    options?: InputMaybe<BulkBatchItemListOptions>;
    uuid: Scalars['String']['input'];
};

export type QueryBulkBatchesArgs = {
    options?: InputMaybe<BulkBatchListOptions>;
};

export type QueryCapturedOnlinePaymentsArgs = {
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryChangeJournalArgs = {
    filter?: InputMaybe<ChangeJournalFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryChangeJournalForEntityArgs = {
    entityId: Scalars['ID']['input'];
    entityType: Scalars['String']['input'];
    filter?: InputMaybe<ChangeJournalFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryChangeJournalUserSuggestionsArgs = {
    limit?: InputMaybe<Scalars['Int']['input']>;
    prefix: Scalars['String']['input'];
};

export type QueryChannelArgs = {
    id: Scalars['ID']['input'];
};

export type QueryChannelsArgs = {
    options?: InputMaybe<ChannelListOptions>;
};

export type QueryCheckDefinitionsArgs = {
    subjectType?: InputMaybe<Scalars['String']['input']>;
};

export type QueryCheckPoliciesArgs = {
    subjectType?: InputMaybe<Scalars['String']['input']>;
};

export type QueryCheckResultsArgs = {
    subjectId: Scalars['String']['input'];
    subjectType: Scalars['String']['input'];
};

export type QueryCollectionArgs = {
    id?: InputMaybe<Scalars['ID']['input']>;
    slug?: InputMaybe<Scalars['String']['input']>;
};

export type QueryCollectionsArgs = {
    options?: InputMaybe<CollectionListOptions>;
};

export type QueryConsistencyReportFilterSuggestionsArgs = {
    field: Scalars['String']['input'];
    limit?: InputMaybe<Scalars['Int']['input']>;
    prefix: Scalars['String']['input'];
};

export type QueryConsistencyReportsArgs = {
    options?: InputMaybe<ConsistencyReportListOptions>;
};

export type QueryContractArgs = {
    id: Scalars['ID']['input'];
};

export type QueryContractAmendmentsArgs = {
    contractId: Scalars['ID']['input'];
};

export type QueryContractCommitmentsArgs = {
    contractId: Scalars['ID']['input'];
};

export type QueryContractsArgs = {
    counterpartyId: Scalars['ID']['input'];
};

export type QueryContractsExpiringArgs = {
    options?: InputMaybe<ExpiringContractListOptions>;
    withinDays?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryCounterpartiesArgs = {
    options?: InputMaybe<CounterpartyListOptions>;
};

export type QueryCounterpartiesDifferingFromErpArgs = {
    options?: InputMaybe<CounterpartyListOptions>;
};

export type QueryCounterpartiesNotConfirmedByErpArgs = {
    options?: InputMaybe<CounterpartyListOptions>;
};

export type QueryCounterpartiesWithUnlinkedManagersArgs = {
    options?: InputMaybe<CounterpartyListOptions>;
};

export type QueryCounterpartiesWithoutTerritoryArgs = {
    channelId: Scalars['ID']['input'];
    options?: InputMaybe<UnassignedCounterpartyListOptions>;
};

export type QueryCounterpartyArgs = {
    id: Scalars['ID']['input'];
};

export type QueryCounterpartyCommitmentsArgs = {
    counterpartyId: Scalars['ID']['input'];
};

export type QueryCounterpartyContractsArgs = {
    counterpartyId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    withoutScan?: InputMaybe<Scalars['Boolean']['input']>;
};

export type QueryCounterpartyFilterSuggestionsArgs = {
    field: Scalars['String']['input'];
    group?: InputMaybe<Scalars['Boolean']['input']>;
    limit?: InputMaybe<Scalars['Int']['input']>;
    prefix: Scalars['String']['input'];
};

export type QueryCounterpartyGroupsArgs = {
    search?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryCounterpartyMetricsArgs = {
    counterpartyId: Scalars['ID']['input'];
};

export type QueryCounterpartyOverdueArgs = {
    counterpartyId: Scalars['ID']['input'];
};

export type QueryCountriesArgs = {
    options?: InputMaybe<CountryListOptions>;
};

export type QueryCountryArgs = {
    id: Scalars['ID']['input'];
};

export type QueryCreditTermExtensionRequestListArgs = {
    options?: InputMaybe<CreditTermExtensionListOptions>;
};

export type QueryCreditTermExtensionRequestsArgs = {
    counterpartyErpId: Scalars['String']['input'];
};

export type QueryCreditTermLimitArgs = {
    roleCode: Scalars['String']['input'];
};

export type QueryCustomerArgs = {
    id: Scalars['ID']['input'];
};

export type QueryCustomerGroupArgs = {
    id: Scalars['ID']['input'];
};

export type QueryCustomerGroupsArgs = {
    options?: InputMaybe<CustomerGroupListOptions>;
};

export type QueryCustomerOrdersByPaymentViewArgs = {
    customerId: Scalars['ID']['input'];
    options?: InputMaybe<OrderListOptions>;
    paymentView: Scalars['String']['input'];
};

export type QueryCustomerPlanTotalLevelArgs = {
    period: CustomerPlanTotalPeriod;
    person?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryCustomerPlanTotalsArgs = {
    options?: InputMaybe<CustomerPlanTotalListOptions>;
    period: CustomerPlanTotalPeriod;
    person?: InputMaybe<Scalars['String']['input']>;
};

export type QueryCustomerPlanTotalsForArgs = {
    counterpartyIds: Array<Scalars['ID']['input']>;
    period: CustomerPlanTotalPeriod;
};

export type QueryCustomersArgs = {
    options?: InputMaybe<CustomerListOptions>;
};

export type QueryDashboardMetricSummaryArgs = {
    input?: InputMaybe<DashboardMetricSummaryInput>;
};

export type QueryDeactivatedAdministratorsArgs = {
    options?: InputMaybe<AdministratorListOptions>;
};

export type QueryDiscountGrantsForCounterpartyArgs = {
    counterpartyId: Scalars['ID']['input'];
    options?: InputMaybe<DiscountGrantForCustomerListOptions>;
};

export type QueryDiscountRegistryPageArgs = {
    options?: InputMaybe<DiscountRegistryListOptions>;
};

export type QueryDiscountRulesArgs = {
    options?: InputMaybe<DiscountListOptions>;
    priceTypeCode?: InputMaybe<Scalars['String']['input']>;
};

export type QueryDiscountSetupCountsArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
};

export type QueryDiscountSetupsArgs = {
    options?: InputMaybe<DiscountSetupListOptions>;
};

export type QueryDocumentTypesArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
};

export type QueryDocumentsArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    options?: InputMaybe<DocumentListOptions>;
    orderId?: InputMaybe<Scalars['ID']['input']>;
};

export type QueryEligibleShippingMethodsForDraftOrderArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryEntityVersionsArgs = {
    entityId: Scalars['ID']['input'];
    entityName: Scalars['String']['input'];
};

export type QueryEntityVersionsForEntitiesArgs = {
    options?: InputMaybe<EntityVersionListOptions>;
    refs: Array<EntityRefInput>;
};

export type QueryErpDocumentFilterSuggestionsArgs = {
    field: Scalars['String']['input'];
    limit?: InputMaybe<Scalars['Int']['input']>;
    prefix: Scalars['String']['input'];
};

export type QueryExpiringDiscountGrantsArgs = {
    withinDays: Scalars['Int']['input'];
};

export type QueryExternalApprovalsArgs = {
    options?: InputMaybe<ExternalApprovalListOptions>;
};

export type QueryFacetArgs = {
    id: Scalars['ID']['input'];
};

export type QueryFacetValueArgs = {
    id: Scalars['ID']['input'];
};

export type QueryFacetValuesArgs = {
    options?: InputMaybe<FacetValueListOptions>;
};

export type QueryFacetsArgs = {
    options?: InputMaybe<FacetListOptions>;
};

export type QueryFadingCustomersArgs = {
    options?: InputMaybe<FadingCustomerListOptions>;
};

export type QueryFailedIntegrationInboxEventsArgs = {
    options?: InputMaybe<FailedIntegrationInboxEventListOptions>;
};

export type QueryFloorPriceArgs = {
    variantId: Scalars['ID']['input'];
};

export type QueryFloorPricesForVariantsArgs = {
    variantIds: Array<Scalars['ID']['input']>;
};

export type QueryGetSettingsStoreValueArgs = {
    key: Scalars['String']['input'];
};

export type QueryGetSettingsStoreValuesArgs = {
    keys: Array<Scalars['String']['input']>;
};

export type QueryGlobalSearchArgs = {
    limitPerKind?: InputMaybe<Scalars['Int']['input']>;
    term: Scalars['String']['input'];
};

export type QueryGrantedRetroBonusesArgs = {
    counterpartyId: Scalars['ID']['input'];
    options?: InputMaybe<GrantedRetroBonusListOptions>;
};

export type QueryHighUsageCounterpartiesArgs = {
    limit: Scalars['Int']['input'];
};

export type QueryIntegrationEventFilterSuggestionsArgs = {
    limit?: InputMaybe<Scalars['Int']['input']>;
    list: Scalars['String']['input'];
    prefix: Scalars['String']['input'];
};

export type QueryIntegrationInboxIssuesArgs = {
    options?: InputMaybe<IntegrationInboxIssueListOptions>;
};

export type QueryIntegrationOutboxProblemsArgs = {
    options?: InputMaybe<IntegrationOutboxProblemListOptions>;
};

export type QueryJobArgs = {
    jobId: Scalars['ID']['input'];
};

export type QueryJobBufferSizeArgs = {
    bufferIds?: InputMaybe<Array<Scalars['String']['input']>>;
};

export type QueryJobsArgs = {
    options?: InputMaybe<JobListOptions>;
};

export type QueryJobsByIdArgs = {
    jobIds: Array<Scalars['ID']['input']>;
};

export type QueryLastOrderDatesArgs = {
    counterpartyIds: Array<Scalars['ID']['input']>;
};

export type QueryLegalNameAbbreviationsArgs = {
    options?: InputMaybe<LegalNameAbbreviationListOptions>;
};

export type QueryManagerCardArgs = {
    administratorId: Scalars['ID']['input'];
    lostAfterDays?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryManufacturersArgs = {
    ids?: InputMaybe<Array<Scalars['ID']['input']>>;
    search?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryNotificationRetentionRulesArgs = {
    options?: InputMaybe<NotificationRetentionRuleListOptions>;
};

export type QueryNotificationsArgs = {
    options?: InputMaybe<NotificationListOptions>;
};

export type QueryOpenErpReconciliationIssuesArgs = {
    options?: InputMaybe<OpenErpReconciliationIssueListOptions>;
};

export type QueryOpenPaymentReconciliationIssuesArgs = {
    options?: InputMaybe<OpenPaymentReconciliationIssueListOptions>;
};

export type QueryOpenReservationReconciliationIssuesArgs = {
    options?: InputMaybe<OpenReservationReconciliationIssueListOptions>;
};

export type QueryOrderArgs = {
    id: Scalars['ID']['input'];
};

export type QueryOrderAnalyticsArgs = {
    input: OrderAnalyticsInput;
};

export type QueryOrderAnalyticsFilterValuesArgs = {
    from?: InputMaybe<Scalars['DateTime']['input']>;
    kind: OrderAnalyticsValueKind;
    to?: InputMaybe<Scalars['DateTime']['input']>;
};

export type QueryOrderAnalyticsGroupSuggestArgs = {
    kind: OrderAnalyticsGroupKind;
    prefix: Scalars['String']['input'];
};

export type QueryOrderAnalyticsSuggestArgs = {
    kind: OrderAnalyticsFilterKind;
    prefix: Scalars['String']['input'];
};

export type QueryOrderConfirmabilityArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderContractsArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderLineAvailabilityArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderLineDiscountsArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderLineQuoteArgs = {
    orderId: Scalars['ID']['input'];
    quantity?: InputMaybe<Scalars['Int']['input']>;
    sku: Scalars['String']['input'];
};

export type QueryOrderLineShortfallsArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderPaymentSummariesArgs = {
    orderIds: Array<Scalars['ID']['input']>;
};

export type QueryOrderPrepaymentApprovalArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderReservationDetailsArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderReservationEndsArgs = {
    orderIds: Array<Scalars['ID']['input']>;
};

export type QueryOrderReservationTermRequestsArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderReservationsArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrderRetroBonusArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryOrdersArgs = {
    options?: InputMaybe<OrderListOptions>;
};

export type QueryPartnerArgs = {
    id: Scalars['ID']['input'];
};

export type QueryPartnerCounterpartiesArgs = {
    partnerId: Scalars['ID']['input'];
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryPartnerPopulationPreviewArgs = {
    sizeLimit?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryPartnerStructureLogArgs = {
    partnerId: Scalars['ID']['input'];
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryPartnersArgs = {
    options?: InputMaybe<PartnerListOptions>;
};

export type QueryPaymentArgs = {
    id: Scalars['ID']['input'];
};

export type QueryPaymentDisputeExistsArgs = {
    paymentId: Scalars['ID']['input'];
    type: Scalars['String']['input'];
};

export type QueryPaymentMethodArgs = {
    id: Scalars['ID']['input'];
};

export type QueryPaymentMethodsArgs = {
    options?: InputMaybe<PaymentMethodListOptions>;
};

export type QueryPaymentRefundExistsArgs = {
    providerRefundId: Scalars['String']['input'];
};

export type QueryPendingErpUsersArgs = {
    departmentIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeDepartmentIds?: InputMaybe<Array<Scalars['String']['input']>>;
    options?: InputMaybe<ErpUserListOptions>;
};

export type QueryPortalUsersArgs = {
    branchIds?: InputMaybe<Array<Scalars['String']['input']>>;
    departmentIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeBranchIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeDepartmentIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeStatuses?: InputMaybe<Array<PortalUserStatus>>;
    options?: InputMaybe<AdministratorListOptions>;
    statuses?: InputMaybe<Array<PortalUserStatus>>;
};

export type QueryPositionRoleSuggestionForNameArgs = {
    name: Scalars['String']['input'];
};

export type QueryPowerOfAttorneyFilterSuggestionsArgs = {
    field: Scalars['String']['input'];
    limit?: InputMaybe<Scalars['Int']['input']>;
    prefix: Scalars['String']['input'];
};

export type QueryPreviewCollectionVariantsArgs = {
    input: PreviewCollectionVariantsInput;
    options?: InputMaybe<ProductVariantListOptions>;
};

export type QueryPreviewProductControlListArgs = {
    channelId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    validFrom?: InputMaybe<Scalars['String']['input']>;
};

export type QueryPreviewProductControlRulesArgs = {
    channelId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput>;
    validFrom?: InputMaybe<Scalars['String']['input']>;
};

export type QueryPreviewSalesSliceProductListArgs = {
    rules: Array<TerritoryProductRuleInput>;
    search?: InputMaybe<Scalars['String']['input']>;
    setId: Scalars['ID']['input'];
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    validFrom?: InputMaybe<Scalars['String']['input']>;
};

export type QueryPreviewSalesSliceRulesArgs = {
    rules: Array<TerritoryProductRuleInput>;
    setId: Scalars['ID']['input'];
    validFrom?: InputMaybe<Scalars['String']['input']>;
};

export type QueryPreviewTerritoryFillArgs = {
    criteria?: InputMaybe<TerritoryFillCriteriaInput>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type QueryPreviewTerritoryProductListArgs = {
    rules: Array<TerritoryProductRuleInput>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type QueryPreviewTerritoryProductRulesArgs = {
    rules: Array<TerritoryProductRuleInput>;
    territoryId: Scalars['ID']['input'];
};

export type QueryPriceEntriesForVariantsArgs = {
    priceTypeCode: Scalars['String']['input'];
    variantIds: Array<Scalars['ID']['input']>;
};

export type QueryPriceTypeGapCounterpartiesArgs = {
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryProblemProductPhotosArgs = {
    options?: InputMaybe<ProductPhotoListOptions>;
};

export type QueryProductArgs = {
    id?: InputMaybe<Scalars['ID']['input']>;
    slug?: InputMaybe<Scalars['String']['input']>;
};

export type QueryProductControlRulesArgs = {
    channelId: Scalars['ID']['input'];
    includeClosed?: InputMaybe<Scalars['Boolean']['input']>;
};

export type QueryProductCrossReferencesArgs = {
    productId: Scalars['ID']['input'];
};

export type QueryProductOptionArgs = {
    id: Scalars['ID']['input'];
};

export type QueryProductOptionGroupArgs = {
    id: Scalars['ID']['input'];
};

export type QueryProductOptionGroupsArgs = {
    options?: InputMaybe<ProductOptionGroupListOptions>;
};

export type QueryProductOptionsArgs = {
    groupId?: InputMaybe<Scalars['ID']['input']>;
    options?: InputMaybe<ProductOptionListOptions>;
};

export type QueryProductUncoveredCustomersArgs = {
    options?: InputMaybe<ProductUncoveredListOptions>;
};

export type QueryProductUncoveredProductsArgs = {
    channelId: Scalars['ID']['input'];
    counterpartyId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryProductVariantArgs = {
    id: Scalars['ID']['input'];
};

export type QueryProductVariantsArgs = {
    options?: InputMaybe<ProductVariantListOptions>;
    productId?: InputMaybe<Scalars['ID']['input']>;
};

export type QueryProductsArgs = {
    options?: InputMaybe<ProductListOptions>;
};

export type QueryProformaInvoiceArgs = {
    id: Scalars['ID']['input'];
};

export type QueryProformaInvoiceOutstandingBalanceArgs = {
    counterpartyId: Scalars['ID']['input'];
};

export type QueryProformaInvoicesForOrderArgs = {
    orderId: Scalars['ID']['input'];
};

export type QueryPromotionArgs = {
    id: Scalars['ID']['input'];
};

export type QueryPromotionsArgs = {
    options?: InputMaybe<PromotionListOptions>;
};

export type QueryProvinceArgs = {
    id: Scalars['ID']['input'];
};

export type QueryProvincesArgs = {
    options?: InputMaybe<ProvinceListOptions>;
};

export type QueryRecentProductTaxCodeFlagsArgs = {
    options?: InputMaybe<ProductTaxCodeFlagListOptions>;
};

export type QueryRelatedErpDocumentCountsArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    orderId?: InputMaybe<Scalars['ID']['input']>;
};

export type QueryRetroBonusRulesArgs = {
    contractId?: InputMaybe<Scalars['ID']['input']>;
    counterpartyId: Scalars['ID']['input'];
};

export type QueryReverseGeocodeArgs = {
    latitude: Scalars['Float']['input'];
    longitude: Scalars['Float']['input'];
    provider?: InputMaybe<Scalars['String']['input']>;
};

export type QueryRoleArgs = {
    id: Scalars['ID']['input'];
};

export type QueryRoleAccessScopeConfigArgs = {
    roleCode: Scalars['String']['input'];
};

export type QueryRolesArgs = {
    options?: InputMaybe<RoleListOptions>;
};

export type QuerySalesAnalyticsArgs = {
    input: SalesAnalyticsInput;
};

export type QuerySalesChannelsArgs = {
    options?: InputMaybe<SalesChannelListOptions>;
};

export type QuerySalesPlanArgs = {
    id: Scalars['ID']['input'];
};

export type QuerySalesPlanCancellationStateArgs = {
    planId: Scalars['ID']['input'];
};

export type QuerySalesPlanCountSplitArgs = {
    by: SalesPlanCountSplitBy;
    kpiCode: Scalars['String']['input'];
    lineId: Scalars['ID']['input'];
    month: Scalars['String']['input'];
    planId: Scalars['ID']['input'];
};

export type QuerySalesPlanCreatableDepartmentsArgs = {
    periodEnd: Scalars['DateTime']['input'];
    periodStart: Scalars['DateTime']['input'];
};

export type QuerySalesPlanDismissedChangesArgs = {
    planId: Scalars['ID']['input'];
};

export type QuerySalesPlanFactArgs = {
    parentLineId?: InputMaybe<Scalars['ID']['input']>;
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanFrozenCustomersArgs = {
    metric: Scalars['String']['input'];
    options?: InputMaybe<SalesPlanFrozenCustomerListOptions>;
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanFrozenPairsArgs = {
    options?: InputMaybe<SalesPlanFrozenPairListOptions>;
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanKpisArgs = {
    includeInactive?: InputMaybe<Scalars['Boolean']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
};

export type QuerySalesPlanLineFactsArgs = {
    lineIds: Array<Scalars['ID']['input']>;
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanLinesArgs = {
    metric: Scalars['String']['input'];
    parentLineId?: InputMaybe<Scalars['ID']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanPartsArgs = {
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanRangeChangesArgs = {
    planId: Scalars['ID']['input'];
};

export type QuerySalesPlanRangeSuggestionsArgs = {
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanStatusCountsArgs = {
    options?: InputMaybe<SalesPlanListOptions>;
};

export type QuerySalesPlanSubjectOptionsArgs = {
    kind: SalesPlanLineKind;
    search?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QuerySalesPlanTransferChangesArgs = {
    planId: Scalars['ID']['input'];
};

export type QuerySalesPlanVersionDiffArgs = {
    fromVersionId: Scalars['ID']['input'];
    toVersionId: Scalars['ID']['input'];
};

export type QuerySalesPlanVersionKpisArgs = {
    versionId: Scalars['ID']['input'];
};

export type QuerySalesPlanVersionsArgs = {
    planId: Scalars['ID']['input'];
};

export type QuerySalesPlansArgs = {
    options?: InputMaybe<SalesPlanListOptions>;
};

export type QuerySalesSliceProductsArgs = {
    search?: InputMaybe<Scalars['String']['input']>;
    setId: Scalars['ID']['input'];
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QuerySalesSliceRuleDatesArgs = {
    setId: Scalars['ID']['input'];
};

export type QuerySalesSliceRulesArgs = {
    includeClosed?: InputMaybe<Scalars['Boolean']['input']>;
    setId: Scalars['ID']['input'];
};

export type QuerySalesSliceSetArgs = {
    code?: InputMaybe<Scalars['String']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
};

export type QuerySalesSliceSetMembersArgs = {
    options?: InputMaybe<SalesSliceMemberListOptions>;
    setId: Scalars['ID']['input'];
};

export type QuerySalesSliceSetsArgs = {
    options?: InputMaybe<SalesSliceSetListOptions>;
};

export type QuerySalesSliceSubjectOptionsArgs = {
    dimension: SalesSliceDimension;
    search?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QuerySearchArgs = {
    input: SearchInput;
};

export type QuerySearchAddressArgs = {
    biasLatitude?: InputMaybe<Scalars['Float']['input']>;
    biasLongitude?: InputMaybe<Scalars['Float']['input']>;
    provider?: InputMaybe<Scalars['String']['input']>;
    query: Scalars['String']['input'];
};

export type QuerySellerArgs = {
    id: Scalars['ID']['input'];
};

export type QuerySellersArgs = {
    options?: InputMaybe<SellerListOptions>;
};

export type QuerySettlementFilterSuggestionsArgs = {
    field: Scalars['String']['input'];
    limit?: InputMaybe<Scalars['Int']['input']>;
    prefix: Scalars['String']['input'];
};

export type QueryShippingMethodArgs = {
    id: Scalars['ID']['input'];
};

export type QueryShippingMethodsArgs = {
    options?: InputMaybe<ShippingMethodListOptions>;
};

export type QuerySignInCaptchaRequirementArgs = {
    login: Scalars['String']['input'];
};

export type QuerySlugForEntityArgs = {
    input: SlugForEntityInput;
};

export type QueryStockLocationArgs = {
    id: Scalars['ID']['input'];
};

export type QueryStockLocationsArgs = {
    options?: InputMaybe<StockLocationListOptions>;
};

export type QuerySuggestAddressArgs = {
    query: Scalars['String']['input'];
};

export type QueryTableViewsArgs = {
    pageKey: Scalars['String']['input'];
};

export type QueryTagArgs = {
    id: Scalars['ID']['input'];
};

export type QueryTagsArgs = {
    options?: InputMaybe<TagListOptions>;
};

export type QueryTaxCategoriesArgs = {
    options?: InputMaybe<TaxCategoryListOptions>;
};

export type QueryTaxCategoryArgs = {
    id: Scalars['ID']['input'];
};

export type QueryTaxRateArgs = {
    id: Scalars['ID']['input'];
};

export type QueryTaxRatesArgs = {
    options?: InputMaybe<TaxRateListOptions>;
};

export type QueryTeamDirectoryArgs = {
    options?: InputMaybe<TeamDirectoryListOptions>;
};

export type QueryTerritoriesArgs = {
    options?: InputMaybe<TerritoryListOptions>;
};

export type QueryTerritoryArgs = {
    id: Scalars['ID']['input'];
};

export type QueryTerritoryAssigneesArgs = {
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryJournalArgs = {
    filter?: InputMaybe<ChangeJournalFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryMembersArgs = {
    options?: InputMaybe<TerritoryMemberListOptions>;
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryOutsidePlanCustomersArgs = {
    options?: InputMaybe<TerritoryOutsidePlanCustomerListOptions>;
    type: Scalars['String']['input'];
};

export type QueryTerritoryOutsidePlanProductsArgs = {
    counterpartyId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryPlanCoverageArgs = {
    type: Scalars['String']['input'];
};

export type QueryTerritoryPlanStatesArgs = {
    options?: InputMaybe<TerritoryPlanStateListOptions>;
    type: Scalars['String']['input'];
};

export type QueryTerritoryProductConflictsArgs = {
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryProductRulesArgs = {
    includeClosed?: InputMaybe<Scalars['Boolean']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryProductTransferPreviewArgs = {
    input: TerritoryProductTransferInput;
};

export type QueryTerritoryProductViolationsArgs = {
    options?: InputMaybe<TerritoryProductViolationListOptions>;
};

export type QueryTerritoryRangeGainArgs = {
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryTransferPreviewArgs = {
    fromTerritoryId: Scalars['ID']['input'];
    toTerritoryId: Scalars['ID']['input'];
};

export type QueryTerritoryTransferRequestsArgs = {
    options?: InputMaybe<TerritoryTransferListOptions>;
    territoryId: Scalars['ID']['input'];
};

export type QueryTerritoryTransferTargetsArgs = {
    channelId: Scalars['ID']['input'];
    options?: InputMaybe<TerritoryTransferTargetOptions>;
};

export type QueryTestEligibleShippingMethodsArgs = {
    input: TestEligibleShippingMethodsInput;
};

export type QueryTestShippingMethodArgs = {
    input: TestShippingMethodInput;
};

export type QueryTradingPointArgs = {
    id: Scalars['ID']['input'];
};

export type QueryTradingPointFilterSuggestionsArgs = {
    limit?: InputMaybe<Scalars['Int']['input']>;
    prefix: Scalars['String']['input'];
};

export type QueryTradingPointsDifferingFromErpArgs = {
    options?: InputMaybe<OpenErpReconciliationIssueListOptions>;
};

export type QueryTradingPointsNotConfirmedByErpArgs = {
    options?: InputMaybe<OpenErpReconciliationIssueListOptions>;
};

export type QueryTradingPointsWithoutLocationArgs = {
    options?: InputMaybe<OpenErpReconciliationIssueListOptions>;
};

export type QueryUnsortedAdministratorsArgs = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryUnsortedCounterpartiesArgs = {
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryVariantReservationHoldersArgs = {
    productVariantId: Scalars['ID']['input'];
};

export type QueryVisibilityGrantsArgs = {
    excludeGranteeIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    excludeManagerIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    excludeStatuses?: InputMaybe<Array<Scalars['String']['input']>>;
    granteeAdministratorId?: InputMaybe<Scalars['ID']['input']>;
    granteeIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    managerIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    statuses?: InputMaybe<Array<Scalars['String']['input']>>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryVisibleCustomerClaimsArgs = {
    list?: InputMaybe<ErpDocumentListInput>;
};

export type QueryVisibleOrderCorrectionsArgs = {
    list?: InputMaybe<ErpDocumentListInput>;
};

export type QueryVisibleOrdersArgs = {
    customerId?: InputMaybe<Scalars['ID']['input']>;
    list?: InputMaybe<OrderListInput>;
    managerId?: InputMaybe<Scalars['ID']['input']>;
    options?: InputMaybe<OrderListOptions>;
    search?: InputMaybe<Scalars['String']['input']>;
};

export type QueryVisibleOrdersAmountArgs = {
    options?: InputMaybe<OrderListOptions>;
};

export type QueryVisiblePaymentsArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    options?: InputMaybe<PaymentListOptions>;
};

export type QueryVisiblePowersOfAttorneyArgs = {
    list?: InputMaybe<PowerOfAttorneyListInput>;
};

export type QueryVisibleProformaInvoicesArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    options?: InputMaybe<ProformaInvoiceListOptions>;
};

export type QueryVisibleSalesCorrectionsArgs = {
    list?: InputMaybe<ErpDocumentListInput>;
};

export type QueryVisibleSettlementDocumentsArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    options?: InputMaybe<SettlementListOptions>;
};

export type QueryVisibleSettlementTypeCountsArgs = {
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    options?: InputMaybe<SettlementListOptions>;
};

export type QueryZoneArgs = {
    id: Scalars['ID']['input'];
};

export type QueryZonesArgs = {
    options?: InputMaybe<ZoneListOptions>;
};

/** Result of rebuilding a skipped outbox row: event queued, still skipped (reason updated) or already sent. */
export type RebuildSkippedOutcome = 'ALREADY_SENT' | 'QUEUED' | 'STILL_SKIPPED';

export type Refund = Node & {
    adjustment: Scalars['Money']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    items: Scalars['Money']['output'];
    lines: Array<RefundLine>;
    metadata: Maybe<Scalars['JSON']['output']>;
    method: Maybe<Scalars['String']['output']>;
    paymentId: Scalars['ID']['output'];
    reason: Maybe<Scalars['String']['output']>;
    shipping: Scalars['Money']['output'];
    state: Scalars['String']['output'];
    total: Scalars['Money']['output'];
    transactionId: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

/** Returned if `amount` is greater than the maximum un-refunded amount of the Payment */
export type RefundAmountError = ErrorResult & {
    errorCode: ErrorCode;
    maximumRefundable: Scalars['Int']['output'];
    message: Scalars['String']['output'];
};

export type RefundLine = {
    orderLine: OrderLine;
    orderLineId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
    refund: Refund;
    refundId: Scalars['ID']['output'];
};

export type RefundOrderInput = {
    /**
     * The amount to be refunded to this particular payment. This was introduced in v2.2.0 as the preferred way to specify the refund amount.
     * Can be as much as the total amount of the payment minus the sum of all previous refunds.
     */
    amount?: InputMaybe<Scalars['Money']['input']>;
    paymentId: Scalars['ID']['input'];
    reason?: InputMaybe<Scalars['String']['input']>;
};

export type RefundOrderResult =
    | AlreadyRefundedError
    | MultipleOrderError
    | NothingToRefundError
    | OrderStateTransitionError
    | PaymentOrderMismatchError
    | QuantityTooGreatError
    | Refund
    | RefundAmountError
    | RefundOrderStateError
    | RefundStateTransitionError;

/** Returned if an attempting to refund an Order which is not in the expected state */
export type RefundOrderStateError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    orderState: Scalars['String']['output'];
};

/**
 * Returned when a call to modifyOrder fails to include a refundPaymentId even
 * though the price has decreased as a result of the changes.
 */
export type RefundPaymentIdMissingError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned when there is an error in transitioning the Refund state */
export type RefundStateTransitionError = ErrorResult & {
    errorCode: ErrorCode;
    fromState: Scalars['String']['output'];
    message: Scalars['String']['output'];
    toState: Scalars['String']['output'];
    transitionError: Scalars['String']['output'];
};

export type Region = {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    enabled: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    parent: Maybe<Region>;
    parentId: Maybe<Scalars['ID']['output']>;
    translations: Array<RegionTranslation>;
    type: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type RegionTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type RelationCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    entity: Scalars['String']['output'];
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    scalarFields: Array<Scalars['String']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type Release = Node &
    StockMovement & {
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        id: Scalars['ID']['output'];
        productVariant: ProductVariant;
        quantity: Scalars['Int']['output'];
        type: StockMovementType;
        updatedAt: Scalars['DateTime']['output'];
    };

export type RemoveCollectionsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    collectionIds: Array<Scalars['ID']['input']>;
};

export type RemoveFacetFromChannelResult = Facet | FacetInUseError;

export type RemoveFacetsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    facetIds: Array<Scalars['ID']['input']>;
    force?: InputMaybe<Scalars['Boolean']['input']>;
};

export type RemoveOptionGroupFromProductResult = Product | ProductOptionInUseError;

export type RemoveOrderItemsResult = Order | OrderInterceptorError | OrderModificationError;

export type RemovePaymentMethodsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    paymentMethodIds: Array<Scalars['ID']['input']>;
};

export type RemoveProductOptionGroupFromChannelResult =
    | ProductOptionGroup
    | ProductOptionGroupInUseError;

export type RemoveProductOptionGroupsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    force?: InputMaybe<Scalars['Boolean']['input']>;
    productOptionGroupIds: Array<Scalars['ID']['input']>;
};

export type RemoveProductVariantsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    productVariantIds: Array<Scalars['ID']['input']>;
};

export type RemoveProductsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    productIds: Array<Scalars['ID']['input']>;
};

export type RemovePromotionsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    promotionIds: Array<Scalars['ID']['input']>;
};

export type RemoveShippingMethodsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    shippingMethodIds: Array<Scalars['ID']['input']>;
};

export type RemoveStockLocationsFromChannelInput = {
    channelId: Scalars['ID']['input'];
    stockLocationIds: Array<Scalars['ID']['input']>;
};

export type RequestTwoFactorRecoveryResult = TwoFactorError | TwoFactorRecoveryRequested;

export type Reservation = {
    confirmedByAdministratorId: Maybe<Scalars['ID']['output']>;
    creationMethod: Scalars['String']['output'];
    erpConfirmedAt: Maybe<Scalars['DateTime']['output']>;
    erpOperationId: Scalars['String']['output'];
    erpReleaseOperationId: Maybe<Scalars['String']['output']>;
    expiresAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    interventionFlaggedAt: Maybe<Scalars['DateTime']['output']>;
    orderId: Scalars['ID']['output'];
    orderLineId: Scalars['ID']['output'];
    productVariantId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
    releasedAt: Maybe<Scalars['DateTime']['output']>;
    reservedAt: Scalars['DateTime']['output'];
    status: Scalars['String']['output'];
    stockLocationId: Scalars['ID']['output'];
};

export type ReservationReconciliationIssue = {
    detectedAt: Scalars['DateTime']['output'];
    erpQuantity: Maybe<Scalars['Int']['output']>;
    externalProductId: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    issueType: Scalars['String']['output'];
    localQuantity: Maybe<Scalars['Int']['output']>;
    orderEntityId: Scalars['ID']['output'];
    orderId: Scalars['ID']['output'];
    productVariantId: Maybe<Scalars['ID']['output']>;
    status: Scalars['String']['output'];
};

export type ReservationReconciliationIssueList = {
    items: Array<ReservationReconciliationIssue>;
    totalItems: Scalars['Int']['output'];
};

export type ReservationSource = 'ERP' | 'LOCAL';

/** A manual reservation term sent to the approvals service (docs/reservation-policy.md). */
export type ReservationTermRequest = {
    /** For approved: applied, order-cancelled, no-active-reservation, already-longer, date-passed or reserve-refused. */
    applyOutcome: Maybe<Scalars['String']['output']>;
    /** Card in the approvals service; null until the service has answered with an approval id. */
    approvalUrl: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    currentExpiresAt: Maybe<Scalars['DateTime']['output']>;
    decidedAt: Maybe<Scalars['DateTime']['output']>;
    /** For failed: delivery, rejected-body or total-above-cap. */
    failureCode: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    justification: Maybe<Scalars['String']['output']>;
    /** confirm (first reservation by a manager) or extend (a later end date). */
    kind: Scalars['String']['output'];
    number: Scalars['String']['output'];
    /** Days added to the current end date; for confirm the typed days. */
    requestedDays: Scalars['Int']['output'];
    /** submitted, approved, rejected, returned, cancelled or failed. */
    status: Scalars['String']['output'];
    statusReason: Maybe<Scalars['String']['output']>;
    targetExpiresAt: Maybe<Scalars['DateTime']['output']>;
    totalDays: Scalars['Int']['output'];
};

export type ResetAdministratorPasswordResult = {
    reason: Maybe<Scalars['String']['output']>;
    success: Scalars['Boolean']['output'];
};

export type RetroBonusRule = {
    accrualDayNumber: Scalars['Int']['output'];
    accrualKind: Scalars['String']['output'];
    /** Translated display label for accrualKind's closed 4-value set — never the raw value. */
    accrualKindLabel: Scalars['String']['output'];
    accrualPeriod: Maybe<Scalars['String']['output']>;
    allCounterparties: Scalars['Boolean']['output'];
    allProducts: Scalars['Boolean']['output'];
    conditionAmount: Maybe<Scalars['Float']['output']>;
    conditionQuantity: Maybe<Scalars['Float']['output']>;
    documentNumber: Scalars['String']['output'];
    /** The ERP setup document uuid. */
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    /** Why an active rule never applies (dynamic filter not evaluated); null when it can. */
    inactiveReason: Maybe<Scalars['String']['output']>;
    isInstant: Scalars['Boolean']['output'];
    organizationErpId: Maybe<Scalars['String']['output']>;
    percent: Scalars['Float']['output'];
    priceTypeErpId: Maybe<Scalars['String']['output']>;
    recipientContractErpId: Maybe<Scalars['String']['output']>;
    recipientCounterpartyErpId: Maybe<Scalars['String']['output']>;
    validFrom: Scalars['DateTime']['output'];
    validTo: Maybe<Scalars['DateTime']['output']>;
};

export type Return = Node &
    StockMovement & {
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        id: Scalars['ID']['output'];
        productVariant: ProductVariant;
        quantity: Scalars['Int']['output'];
        type: StockMovementType;
        updatedAt: Scalars['DateTime']['output'];
    };

export type Role = Node & {
    channels: Array<Channel>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    permissions: Array<Permission>;
    updatedAt: Scalars['DateTime']['output'];
};

export type RoleAccessScopeProvisioningStatusItem = {
    missing: Scalars['Boolean']['output'];
    roleCode: Scalars['String']['output'];
};

export type RoleFilterParameter = {
    _and?: InputMaybe<Array<RoleFilterParameter>>;
    _or?: InputMaybe<Array<RoleFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type RoleList = PaginatedList & {
    items: Array<Role>;
    totalItems: Scalars['Int']['output'];
};

export type RoleListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<RoleFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<RoleSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type RoleSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type RotateApiKeyResult = {
    /** The generated API-Key. API-Keys cannot be viewed again after creation! */
    apiKey: Scalars['String']['output'];
};

export type Sale = Node &
    StockMovement & {
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        id: Scalars['ID']['output'];
        productVariant: ProductVariant;
        quantity: Scalars['Int']['output'];
        type: StockMovementType;
        updatedAt: Scalars['DateTime']['output'];
    };

export type SalesAnalytics = {
    correctionsWithoutEffect: Scalars['Int']['output'];
    limitedToVisibleCustomers: Scalars['Boolean']['output'];
    rows: Array<SalesAnalyticsRow>;
    state: OrderAnalyticsState;
    unresolvedCurrencies: Array<Scalars['String']['output']>;
};

export type SalesAnalyticsAmount = {
    amount: Scalars['String']['output'];
    amountExcludingVatBasis: Scalars['String']['output'];
    documentCount: Scalars['Int']['output'];
    documentsWithoutAmount: Scalars['Int']['output'];
};

export type SalesAnalyticsDimension =
    | 'CONTRACT'
    | 'COUNTERPARTY'
    | 'COUNTERPARTY_MANAGER'
    | 'NONE'
    | 'ORGANIZATION';

export type SalesAnalyticsInput = {
    dimension: SalesAnalyticsDimension;
    /** Names typed in the filter builder; the server resolves them to ids inside the viewer's scope. */
    entityFilters?: InputMaybe<Array<OrderAnalyticsEntityFilterInput>>;
    from: Scalars['DateTime']['input'];
    granularity: OrderAnalyticsGranularity;
    groupFilters?: InputMaybe<Array<OrderAnalyticsGroupFilterInput>>;
    mainManagerOnly?: InputMaybe<Scalars['Boolean']['input']>;
    timeZone?: InputMaybe<Scalars['String']['input']>;
    to: Scalars['DateTime']['input'];
};

export type SalesAnalyticsRow = {
    corrections: SalesAnalyticsAmount;
    currency: Scalars['String']['output'];
    dimensionId: Scalars['String']['output'];
    label: Scalars['String']['output'];
    netSales: SalesAnalyticsAmount;
    periodStart: Maybe<Scalars['DateTime']['output']>;
    returns: SalesAnalyticsAmount;
    sales: SalesAnalyticsAmount;
};

/** An entry of the sales channel directory; a territory takes one at creation and keeps it. */
export type SalesChannel = {
    active: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    territoryCount: Scalars['Int']['output'];
    uuid: Scalars['String']['output'];
};

export type SalesChannelList = {
    items: Array<SalesChannel>;
    totalItems: Scalars['Int']['output'];
};

export type SalesChannelListOptions = {
    /** Only the channels a new territory may take. */
    activeOnly?: InputMaybe<Scalars['Boolean']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SalesPlan = {
    /** True when the caller may edit lines or submit a version of this plan. */
    canEdit: Scalars['Boolean']['output'];
    /** True when the caller may change lines of this draft, each line says which (editable, proposable, canAddChildren). */
    canEditLines: Scalars['Boolean']['output'];
    /** True when the caller may start a new revision: the whole plan is theirs and no revision is open. */
    canRevise: Scalars['Boolean']['output'];
    createdAt: Scalars['DateTime']['output'];
    departmentErpId: Scalars['String']['output'];
    departmentName: Maybe<Scalars['String']['output']>;
    effectiveVersionId: Maybe<Scalars['ID']['output']>;
    id: Scalars['ID']['output'];
    latestVersion: SalesPlanVersion;
    number: Scalars['String']['output'];
    /** The owner is shown to readers of the whole plan only; null for a person who sees a part of it. */
    ownerAdministratorId: Maybe<Scalars['String']['output']>;
    ownerName: Maybe<Scalars['String']['output']>;
    parentPlanId: Maybe<Scalars['ID']['output']>;
    periodEnd: Scalars['DateTime']['output'];
    periodStart: Scalars['DateTime']['output'];
    territoryChannelName: Maybe<Scalars['String']['output']>;
    /** Set for a plan of one territory; the department is then the territory department. */
    territoryId: Maybe<Scalars['ID']['output']>;
    territoryName: Maybe<Scalars['String']['output']>;
    uuid: Scalars['String']['output'];
    /** Codes the client translates: NO_ASSIGNEE (no manager line was created), ASSIGNEE_WITHOUT_ERP_ID, HEAD_WITHOUT_ERP_ID (the territory head has no ERP id). */
    warnings: Array<Scalars['String']['output']>;
};

export type SalesPlanBasis = 'orders' | 'sales';

/** A request to cancel the approved version; only the approvals service decides it. */
export type SalesPlanCancellation = {
    /** The service settled it without a step. */
    auto: Scalars['Boolean']['output'];
    comment: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    decidedAt: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    /** Digits only. */
    number: Scalars['String']['output'];
    /** Shown to readers of the whole plan only, like the comment. */
    reason: Maybe<Scalars['String']['output']>;
    status: SalesPlanCancellationStatus;
    versionId: Scalars['ID']['output'];
};

export type SalesPlanCancellationState = {
    /** PLAN_CANCEL_OPEN_REVISION when only an open version keeps the caller from asking. */
    blockedReason: Maybe<Scalars['String']['output']>;
    /** True for the plan owner or the company-wide scope with the submit right, while an approved version is active, the period is not over, nothing waits and no version is open. */
    canCancel: Scalars['Boolean']['output'];
    /** The newest request of the plan. */
    cancellation: Maybe<SalesPlanCancellation>;
};

export type SalesPlanCancellationStatus =
    | 'approved'
    | 'pending'
    | 'rejected'
    | 'returned'
    | 'stale';

/** What the caller may do in the plan registry, for hiding controls. */
export type SalesPlanCapabilities = {
    /** True for a department head with a department, the general director and a superadmin; false for a manager. */
    canCreate: Scalars['Boolean']['output'];
};

export type SalesPlanChangeKind = 'range' | 'transferIn' | 'transferOut';

export type SalesPlanCountSplit = {
    rows: Array<SalesPlanCountSplitRow>;
    /** Why there are no rows (never partial rows); null when the rows are the answer. */
    unavailableReason: Maybe<Scalars['String']['output']>;
};

export type SalesPlanCountSplitBy = 'brand' | 'manager' | 'productCategory';

export type SalesPlanCountSplitRow = {
    activeUnits: Scalars['Int']['output'];
    /** Empty when valueId is null. */
    name: Scalars['String']['output'];
    /** ERP id of the brand, category or manager; null for customers without one. */
    valueId: Maybe<Scalars['String']['output']>;
};

/** Plan against fact of one line and metric; amount is null when the service has no figure (never zero). */
export type SalesPlanCreatableDepartment = {
    erpId: Scalars['String']['output'];
    /** Set only when the caller may see that plan. */
    existingPlanId: Maybe<Scalars['ID']['output']>;
    name: Scalars['String']['output'];
    planExists: Scalars['Boolean']['output'];
};

/** A range change or transfer answered as not affecting the plan, as it read at that moment. */
export type SalesPlanDismissedChange = {
    comment: Scalars['String']['output'];
    customers: Scalars['Int']['output'];
    dismissedAt: Scalars['DateTime']['output'];
    dismissedByName: Maybe<Scalars['String']['output']>;
    effectiveFrom: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    kind: SalesPlanChangeKind;
    products: Scalars['Int']['output'];
    territoryName: Scalars['String']['output'];
};

export type SalesPlanFact = {
    basis: SalesPlanBasis;
    rows: Array<SalesPlanFactRow>;
    versionId: Scalars['ID']['output'];
};

export type SalesPlanFactMonth = {
    base: Maybe<Scalars['Int']['output']>;
    fact: Maybe<Scalars['Int']['output']>;
    month: Scalars['String']['output'];
    unavailableReason: Maybe<Scalars['String']['output']>;
};

export type SalesPlanFactRow = {
    computedAt: Scalars['DateTime']['output'];
    /** Gross profit only: coverage of the figure by cost; null for other facts and when there are no sale lines. */
    coverage: Maybe<GrossProfitCoverage>;
    fact: Maybe<Scalars['Money']['output']>;
    /** Count KPIs: the customers the node held on the day counted in factMonth (the base the coverage is measured on). */
    factBase: Maybe<Scalars['Int']['output']>;
    /** Count KPIs: the month (YYYY-MM) fact is of, the latest started one; null for other KPIs. */
    factMonth: Maybe<Scalars['String']['output']>;
    gap: Maybe<Scalars['Money']['output']>;
    lineId: Scalars['ID']['output'];
    /** The figure is revenue of sale lines without VAT, services not counted. */
    linesWithoutVat: Scalars['Boolean']['output'];
    metric: Scalars['String']['output'];
    /** Count KPIs: one figure per started month of the plan, never added up; null for other KPIs. */
    months: Maybe<Array<SalesPlanFactMonth>>;
    /** Territory plans, manager line: the assignee's turnover outside the territory members (whole turnover minus the members); null when unknown. */
    outsideFact: Maybe<Scalars['Money']['output']>;
    plan: Scalars['Money']['output'];
    /** Primary territory plans, top-level rows: the earliest ISO date a product range took customers' products away from the territory while no revision covers it; the comparison with the plan before it is not like for like. */
    rangeChangedOn: Maybe<Scalars['String']['output']>;
    /** Why fact is null: unsupported filter, empty slice set, no fact source, no analytics right, mixed currencies, product range not counted, customers hidden, period not started, no customer set, fact request too large, analytics unavailable, sales basis only, other currency, no cost or manager level unavailable (gross profit). */
    unavailableReason: Maybe<Scalars['String']['output']>;
};

/** Filtered on the server inside the caller's visible plans; field names are a fixed whitelist. */
export type SalesPlanFilterParameter = {
    _and?: InputMaybe<Array<SalesPlanFilterParameter>>;
    _or?: InputMaybe<Array<SalesPlanFilterParameter>>;
    basis?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    department?: InputMaybe<StringOperators>;
    departmentErpId?: InputMaybe<StringOperators>;
    departmentManagerId?: InputMaybe<StringOperators>;
    number?: InputMaybe<StringOperators>;
    periodEnd?: InputMaybe<DateOperators>;
    periodStart?: InputMaybe<DateOperators>;
    status?: InputMaybe<StringOperators>;
    territoryId?: InputMaybe<IdOperators>;
};

/** A customer of the composition a territory plan version froze, with the caller's visible lines of one metric. */
export type SalesPlanFrozenCustomer = {
    amount: Maybe<Scalars['Money']['output']>;
    /** Null when the customer is outside the caller's counterparty visibility. */
    customerId: Maybe<Scalars['ID']['output']>;
    customerName: Maybe<Scalars['String']['output']>;
    /** The customer ERP id; the row key. */
    id: Scalars['ID']['output'];
    /** The customer line of the metric, null when there is none. */
    lineId: Maybe<Scalars['ID']['output']>;
    /** True for a member of the frozen territory composition, false for a customer added by a line. */
    member: Scalars['Boolean']['output'];
    proposalAmount: Maybe<Scalars['Money']['output']>;
};

export type SalesPlanFrozenCustomerFilterParameter = {
    _and?: InputMaybe<Array<SalesPlanFrozenCustomerFilterParameter>>;
    _or?: InputMaybe<Array<SalesPlanFrozenCustomerFilterParameter>>;
    amount?: InputMaybe<NumberOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    /** member or added. */
    membership?: InputMaybe<StringOperators>;
};

export type SalesPlanFrozenCustomerList = {
    items: Array<SalesPlanFrozenCustomer>;
    totalItems: Scalars['Int']['output'];
};

export type SalesPlanFrozenCustomerListOptions = {
    filter?: InputMaybe<SalesPlanFrozenCustomerFilterParameter>;
    /** Substring match against the customer name. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<SalesPlanFrozenCustomerSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SalesPlanFrozenCustomerSortParameter = {
    amount?: InputMaybe<SortOrder>;
    customer?: InputMaybe<SortOrder>;
};

/** A (customer, product) pair a version froze as the range of a product territory. */
export type SalesPlanFrozenPair = {
    customerErpId: Scalars['String']['output'];
    customerId: Maybe<Scalars['ID']['output']>;
    customerName: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    productCode: Maybe<Scalars['String']['output']>;
    productErpId: Scalars['String']['output'];
    productName: Maybe<Scalars['String']['output']>;
    productTerritoryId: Scalars['ID']['output'];
    productTerritoryName: Maybe<Scalars['String']['output']>;
    /** ISO date. */
    validFrom: Scalars['String']['output'];
    /** ISO date of the last day, null while open. */
    validTo: Maybe<Scalars['String']['output']>;
};

export type SalesPlanFrozenPairFilterParameter = {
    _and?: InputMaybe<Array<SalesPlanFrozenPairFilterParameter>>;
    _or?: InputMaybe<Array<SalesPlanFrozenPairFilterParameter>>;
    customer?: InputMaybe<GroupStringOperators>;
    productCode?: InputMaybe<StringOperators>;
    productName?: InputMaybe<StringOperators>;
    productTerritoryId?: InputMaybe<IdOperators>;
    validFrom?: InputMaybe<DateOperators>;
};

export type SalesPlanFrozenPairList = {
    items: Array<SalesPlanFrozenPair>;
    /** The product territories among the visible pairs, for the filter. */
    productTerritories: Array<SalesPlanFrozenTerritory>;
    /** primary or product; null when the plan has no frozen composition. */
    territoryType: Maybe<Scalars['String']['output']>;
    totalItems: Scalars['Int']['output'];
};

export type SalesPlanFrozenPairListOptions = {
    filter?: InputMaybe<SalesPlanFrozenPairFilterParameter>;
    /** Substring match against the customer name, the product name and the product code. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<SalesPlanFrozenPairSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SalesPlanFrozenPairSortParameter = {
    customer?: InputMaybe<SortOrder>;
    productName?: InputMaybe<SortOrder>;
    validFrom?: InputMaybe<SortOrder>;
};

export type SalesPlanFrozenTerritory = {
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

/** A plannable measure; data, defined by the owner in settings. Every edit bumps definitionVersion. */
export type SalesPlanKpi = {
    active: Scalars['Boolean']['output'];
    additive: Scalars['Boolean']['output'];
    code: Scalars['String']['output'];
    /** Count KPIs only. */
    count: Maybe<SalesPlanKpiCount>;
    definitionVersion: Scalars['Int']['output'];
    /** False without a fact source and, so far, for activeUnits. */
    factAvailable: Scalars['Boolean']['output'];
    /** The analytics measure of the fact (turnover: orders or sales net of returns by the plan basis; activeUnits: the count unit); null = no fact. */
    factSource: Maybe<Scalars['String']['output']>;
    filters: Array<SalesPlanKpiFilter>;
    name: Scalars['String']['output'];
    /** money, or count (a number of active units; never summed). */
    unit: Scalars['String']['output'];
    validFrom: Maybe<Scalars['DateTime']['output']>;
    validTo: Maybe<Scalars['DateTime']['output']>;
};

/** What a count KPI counts: counterparties with net shipments in a calendar month. */
export type SalesPlanKpiCount = {
    /** counterparty | delivery-point */
    countingUnit: Scalars['String']['output'];
    /** Minor units; null = any positive net shipment. */
    thresholdAmount: Maybe<Scalars['Money']['output']>;
    /** calendarMonth */
    window: Scalars['String']['output'];
};

export type SalesPlanKpiFilter = {
    dimension: SalesSliceDimension;
    setCode: Scalars['String']['output'];
    setName: Scalars['String']['output'];
};

export type SalesPlanKpiFilterInput = {
    setCode: Scalars['String']['input'];
};

export type SalesPlanKpiInput = {
    additive: Scalars['Boolean']['input'];
    /** Optional on create (generated from the name); ignored on update. */
    code?: InputMaybe<Scalars['String']['input']>;
    /** Count KPIs only: minor units, positive; empty = any positive net shipment. */
    countThresholdAmount?: InputMaybe<Scalars['Money']['input']>;
    /** Count KPIs only: counterparty (default) or delivery-point; a territory can plan both. */
    countingUnit?: InputMaybe<Scalars['String']['input']>;
    factSource?: InputMaybe<Scalars['String']['input']>;
    /** At most one set per dimension. */
    filters?: InputMaybe<Array<SalesPlanKpiFilterInput>>;
    name: Scalars['String']['input'];
    unit?: InputMaybe<Scalars['String']['input']>;
    validFrom?: InputMaybe<Scalars['DateTime']['input']>;
    validTo?: InputMaybe<Scalars['DateTime']['input']>;
};

/** For a count KPI the amount fields hold numbers of units, not money, and nothing is allocated or summed. */
export type SalesPlanLine = {
    /** Sum of the child lines; remainder = amount - allocated, negative when over allocated. */
    allocated: Scalars['Money']['output'];
    amount: Scalars['Money']['output'];
    /** True when the caller may create lines under it with replaceSalesPlanLinesUnder. */
    canAddChildren: Scalars['Boolean']['output'];
    /** True when the caller may change the amounts of the line: strictly below a line they own (the plan owner: the top line too). */
    editable: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    kind: SalesPlanLineKind;
    metric: Scalars['String']['output'];
    parentLineId: Maybe<Scalars['ID']['output']>;
    /** True when the caller may propose an amount on the line (own line or below). */
    proposable: Scalars['Boolean']['output'];
    proposalAmount: Maybe<Scalars['Money']['output']>;
    remainder: Scalars['Money']['output'];
    subjectId: Scalars['String']['output'];
    subjectName: Maybe<Scalars['String']['output']>;
    targetAmount: Scalars['Money']['output'];
    /** Count KPIs: the frozen members behind the line (planned coverage = amount / totalBase); null for other KPIs. */
    totalBase: Maybe<Scalars['Int']['output']>;
};

/** A single-cell edit of a draft line; omitted amounts stay as they are. */
export type SalesPlanLineChangeInput = {
    amount?: InputMaybe<Scalars['Money']['input']>;
    lineId: Scalars['ID']['input'];
    targetAmount?: InputMaybe<Scalars['Money']['input']>;
};

export type SalesPlanLineInput = {
    amount: Scalars['Money']['input'];
    key: Scalars['String']['input'];
    kind: SalesPlanLineKind;
    metric: Scalars['String']['input'];
    parentKey?: InputMaybe<Scalars['String']['input']>;
    proposalAmount?: InputMaybe<Scalars['Money']['input']>;
    subjectId: Scalars['String']['input'];
    targetAmount: Scalars['Money']['input'];
};

export type SalesPlanLineKind = 'customer' | 'department' | 'head' | 'manager';

export type SalesPlanLineProposalInput = {
    lineId: Scalars['ID']['input'];
    proposalAmount: Scalars['Money']['input'];
};

export type SalesPlanLineUpsertInput = {
    amount?: InputMaybe<Scalars['Money']['input']>;
    key?: InputMaybe<Scalars['String']['input']>;
    kind: SalesPlanLineKind;
    lineId?: InputMaybe<Scalars['ID']['input']>;
    metric: Scalars['String']['input'];
    parentKey?: InputMaybe<Scalars['String']['input']>;
    parentLineId?: InputMaybe<Scalars['ID']['input']>;
    proposalAmount?: InputMaybe<Scalars['Money']['input']>;
    subjectId: Scalars['String']['input'];
    /** Required for a new line; an edit changes only the amounts that are sent. */
    targetAmount?: InputMaybe<Scalars['Money']['input']>;
};

export type SalesPlanList = {
    items: Array<SalesPlan>;
    totalItems: Scalars['Int']['output'];
};

export type SalesPlanListOptions = {
    filter?: InputMaybe<SalesPlanFilterParameter>;
    /** Substring match against the plan number and the department name. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<SalesPlanSortParameter>;
    /** Exact status of the latest version (the chips); the filter below narrows further. */
    status?: InputMaybe<SalesPlanVersionStatus>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SalesPlanMetric = {
    additive: Scalars['Boolean']['output'];
    code: Scalars['String']['output'];
    /** False while the analytics service cannot return the fact of this metric (gross profit). */
    factAvailable: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
};

/** One submittable unit: the anchor line and everything below it. A part nobody submitted yet is a draft with no id. */
export type SalesPlanPart = {
    anchorLineId: Scalars['ID']['output'];
    anchorName: Maybe<Scalars['String']['output']>;
    anchorSubjectId: Scalars['String']['output'];
    /** Why canSubmit is false: NOT_ANCHOR, NOT_OWNER, NOT_DRAFT, APPROVED, EMPTY or CHILDREN_NOT_APPROVED. */
    blockedReason: Maybe<Scalars['String']['output']>;
    canSubmit: Scalars['Boolean']['output'];
    decidedAt: Maybe<Scalars['DateTime']['output']>;
    id: Maybe<Scalars['ID']['output']>;
    kind: SalesPlanPartKind;
    /** Human number, <plan number>-<revision of the plan>-<ordinal, two digits or more>; null until the first submit. */
    number: Maybe<Scalars['String']['output']>;
    /** The approver's comment of a returned or rejected part. */
    returnComment: Maybe<Scalars['String']['output']>;
    /** How many times the part went up; 0 for a draft nobody submitted. */
    revision: Scalars['Int']['output'];
    status: SalesPlanPartStatus;
    submittedAt: Maybe<Scalars['DateTime']['output']>;
    uuid: Maybe<Scalars['String']['output']>;
    versionId: Scalars['ID']['output'];
};

export type SalesPlanPartKind = 'department' | 'head' | 'manager';

export type SalesPlanPartStatus =
    | 'approved'
    | 'cancelled'
    | 'draft'
    | 'rejected'
    | 'returned'
    | 'submitted'
    | 'superseded';

/** A product range change that took pairs of customers away from the primary territory of a plan; it stops being listed once a revision acknowledges it or it is dismissed as not affecting the plan. */
export type SalesPlanRangeChange = {
    /** Whether the caller may answer that the change does not affect the plan. */
    canDismiss: Scalars['Boolean']['output'];
    /** Customers of the plan's territory that now have products with the product territory. */
    customers: Scalars['Int']['output'];
    /** ISO date the products moved from. */
    effectiveFrom: Scalars['String']['output'];
    /** The change uuid; the key of the acknowledgement. */
    id: Scalars['ID']['output'];
    productTerritoryId: Scalars['ID']['output'];
    productTerritoryName: Scalars['String']['output'];
    products: Scalars['Int']['output'];
    recordedAt: Scalars['DateTime']['output'];
};

/** A suggested amount for one customer line; the manager applies it or edits it, nothing is saved by the server. */
export type SalesPlanRangeSuggestion = {
    lineId: Scalars['ID']['output'];
    metric: Scalars['String']['output'];
    previousAmount: Scalars['Money']['output'];
    subjectId: Scalars['String']['output'];
    /** The customer's name when known; the id is shown otherwise. */
    subjectName: Maybe<Scalars['String']['output']>;
    suggestedAmount: Scalars['Money']['output'];
};

export type SalesPlanSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    department?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    periodStart?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
};

export type SalesPlanStatusCount = {
    count: Scalars['Int']['output'];
    status: SalesPlanVersionStatus;
};

export type SalesPlanSubjectOption = {
    name: Scalars['String']['output'];
    subjectId: Scalars['String']['output'];
};

/** An approved territory transfer reaching into the plan period that no revision verifies yet and the plan has not dismissed. */
export type SalesPlanTransferChange = {
    canDismiss: Scalars['Boolean']['output'];
    customers: Scalars['Int']['output'];
    effectiveFrom: Scalars['String']['output'];
    /** The transfer uuid; pass it to dismissSalesPlanRangeChange. */
    id: Scalars['ID']['output'];
    /** transferIn or transferOut. */
    kind: SalesPlanChangeKind;
    /** Zero for a move of customers. */
    products: Scalars['Int']['output'];
    /** The other side of the move. */
    territoryName: Scalars['String']['output'];
};

/** Amounts are minor units of the plan currency. */
export type SalesPlanVersion = {
    basis: SalesPlanBasis;
    createdAt: Scalars['DateTime']['output'];
    decidedAt: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    justification: Maybe<Scalars['String']['output']>;
    /** Human number of the revision, <plan number>-NN. */
    number: Scalars['String']['output'];
    planId: Scalars['ID']['output'];
    status: SalesPlanVersionStatus;
    submittedAt: Maybe<Scalars['DateTime']['output']>;
    versionNumber: Scalars['Int']['output'];
};

export type SalesPlanVersionDiffRow = {
    after: Maybe<Scalars['Money']['output']>;
    before: Maybe<Scalars['Money']['output']>;
    kind: SalesPlanLineKind;
    lineId: Scalars['ID']['output'];
    metric: Scalars['String']['output'];
    subjectId: Scalars['String']['output'];
};

/** A KPI as the plan version froze it; later edits of the KPI or its sets do not change it. */
export type SalesPlanVersionKpi = {
    additive: Scalars['Boolean']['output'];
    code: Scalars['String']['output'];
    count: Maybe<SalesPlanKpiCount>;
    definitionVersion: Scalars['Int']['output'];
    factSource: Maybe<Scalars['String']['output']>;
    filters: Array<SalesPlanVersionKpiFilter>;
    name: Scalars['String']['output'];
    unit: Scalars['String']['output'];
};

export type SalesPlanVersionKpiFilter = {
    dimension: SalesSliceDimension;
    /** How many distinct members were valid in the plan period when the plan froze the set (they are frozen per month). */
    memberCount: Scalars['Int']['output'];
    /** Product rules valid in the plan period as the plan froze them (product sets only). */
    ruleCount: Scalars['Int']['output'];
    setCode: Scalars['String']['output'];
    setName: Scalars['String']['output'];
};

export type SalesPlanVersionStatus =
    | 'approved'
    | 'cancelled'
    | 'draft'
    | 'rejected'
    | 'returned'
    | 'submitted'
    | 'superseded';

export type SalesSliceDimension =
    | 'brand'
    | 'customerGroup'
    | 'organization'
    | 'priceType'
    /** Products selected by dated include and exclude rules instead of a member list. */
    | 'product'
    | 'productGroup';

/** A member starts on the first day of a month and ends on the last day of one; validTo null = open. */
export type SalesSliceMember = {
    id: Scalars['ID']['output'];
    setId: Scalars['ID']['output'];
    subjectId: Scalars['String']['output'];
    /** Name from the master (brand, product group, customer group, price type, organization); null when the master has no name. */
    subjectName: Maybe<Scalars['String']['output']>;
    validFrom: Scalars['DateTime']['output'];
    validTo: Maybe<Scalars['DateTime']['output']>;
};

export type SalesSliceMemberInput = {
    subjectId: Scalars['String']['input'];
    validFrom: Scalars['DateTime']['input'];
    validTo?: InputMaybe<Scalars['DateTime']['input']>;
};

export type SalesSliceMemberListOptions = {
    /** Only members valid on this day. */
    asOf?: InputMaybe<Scalars['DateTime']['input']>;
    /** Substring of the member's name, or its exact id. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SalesSliceMemberPage = {
    items: Array<SalesSliceMember>;
    totalItems: Scalars['Int']['output'];
};

/** A dated product rule of a product set; validTo is the first day it no longer applies. */
export type SalesSliceRule = {
    exclude: Scalars['Boolean']['output'];
    filter: TerritoryProductRuleFilter;
    id: Scalars['ID']['output'];
    setId: Scalars['ID']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Scalars['String']['output'];
    validTo: Maybe<Scalars['String']['output']>;
};

/** Rules change on the first day of a month; earliestStart null = the first definition may start in any month. */
export type SalesSliceRuleDates = {
    defaultStart: Scalars['String']['output'];
    earliestStart: Maybe<Scalars['String']['output']>;
};

export type SalesSliceRulePreview = {
    effectiveDate: Scalars['String']['output'];
    /** Products the draft rules match from the effective date on, counted up to productsCap plus one. */
    matchedProducts: Scalars['Int']['output'];
    productsCap: Scalars['Int']['output'];
};

/** A named slice defined centrally: dated members of one dimension, or for the product dimension dated product rules. */
export type SalesSliceSet = {
    /** Members valid today. */
    activeMemberCount: Scalars['Int']['output'];
    /** Product rules valid today (product sets only). */
    activeRuleCount: Scalars['Int']['output'];
    /** The latest approval request of the set. */
    approval: Maybe<SalesSliceSetApproval>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    dimension: SalesSliceDimension;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    /** draft or approved; only an approved set can be a KPI filter. */
    status: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type SalesSliceSetApproval = {
    comment: Maybe<Scalars['String']['output']>;
    decidedAt: Maybe<Scalars['DateTime']['output']>;
    number: Scalars['String']['output'];
    /** pending, approved, rejected, returned or stale. */
    status: Scalars['String']['output'];
};

export type SalesSliceSetListOptions = {
    dimension?: InputMaybe<SalesSliceDimension>;
    /** Substring of the name or the code. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SalesSliceSetPage = {
    items: Array<SalesSliceSet>;
    totalItems: Scalars['Int']['output'];
};

export type SalesSliceSubjectOption = {
    name: Scalars['String']['output'];
    subjectId: Scalars['String']['output'];
};

export type SavedTableView = {
    createdAt: Scalars['DateTime']['output'];
    filters: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    isDefault: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    pageKey: Scalars['String']['output'];
    scope: SavedTableViewScope;
    visibleColumns: Array<Scalars['String']['output']>;
};

export type SavedTableViewScope = 'PERSONAL' | 'SHARED';

export type ScheduledTask = {
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    id: Scalars['String']['output'];
    isRunning: Scalars['Boolean']['output'];
    lastExecutedAt: Maybe<Scalars['DateTime']['output']>;
    lastResult: Maybe<Scalars['JSON']['output']>;
    nextExecutionAt: Maybe<Scalars['DateTime']['output']>;
    schedule: Scalars['String']['output'];
    scheduleDescription: Scalars['String']['output'];
};

/** Products matched by an article, part number, manufacturer code, cross reference or code prefix, disjoint and excluded from the full-text items. */
export type SearchCodeMatches = {
    items: Array<SearchResult>;
    total: Scalars['Int']['output'];
};

export type SearchInput = {
    collectionId?: InputMaybe<Scalars['ID']['input']>;
    collectionIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    collectionSlug?: InputMaybe<Scalars['String']['input']>;
    collectionSlugs?: InputMaybe<Array<Scalars['String']['input']>>;
    facetValueFilters?: InputMaybe<Array<FacetValueFilterInput>>;
    groupByProduct?: InputMaybe<Scalars['Boolean']['input']>;
    groupBySKU?: InputMaybe<Scalars['Boolean']['input']>;
    inStock?: InputMaybe<Scalars['Boolean']['input']>;
    priceRange?: InputMaybe<PriceRangeInput>;
    priceRangeWithTax?: InputMaybe<PriceRangeInput>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<SearchResultSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
    term?: InputMaybe<Scalars['String']['input']>;
};

export type SearchReindexResponse = {
    success: Scalars['Boolean']['output'];
};

export type SearchResponse = {
    collections: Array<CollectionResult>;
    crossMatches: Maybe<SearchCodeMatches>;
    facetValues: Array<FacetValueResult>;
    items: Array<SearchResult>;
    manufacturerCodeMatches: Maybe<SearchCodeMatches>;
    partNumberMatches: Maybe<SearchCodeMatches>;
    prefixMatches: Maybe<SearchCodeMatches>;
    prices: SearchResponsePriceData;
    skuMatches: Maybe<SearchCodeMatches>;
    totalItems: Scalars['Int']['output'];
};

export type SearchResponsePriceData = {
    buckets: Array<PriceRangeBucket>;
    bucketsWithTax: Array<PriceRangeBucket>;
    range: PriceRange;
    rangeWithTax: PriceRange;
};

export type SearchResult = {
    /** False when the variant has no organization (seller of record) and cannot be ordered. */
    availableForOrder: Scalars['Boolean']['output'];
    /** An array of ids of the Channels in which this result appears */
    channelIds: Array<Scalars['ID']['output']>;
    /** An array of ids of the Collections in which this result appears */
    collectionIds: Array<Scalars['ID']['output']>;
    currencyCode: CurrencyCode;
    /** @deprecated Use customProductMappings or customProductVariantMappings */
    customMappings: CustomProductMappings;
    customProductMappings: CustomProductMappings;
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    facetIds: Array<Scalars['ID']['output']>;
    facetValueIds: Array<Scalars['ID']['output']>;
    inStock: Maybe<Scalars['Boolean']['output']>;
    price: SearchResultPrice;
    priceWithTax: SearchResultPrice;
    productAsset: Maybe<SearchResultAsset>;
    productId: Scalars['ID']['output'];
    productName: Scalars['String']['output'];
    productVariantAsset: Maybe<SearchResultAsset>;
    productVariantId: Scalars['ID']['output'];
    productVariantName: Scalars['String']['output'];
    /** A relevance score for the result. Differs between database implementations */
    score: Scalars['Float']['output'];
    sku: Scalars['String']['output'];
    slug: Scalars['String']['output'];
};

export type SearchResultAsset = {
    focalPoint: Maybe<Coordinate>;
    id: Scalars['ID']['output'];
    preview: Scalars['String']['output'];
};

/** The price of a search result product, either as a range or as a single price */
export type SearchResultPrice = PriceRange | SinglePrice;

export type SearchResultSortParameter = {
    name?: InputMaybe<SortOrder>;
    price?: InputMaybe<SortOrder>;
};

export type Seller = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type SellerFilterParameter = {
    _and?: InputMaybe<Array<SellerFilterParameter>>;
    _or?: InputMaybe<Array<SellerFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type SellerList = PaginatedList & {
    items: Array<Seller>;
    totalItems: Scalars['Int']['output'];
};

export type SellerListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<SellerFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<SellerSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SellerSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ServerConfig = {
    /**
     * This field is deprecated in v2.2 in favor of the entityCustomFields field,
     * which allows custom fields to be defined on user-supplies entities.
     */
    customFieldConfig: CustomFields;
    entityCustomFields: Array<EntityCustomFields>;
    moneyStrategyPrecision: Scalars['Int']['output'];
    orderProcess: Array<OrderProcessState>;
    permissions: Array<PermissionDefinition>;
    permittedAssetTypes: Array<Scalars['String']['output']>;
};

export type SessionSummary = {
    createdAt: Scalars['DateTime']['output'];
    current: Scalars['Boolean']['output'];
    deviceLabel: Scalars['String']['output'];
    expires: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    userAgent: Maybe<Scalars['String']['output']>;
};

export type SetCustomerForDraftOrderResult = EmailAddressConflictError | Order;

export type SetOrderCustomerInput = {
    customerId: Scalars['ID']['input'];
    note?: InputMaybe<Scalars['String']['input']>;
    orderId: Scalars['ID']['input'];
};

export type SetOrderShippingMethodResult =
    | IneligibleShippingMethodError
    | NoActiveOrderError
    | Order
    | OrderModificationError;

export type SetSettingsStoreValueResult = {
    error: Maybe<Scalars['String']['output']>;
    key: Scalars['String']['output'];
    result: Scalars['Boolean']['output'];
};

export type SettingsStoreFieldDefinition = {
    currentValue: Maybe<Scalars['JSON']['output']>;
    key: Scalars['String']['output'];
    readonly: Scalars['Boolean']['output'];
    scopeType: SettingsStoreScopeType;
};

export type SettingsStoreInput = {
    key: Scalars['String']['input'];
    value: Scalars['JSON']['input'];
};

export type SettingsStoreScopeType = 'CHANNEL' | 'CUSTOM' | 'GLOBAL' | 'USER' | 'USER_AND_CHANNEL';

/** Returned if the Payment settlement fails */
export type SettlePaymentError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    paymentErrorMessage: Scalars['String']['output'];
};

export type SettlePaymentResult =
    | OrderStateTransitionError
    | Payment
    | PaymentStateTransitionError
    | SettlePaymentError;

export type SettleRefundInput = {
    id: Scalars['ID']['input'];
    transactionId: Scalars['String']['input'];
};

export type SettleRefundResult = Refund | RefundStateTransitionError;

export type SettlementDocumentTypeInfo = {
    category: Maybe<Scalars['String']['output']>;
    documentType: Scalars['String']['output'];
    label: Scalars['String']['output'];
    /** Whether the type's amounts count toward customer turnover (sales, sales corrections, returns). */
    movesTurnover: Scalars['Boolean']['output'];
};

/** Filtered on the server inside the caller's visible set; field names are a fixed whitelist. */
export type SettlementFilterParameter = {
    _and?: InputMaybe<Array<SettlementFilterParameter>>;
    _or?: InputMaybe<Array<SettlementFilterParameter>>;
    amount?: InputMaybe<NumberOperators>;
    contract?: InputMaybe<StringOperators>;
    contractId?: InputMaybe<StringOperators>;
    counterpartyId?: InputMaybe<IdOperators>;
    customer?: InputMaybe<GroupStringOperators>;
    customerInn?: InputMaybe<StringOperators>;
    date?: InputMaybe<DateOperators>;
    documentType?: InputMaybe<StringOperators>;
    number?: InputMaybe<StringOperators>;
    orderCode?: InputMaybe<StringOperators>;
    organization?: InputMaybe<StringOperators>;
    organizationId?: InputMaybe<StringOperators>;
    proformaInvoiceNumber?: InputMaybe<StringOperators>;
    /** Document type label. */
    typeLabel?: InputMaybe<StringOperators>;
};

/** One signed effect of an ERP document on a customer's settlement (positive increases the customer's debt). */
export type SettlementListItem = {
    amount: Scalars['Money']['output'];
    category: Scalars['String']['output'];
    contractId: Maybe<Scalars['String']['output']>;
    contractName: Maybe<Scalars['String']['output']>;
    counterpartyId: Maybe<Scalars['ID']['output']>;
    counterpartyShortName: Maybe<Scalars['String']['output']>;
    currencyCode: Scalars['String']['output'];
    date: Scalars['DateTime']['output'];
    documentType: Scalars['String']['output'];
    documentTypeLabel: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    /** Local orders the document refers to, when the soft link resolves. */
    orderCodes: Array<Scalars['String']['output']>;
    organizationId: Scalars['String']['output'];
    organizationName: Maybe<Scalars['String']['output']>;
    /** The proforma invoice that was issued for this sales invoice, if any. */
    proformaInvoiceNumber: Maybe<Scalars['String']['output']>;
};

export type SettlementListOptions = {
    /** Exact document type code (the chips); the filter below narrows further. */
    documentType?: InputMaybe<Scalars['String']['input']>;
    filter?: InputMaybe<SettlementFilterParameter>;
    /** Substring match against the document number, the customer name and INN, and the order codes. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<SettlementSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type SettlementListPage = {
    items: Array<SettlementListItem>;
    totalItems: Scalars['Int']['output'];
};

export type SettlementSortParameter = {
    amount?: InputMaybe<SortOrder>;
    customer?: InputMaybe<SortOrder>;
    date?: InputMaybe<SortOrder>;
    number?: InputMaybe<SortOrder>;
    typeLabel?: InputMaybe<SortOrder>;
};

export type SettlementTypeCount = {
    count: Scalars['Int']['output'];
    documentType: Scalars['String']['output'];
    label: Scalars['String']['output'];
};

export type ShippingLine = {
    customFields: Maybe<Scalars['JSON']['output']>;
    discountedPrice: Scalars['Money']['output'];
    discountedPriceWithTax: Scalars['Money']['output'];
    discounts: Array<Discount>;
    id: Scalars['ID']['output'];
    price: Scalars['Money']['output'];
    priceWithTax: Scalars['Money']['output'];
    shippingMethod: ShippingMethod;
};

export type ShippingMethod = Node & {
    calculator: ConfigurableOperation;
    checker: ConfigurableOperation;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    fulfillmentHandlerCode: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    translations: Array<ShippingMethodTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type ShippingMethodFilterParameter = {
    _and?: InputMaybe<Array<ShippingMethodFilterParameter>>;
    _or?: InputMaybe<Array<ShippingMethodFilterParameter>>;
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    fulfillmentHandlerCode?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ShippingMethodList = PaginatedList & {
    items: Array<ShippingMethod>;
    totalItems: Scalars['Int']['output'];
};

export type ShippingMethodListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ShippingMethodFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ShippingMethodSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ShippingMethodQuote = {
    code: Scalars['String']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    /** Any optional metadata returned by the ShippingCalculator in the ShippingCalculationResult */
    metadata: Maybe<Scalars['JSON']['output']>;
    name: Scalars['String']['output'];
    price: Scalars['Money']['output'];
    priceWithTax: Scalars['Money']['output'];
};

export type ShippingMethodSortParameter = {
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    fulfillmentHandlerCode?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ShippingMethodTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ShippingMethodTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type SignInCaptchaRequirement = {
    required: Scalars['Boolean']['output'];
    scriptUrl: Maybe<Scalars['String']['output']>;
    siteKey: Maybe<Scalars['String']['output']>;
    widgetGlobal: Maybe<Scalars['String']['output']>;
};

export type SignInSettings = {
    newDeviceEmail: Scalars['Boolean']['output'];
};

/** The price value where the result has a single price */
export type SinglePrice = {
    value: Scalars['Money']['output'];
};

export type SlugForEntityInput = {
    entityId?: InputMaybe<Scalars['ID']['input']>;
    entityName: Scalars['String']['input'];
    fieldName: Scalars['String']['input'];
    inputValue: Scalars['String']['input'];
};

export type SortOrder = 'ASC' | 'DESC';

export type StartTwoFactorEnrolmentResult = TwoFactorEnrolment | TwoFactorError;

export type StartTwoFactorSignInResult = TwoFactorChallenge | TwoFactorError;

export type StockAdjustment = Node &
    StockMovement & {
        createdAt: Scalars['DateTime']['output'];
        customFields: Maybe<Scalars['JSON']['output']>;
        id: Scalars['ID']['output'];
        productVariant: ProductVariant;
        quantity: Scalars['Int']['output'];
        type: StockMovementType;
        updatedAt: Scalars['DateTime']['output'];
    };

export type StockLevel = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<StockLevelCustomFields>;
    id: Scalars['ID']['output'];
    stockAllocated: Scalars['Int']['output'];
    stockLocation: StockLocation;
    stockLocationId: Scalars['ID']['output'];
    stockOnHand: Scalars['Int']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type StockLevelCustomFields = {
    erpAvailableQuantity: Maybe<Scalars['Int']['output']>;
};

export type StockLevelInput = {
    stockLocationId: Scalars['ID']['input'];
    stockOnHand: Scalars['Int']['input'];
};

export type StockLocation = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<StockLocationCustomFields>;
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type StockLocationCustomFields = {
    warehouseErpId: Maybe<Scalars['String']['output']>;
};

export type StockLocationFilterParameter = {
    _and?: InputMaybe<Array<StockLocationFilterParameter>>;
    _or?: InputMaybe<Array<StockLocationFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    warehouseErpId?: InputMaybe<StringOperators>;
};

export type StockLocationList = PaginatedList & {
    items: Array<StockLocation>;
    totalItems: Scalars['Int']['output'];
};

export type StockLocationListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<StockLocationFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<StockLocationSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type StockLocationSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    warehouseErpId?: InputMaybe<SortOrder>;
};

export type StockMovement = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    productVariant: ProductVariant;
    quantity: Scalars['Int']['output'];
    type: StockMovementType;
    updatedAt: Scalars['DateTime']['output'];
};

export type StockMovementItem =
    | Allocation
    | Cancellation
    | Release
    | Return
    | Sale
    | StockAdjustment;

export type StockMovementList = {
    items: Array<StockMovementItem>;
    totalItems: Scalars['Int']['output'];
};

export type StockMovementListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    type?: InputMaybe<StockMovementType>;
};

export type StockMovementType =
    | 'ADJUSTMENT'
    | 'ALLOCATION'
    | 'CANCELLATION'
    | 'RELEASE'
    | 'RETURN'
    | 'SALE';

export type StringCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    length: Maybe<Scalars['Int']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    options: Maybe<Array<StringFieldOption>>;
    pattern: Maybe<Scalars['String']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type StringFieldOption = {
    label: Maybe<Array<LocalizedString>>;
    value: Scalars['String']['output'];
};

/** Operators for filtering on a list of String fields */
export type StringListOperators = {
    inList: Scalars['String']['input'];
};

/** Operators for filtering on a String field */
export type StringOperators = {
    contains?: InputMaybe<Scalars['String']['input']>;
    eq?: InputMaybe<Scalars['String']['input']>;
    in?: InputMaybe<Array<Scalars['String']['input']>>;
    isNull?: InputMaybe<Scalars['Boolean']['input']>;
    notContains?: InputMaybe<Scalars['String']['input']>;
    notEq?: InputMaybe<Scalars['String']['input']>;
    notIn?: InputMaybe<Array<Scalars['String']['input']>>;
    regex?: InputMaybe<Scalars['String']['input']>;
};

export type StringStructFieldConfig = StructField & {
    description: Maybe<Array<LocalizedString>>;
    label: Maybe<Array<LocalizedString>>;
    length: Maybe<Scalars['Int']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    options: Maybe<Array<StringFieldOption>>;
    pattern: Maybe<Scalars['String']['output']>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type StructCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    fields: Array<StructFieldConfig>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type StructField = {
    description: Maybe<Array<LocalizedString>>;
    label: Maybe<Array<LocalizedString>>;
    list: Maybe<Scalars['Boolean']['output']>;
    name: Scalars['String']['output'];
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type StructFieldConfig =
    | BooleanStructFieldConfig
    | DateTimeStructFieldConfig
    | FloatStructFieldConfig
    | IntStructFieldConfig
    | StringStructFieldConfig
    | TextStructFieldConfig;

export type Subscription = {
    /** Fires for the connected administrator's own notifications, plus every broadcast-to-all-administrators notification this administrator has permission to see. */
    notificationReceived: Notification;
};

/** Indicates that an operation succeeded, where we do not want to return any more specific information. */
export type Success = {
    success: Scalars['Boolean']['output'];
};

export type Surcharge = Node & {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    price: Scalars['Money']['output'];
    priceWithTax: Scalars['Money']['output'];
    sku: Maybe<Scalars['String']['output']>;
    taxLines: Array<TaxLine>;
    taxRate: Scalars['Float']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type SurchargeInput = {
    description: Scalars['String']['input'];
    price: Scalars['Money']['input'];
    priceIncludesTax: Scalars['Boolean']['input'];
    sku?: InputMaybe<Scalars['String']['input']>;
    taxDescription?: InputMaybe<Scalars['String']['input']>;
    taxRate?: InputMaybe<Scalars['Float']['input']>;
};

export type SystemHealthCheckItem = {
    detail: Maybe<Scalars['String']['output']>;
    id: Scalars['String']['output'];
    label: Scalars['String']['output'];
    ok: Scalars['Boolean']['output'];
};

export type Tag = Node & {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    updatedAt: Scalars['DateTime']['output'];
    value: Scalars['String']['output'];
};

export type TagFilterParameter = {
    _and?: InputMaybe<Array<TagFilterParameter>>;
    _or?: InputMaybe<Array<TagFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    value?: InputMaybe<StringOperators>;
};

export type TagList = PaginatedList & {
    items: Array<Tag>;
    totalItems: Scalars['Int']['output'];
};

export type TagListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<TagFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<TagSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TagSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    value?: InputMaybe<SortOrder>;
};

export type TaxCategory = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<TaxCategoryCustomFields>;
    id: Scalars['ID']['output'];
    isDefault: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type TaxCategoryCustomFields = {
    erpVatCode: Maybe<Scalars['String']['output']>;
};

export type TaxCategoryFilterParameter = {
    _and?: InputMaybe<Array<TaxCategoryFilterParameter>>;
    _or?: InputMaybe<Array<TaxCategoryFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    erpVatCode?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    isDefault?: InputMaybe<BooleanOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type TaxCategoryList = PaginatedList & {
    items: Array<TaxCategory>;
    totalItems: Scalars['Int']['output'];
};

export type TaxCategoryListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<TaxCategoryFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<TaxCategorySortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TaxCategorySortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    erpVatCode?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type TaxLine = {
    description: Scalars['String']['output'];
    taxRate: Scalars['Float']['output'];
};

export type TaxRate = Node & {
    category: TaxCategory;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    customerGroup: Maybe<CustomerGroup>;
    enabled: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
    value: Scalars['Float']['output'];
    zone: Zone;
};

export type TaxRateFilterParameter = {
    _and?: InputMaybe<Array<TaxRateFilterParameter>>;
    _or?: InputMaybe<Array<TaxRateFilterParameter>>;
    categoryId?: InputMaybe<IdOperators>;
    createdAt?: InputMaybe<DateOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    id?: InputMaybe<IdOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    value?: InputMaybe<NumberOperators>;
    zoneId?: InputMaybe<IdOperators>;
};

export type TaxRateList = PaginatedList & {
    items: Array<TaxRate>;
    totalItems: Scalars['Int']['output'];
};

export type TaxRateListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<TaxRateFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<TaxRateSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TaxRateSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    value?: InputMaybe<SortOrder>;
};

export type TeamDirectoryFilter = {
    branchIds?: InputMaybe<Array<Scalars['String']['input']>>;
    /** The empty string stands for members without a department, branch or role. */
    departmentIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeBranchIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeDepartmentIds?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeRoleCodes?: InputMaybe<Array<Scalars['String']['input']>>;
    excludeStatuses?: InputMaybe<Array<TeamDirectoryStatus>>;
    roleCodes?: InputMaybe<Array<Scalars['String']['input']>>;
    statuses?: InputMaybe<Array<TeamDirectoryStatus>>;
};

export type TeamDirectoryListOptions = {
    filter?: InputMaybe<TeamDirectoryFilter>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TeamDirectoryMember = {
    active: Scalars['Boolean']['output'];
    branchId: Maybe<Scalars['String']['output']>;
    departmentId: Maybe<Scalars['String']['output']>;
    departmentName: Maybe<Scalars['String']['output']>;
    erpId: Maybe<Scalars['String']['output']>;
    firstName: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    lastName: Maybe<Scalars['String']['output']>;
    position: Maybe<Scalars['String']['output']>;
    positionId: Maybe<Scalars['String']['output']>;
    roleCodes: Array<Scalars['String']['output']>;
};

export type TeamDirectoryMemberList = {
    items: Array<TeamDirectoryMember>;
    totalItems: Scalars['Int']['output'];
};

export type TeamDirectoryStatus = 'active' | 'inactive' | 'unassigned';

export type TeamMember = {
    emailAddress: Scalars['String']['output'];
    firstName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    lastName: Scalars['String']['output'];
    roleCodes: Array<Scalars['String']['output']>;
};

/** Dates are calendar days YYYY-MM-DD; a record is valid from validFrom up to, not including, validTo. */
export type Territory = {
    canEdit: Scalars['Boolean']['output'];
    channelId: Scalars['ID']['output'];
    channelName: Scalars['String']['output'];
    currentAssigneeId: Maybe<Scalars['ID']['output']>;
    currentAssigneeName: Maybe<Scalars['String']['output']>;
    currentMemberCount: Scalars['Int']['output'];
    departmentErpId: Scalars['String']['output'];
    headAdministratorId: Scalars['ID']['output'];
    /** Empty when the administrator no longer exists. */
    headName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    status: Scalars['String']['output'];
    /** primary or product; set at creation. */
    type: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type TerritoryAssignee = {
    administratorId: Scalars['ID']['output'];
    administratorName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    territoryId: Scalars['ID']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Scalars['String']['output'];
    validTo: Maybe<Scalars['String']['output']>;
};

export type TerritoryAssigneeCandidate = {
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

export type TerritoryBrand = {
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

/** A group and channel the coverage control watches. */
export type TerritoryControl = {
    channelId: Scalars['ID']['output'];
    channelName: Scalars['String']['output'];
    groupErpId: Scalars['String']['output'];
    groupName: Scalars['String']['output'];
};

/** One card of the coverage view: active counterparties of a watched group in a channel. */
export type TerritoryCoverageCard = {
    channelId: Scalars['ID']['output'];
    channelName: Scalars['String']['output'];
    groupErpId: Scalars['String']['output'];
    groupName: Scalars['String']['output'];
    total: Scalars['Int']['output'];
    withTerritory: Scalars['Int']['output'];
    withoutTerritory: Scalars['Int']['output'];
};

export type TerritoryFillConflict = {
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    otherTerritories: Scalars['Int']['output'];
    /** One of the territories that hold the overlapping products. */
    otherTerritoryName: Scalars['String']['output'];
    products: Scalars['Int']['output'];
};

/** The standard counterparty list conditions, applied on top of the caller's visibility. */
export type TerritoryFillCriteriaInput = {
    filter?: InputMaybe<CounterpartyFilterParameter>;
    /** Only customers of the caller and the subordinates at any depth */
    myTeam?: InputMaybe<Scalars['Boolean']['input']>;
    readiness?: InputMaybe<Scalars['String']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
};

export type TerritoryFillPreview = {
    addableCount: Scalars['Int']['output'];
    /** Matches a product territory cannot take because of a product overlap. */
    conflictCount: Scalars['Int']['output'];
    /** The first of them by name, as many as the preview page. */
    conflicts: Array<TerritoryFillConflict>;
    /** The day the members would start. */
    effectiveDate: Scalars['String']['output'];
    /** The most one confirm adds; a larger set is filled by repeating the preview and the confirm. */
    fillCeiling: Scalars['Int']['output'];
    items: Array<TerritoryFillPreviewItem>;
    takenCount: Scalars['Int']['output'];
    totalMatching: Scalars['Int']['output'];
};

export type TerritoryFillPreviewItem = {
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    /** Another product territory holds products of this territory's range for it: skipped on confirm. */
    productConflict: Scalars['Boolean']['output'];
    /** Already in a territory of the channel: skipped on confirm. */
    takenInChannel: Scalars['Boolean']['output'];
};

export type TerritoryFilterParameter = {
    _and?: InputMaybe<Array<TerritoryFilterParameter>>;
    _or?: InputMaybe<Array<TerritoryFilterParameter>>;
    assigneeId?: InputMaybe<StringOperators>;
    channelId?: InputMaybe<StringOperators>;
    channelName?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    departmentErpId?: InputMaybe<StringOperators>;
    headId?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    status?: InputMaybe<StringOperators>;
    type?: InputMaybe<StringOperators>;
};

export type TerritoryFilterPeople = {
    assignees: Array<TerritoryAssigneeCandidate>;
    heads: Array<TerritoryAssigneeCandidate>;
};

export type TerritoryList = {
    items: Array<Territory>;
    totalItems: Scalars['Int']['output'];
};

export type TerritoryListOptions = {
    filter?: InputMaybe<TerritoryFilterParameter>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<TerritorySortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TerritoryMember = {
    counterpartyErpId: Scalars['String']['output'];
    counterpartyId: Scalars['ID']['output'];
    counterpartyName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    territoryId: Scalars['ID']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Scalars['String']['output'];
    validTo: Maybe<Scalars['String']['output']>;
};

export type TerritoryMemberList = {
    items: Array<TerritoryMember>;
    totalItems: Scalars['Int']['output'];
};

export type TerritoryMemberListOptions = {
    /** Members valid on this day; without it the current ones. */
    asOf?: InputMaybe<Scalars['String']['input']>;
    includeClosed?: InputMaybe<Scalars['Boolean']['input']>;
    /** Substring of the counterparty name, ERP id or tax number. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TerritoryOutsidePlanCustomer = {
    channelId: Scalars['ID']['output'];
    channelName: Scalars['String']['output'];
    counterpartyId: Scalars['ID']['output'];
    counterpartyName: Scalars['String']['output'];
    /** Null for primary territories. */
    outsidePairs: Maybe<Scalars['Int']['output']>;
    /** ISO date the current membership started. */
    since: Maybe<Scalars['String']['output']>;
    territoryId: Scalars['ID']['output'];
    territoryName: Scalars['String']['output'];
};

export type TerritoryOutsidePlanCustomerFilterParameter = {
    _and?: InputMaybe<Array<TerritoryOutsidePlanCustomerFilterParameter>>;
    _or?: InputMaybe<Array<TerritoryOutsidePlanCustomerFilterParameter>>;
    channelId?: InputMaybe<StringOperators>;
    counterpartyName?: InputMaybe<StringOperators>;
    outsidePairs?: InputMaybe<NumberOperators>;
    since?: InputMaybe<DateOperators>;
    territoryName?: InputMaybe<StringOperators>;
};

export type TerritoryOutsidePlanCustomerList = {
    items: Array<TerritoryOutsidePlanCustomer>;
    totalItems: Scalars['Int']['output'];
};

export type TerritoryOutsidePlanCustomerListOptions = {
    filter?: InputMaybe<TerritoryOutsidePlanCustomerFilterParameter>;
    /** Substring match against the customer name and ERP id. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<TerritoryOutsidePlanCustomerSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TerritoryOutsidePlanCustomerSortParameter = {
    counterpartyName?: InputMaybe<SortOrder>;
    outsidePairs?: InputMaybe<SortOrder>;
    since?: InputMaybe<SortOrder>;
    territoryName?: InputMaybe<SortOrder>;
};

export type TerritoryOutsidePlanProduct = {
    brandName: Maybe<Scalars['String']['output']>;
    code: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

export type TerritoryOutsidePlanProductList = {
    items: Array<TerritoryOutsidePlanProduct>;
    totalItems: Scalars['Int']['output'];
};

/** What is outside the approved plans covering today, over the visible active territories of one type. */
export type TerritoryPlanCoverage = {
    /** Territories whose plan of today was cancelled and has no approved version since. */
    cancelled: Scalars['Int']['output'];
    /** Territories with no approved plan covering today. */
    noPlan: Scalars['Int']['output'];
    /** Primary: current members absent from the approved composition. Product: customers with a pair outside it. */
    outsideCustomers: Scalars['Int']['output'];
    /** Product territories: current (customer, product) pairs absent from the frozen rows; 0 for primary. */
    outsidePairs: Scalars['Float']['output'];
    planned: Scalars['Int']['output'];
    territories: Scalars['Int']['output'];
    /** Territories with at least one customer outside the plan. */
    territoriesOutside: Scalars['Int']['output'];
    /** Territories with current members and no current assignee. */
    withoutAssignee: Scalars['Int']['output'];
};

export type TerritoryPlanState = {
    /** assigned or none. */
    assignee: Scalars['String']['output'];
    channelId: Scalars['ID']['output'];
    channelName: Scalars['String']['output'];
    members: Scalars['Int']['output'];
    /** Null unless planned. */
    outsideCustomers: Maybe<Scalars['Int']['output']>;
    outsidePairs: Maybe<Scalars['Int']['output']>;
    /** planned, noPlan or cancelled. */
    planState: Scalars['String']['output'];
    territoryId: Scalars['ID']['output'];
    territoryName: Scalars['String']['output'];
};

export type TerritoryPlanStateFilterParameter = {
    _and?: InputMaybe<Array<TerritoryPlanStateFilterParameter>>;
    _or?: InputMaybe<Array<TerritoryPlanStateFilterParameter>>;
    assignee?: InputMaybe<StringOperators>;
    channelId?: InputMaybe<StringOperators>;
    members?: InputMaybe<NumberOperators>;
    outsideCustomers?: InputMaybe<NumberOperators>;
    outsidePairs?: InputMaybe<NumberOperators>;
    planState?: InputMaybe<StringOperators>;
    territoryName?: InputMaybe<StringOperators>;
};

export type TerritoryPlanStateList = {
    items: Array<TerritoryPlanState>;
    totalItems: Scalars['Int']['output'];
};

export type TerritoryPlanStateListOptions = {
    filter?: InputMaybe<TerritoryPlanStateFilterParameter>;
    /** Substring match against the territory name. */
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<TerritoryPlanStateSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TerritoryPlanStateSortParameter = {
    members?: InputMaybe<SortOrder>;
    outsideCustomers?: InputMaybe<SortOrder>;
    outsidePairs?: InputMaybe<SortOrder>;
    territoryName?: InputMaybe<SortOrder>;
};

/** Where one counterparty would hold products already held by another product territory. */
export type TerritoryProductConflict = {
    counterpartyErpId: Scalars['String']['output'];
    counterpartyId: Scalars['ID']['output'];
    /** First and last day of the overlap, the last one empty when open. */
    from: Scalars['String']['output'];
    otherTerritoryId: Scalars['ID']['output'];
    otherTerritoryName: Scalars['String']['output'];
    products: Scalars['Int']['output'];
    to: Maybe<Scalars['String']['output']>;
};

export type TerritoryProductConflictList = {
    items: Array<TerritoryProductConflict>;
    totalItems: Scalars['Int']['output'];
};

/** Product coverage of the controlled counterparties; a pair is counterparty x channel x active product. */
export type TerritoryProductCoverage = {
    activeProducts: Scalars['Int']['output'];
    controlledCounterparties: Scalars['Int']['output'];
    /** Null when there are no pairs. */
    coverageShare: Maybe<Scalars['Float']['output']>;
    openGain: Scalars['Int']['output'];
    openLost: Scalars['Int']['output'];
    openOverLimit: Scalars['Int']['output'];
    openOverlap: Scalars['Int']['output'];
    pairs: Scalars['Float']['output'];
    /** Pairs with a product territory, or with a primary territory when no product territory holds the product. */
    pairsWithOneTerritory: Scalars['Float']['output'];
    pairsWithoutTerritory: Scalars['Float']['output'];
    productTerritories: Scalars['Int']['output'];
};

export type TerritoryProductList = {
    items: Array<TerritoryProductListItem>;
    totalItems: Scalars['Int']['output'];
};

export type TerritoryProductListItem = {
    brandName: Maybe<Scalars['String']['output']>;
    code: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

export type TerritoryProductRule = {
    exclude: Scalars['Boolean']['output'];
    filter: TerritoryProductRuleFilter;
    id: Scalars['ID']['output'];
    territoryId: Scalars['ID']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Scalars['String']['output'];
    validTo: Maybe<Scalars['String']['output']>;
};

/** A bounded product filter: every given condition must hold; the lists are OR inside, the properties are ANDed. */
export type TerritoryProductRuleFilter = {
    /** Typed characteristic conditions: several on one key are ORed, different keys ANDed. */
    characteristics: Maybe<Array<TerritoryTypedCharacteristic>>;
    /** Collection ids; a collection already holds the products of its subtree. */
    collectionIds: Maybe<Array<Scalars['ID']['output']>>;
    /** Manufacturer ids (the brand). */
    manufacturerIds: Maybe<Array<Scalars['ID']['output']>>;
    /** Case-insensitive part of the product name, at least 3 characters. */
    namePart: Maybe<Scalars['String']['output']>;
    productIds: Maybe<Array<Scalars['ID']['output']>>;
    /** One list per property: facet value ids, OR inside a list, AND between lists. */
    properties: Maybe<Array<Array<Scalars['ID']['output']>>>;
};

export type TerritoryProductRuleFilterInput = {
    characteristics?: InputMaybe<Array<TerritoryTypedCharacteristicInput>>;
    collectionIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    manufacturerIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    namePart?: InputMaybe<Scalars['String']['input']>;
    productIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    properties?: InputMaybe<Array<Array<Scalars['ID']['input']>>>;
};

export type TerritoryProductRuleInput = {
    /** An excluding rule removes its products from the included ones. */
    exclude: Scalars['Boolean']['input'];
    filter: TerritoryProductRuleFilterInput;
    /** Optional end day; open by default. */
    validTo?: InputMaybe<Scalars['String']['input']>;
};

export type TerritoryProductRulesPreview = {
    conflictCount: Scalars['Int']['output'];
    conflicts: Array<TerritoryProductConflict>;
    /** The day the rules would start: the next plan period. */
    effectiveDate: Scalars['String']['output'];
    /** Counted up to the limit plus one. */
    effectiveProducts: Scalars['Int']['output'];
    overPairsLimit: Scalars['Boolean']['output'];
    overProductsLimit: Scalars['Boolean']['output'];
    /** Member x product pairs, counted up to the limit plus one. */
    pairs: Scalars['Int']['output'];
    pairsLimit: Scalars['Int']['output'];
    productsLimit: Scalars['Int']['output'];
};

/** The size of the product uniqueness table as the background pass last counted it. */
export type TerritoryProductSize = {
    /** Current and future pairs; only these count toward the per territory limit. */
    countedPairs: Scalars['Int']['output'];
    largestPairs: Scalars['Int']['output'];
    /** The largest territory; null for a caller who does not see every territory. */
    largestTerritoryId: Maybe<Scalars['ID']['output']>;
    largestTerritoryName: Maybe<Scalars['String']['output']>;
    measuredAt: Scalars['DateTime']['output'];
    pairsLimit: Scalars['Int']['output'];
    /** All rows, closed history included. */
    totalRows: Scalars['Int']['output'];
};

/** What stops a product transfer; the code is translated by the client. */
export type TerritoryProductTransferBlocker = {
    code: Scalars['String']['output'];
    count: Scalars['Int']['output'];
};

export type TerritoryProductTransferCustomer = {
    counterpartyId: Scalars['ID']['output'];
    erpId: Scalars['String']['output'];
    hasPrimary: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
};

export type TerritoryProductTransferCustomers = {
    /** The first of them, the ones without a primary territory first. */
    fallback: Array<TerritoryProductTransferCustomer>;
    /** Customers of the source only: the moved products fall back to their primary manager. */
    fallbackCount: Scalars['Int']['output'];
    fallbackWithoutPrimary: Scalars['Int']['output'];
    gainingCount: Scalars['Int']['output'];
    movingCount: Scalars['Int']['output'];
};

export type TerritoryProductTransferInput = {
    fromTerritoryId: Scalars['ID']['input'];
    /** The products of the source range any of these filters matches. */
    selection: Array<TerritoryProductRuleFilterInput>;
    toTerritoryId: Scalars['ID']['input'];
};

export type TerritoryProductTransferPreview = {
    blockers: Array<TerritoryProductTransferBlocker>;
    conflicts: Array<TerritoryProductConflict>;
    customers: TerritoryProductTransferCustomers;
    effectiveDate: Scalars['String']['output'];
    productCount: Scalars['Int']['output'];
    /** The first moved products by name, at most 50. */
    products: Array<TerritoryProductTransferProduct>;
    receivingHeadAdministratorId: Scalars['ID']['output'];
    receivingHeadName: Maybe<Scalars['String']['output']>;
};

export type TerritoryProductTransferProduct = {
    erpId: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

/** A product coverage violation found by the detection run (type: overlap, lost, over_limit or gain; status: open or resolved). */
export type TerritoryProductViolation = {
    counterpartyErpId: Maybe<Scalars['String']['output']>;
    /** The first counterparty of an overlap. */
    counterpartyId: Maybe<Scalars['ID']['output']>;
    counterpartyName: Maybe<Scalars['String']['output']>;
    detectedAt: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    otherTerritoryId: Maybe<Scalars['ID']['output']>;
    otherTerritoryName: Maybe<Scalars['String']['output']>;
    productCount: Scalars['Int']['output'];
    resolvedAt: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
    territoryId: Scalars['ID']['output'];
    territoryName: Scalars['String']['output'];
    type: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type TerritoryProductViolationFilterParameter = {
    _and?: InputMaybe<Array<TerritoryProductViolationFilterParameter>>;
    _or?: InputMaybe<Array<TerritoryProductViolationFilterParameter>>;
    detectedAt?: InputMaybe<DateOperators>;
    status?: InputMaybe<StringOperators>;
    territoryId?: InputMaybe<StringOperators>;
    type?: InputMaybe<StringOperators>;
};

export type TerritoryProductViolationList = {
    items: Array<TerritoryProductViolation>;
    totalItems: Scalars['Int']['output'];
};

export type TerritoryProductViolationListOptions = {
    filter?: InputMaybe<TerritoryProductViolationFilterParameter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<TerritoryProductViolationSortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type TerritoryProductViolationSortParameter = {
    detectedAt?: InputMaybe<SortOrder>;
    productCount?: InputMaybe<SortOrder>;
    type?: InputMaybe<SortOrder>;
};

/** Products the saved rules of a product territory give from the next plan period but its saved range does not hold. */
export type TerritoryRangeGain = {
    /** Names the exact gained set (products and periods); send it back to apply. Empty over a limit. */
    confirmation: Scalars['String']['output'];
    conflictCount: Scalars['Int']['output'];
    conflicts: Array<TerritoryProductConflict>;
    effectiveDate: Scalars['String']['output'];
    /** One page of the gained products; a search needs 3 characters. */
    items: Array<TerritoryProductListItem>;
    overPairsLimit: Scalars['Boolean']['output'];
    overProductsLimit: Scalars['Boolean']['output'];
    pairsLimit: Scalars['Int']['output'];
    productCount: Scalars['Int']['output'];
    productsLimit: Scalars['Int']['output'];
    totalItems: Scalars['Int']['output'];
};

export type TerritoryRangeGainApplied = {
    effectiveDate: Scalars['String']['output'];
    productCount: Scalars['Int']['output'];
};

export type TerritorySortParameter = {
    channelName?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    status?: InputMaybe<SortOrder>;
};

export type TerritoryTransferCounterparty = {
    counterpartyId: Scalars['ID']['output'];
    erpId: Scalars['String']['output'];
    name: Scalars['String']['output'];
};

export type TerritoryTransferListOptions = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

/** Every move goes to the approvals service; the head of the target territory decides. */
export type TerritoryTransferPreview = {
    /** The day the members would move: the start of the next plan period. */
    effectiveDate: Scalars['String']['output'];
    receivingHeadAdministratorId: Scalars['ID']['output'];
    receivingHeadName: Maybe<Scalars['String']['output']>;
};

export type TerritoryTransferProduct = {
    erpId: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

/** Moves counterparties or a product range between two territories of one channel; the approval id is the external service's id. */
export type TerritoryTransferRequest = {
    /** Product kind: the customers of both territories on the day. */
    affectedCustomerCount: Scalars['Int']['output'];
    approvalId: Maybe<Scalars['String']['output']>;
    /** The card of the approval in the approvals service, once it has an approval id. */
    approvalUrl: Maybe<Scalars['String']['output']>;
    counterparties: Array<TerritoryTransferCounterparty>;
    counterpartyCount: Scalars['Int']['output'];
    createdAt: Scalars['DateTime']['output'];
    effectiveDate: Scalars['String']['output'];
    fromTerritoryId: Scalars['ID']['output'];
    fromTerritoryName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    initiatorAdministratorId: Scalars['ID']['output'];
    /** counterparty or product. */
    kind: Scalars['String']['output'];
    number: Scalars['String']['output'];
    /** Product kind: the size of the moved range. */
    productCount: Scalars['Int']['output'];
    /** Product kind: the moved products shown on the approval card, at most 500. */
    products: Array<TerritoryTransferProduct>;
    reason: Scalars['String']['output'];
    receivingHeadAdministratorId: Maybe<Scalars['ID']['output']>;
    /** draft, submitted, approved, rejected, returned, cancelled or failed. */
    status: Scalars['String']['output'];
    statusReason: Maybe<Scalars['String']['output']>;
    toTerritoryId: Scalars['ID']['output'];
    toTerritoryName: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type TerritoryTransferRequestList = {
    items: Array<TerritoryTransferRequest>;
    totalItems: Scalars['Int']['output'];
};

/** A territory a transfer may go to: only what the picker shows. */
export type TerritoryTransferTarget = {
    departmentName: Maybe<Scalars['String']['output']>;
    headAdministratorId: Scalars['ID']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

export type TerritoryTransferTargetList = {
    items: Array<TerritoryTransferTarget>;
    totalItems: Scalars['Int']['output'];
};

export type TerritoryTransferTargetOptions = {
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    /** primary (default) or product. */
    type?: InputMaybe<Scalars['String']['input']>;
};

/** A typed characteristic condition: text contains, an inclusive number range or a yes/no value. */
export type TerritoryTypedCharacteristic = {
    contains: Maybe<Scalars['String']['output']>;
    key: Scalars['String']['output'];
    kind: Scalars['String']['output'];
    max: Maybe<Scalars['Float']['output']>;
    min: Maybe<Scalars['Float']['output']>;
    value: Maybe<Scalars['Boolean']['output']>;
};

export type TerritoryTypedCharacteristicInput = {
    /** text: case-insensitive part, 1 to 200 characters. */
    contains?: InputMaybe<Scalars['String']['input']>;
    key: Scalars['String']['input'];
    /** text | number | boolean */
    kind: Scalars['String']['input'];
    max?: InputMaybe<Scalars['Float']['input']>;
    /** number: inclusive bounds, at least one. */
    min?: InputMaybe<Scalars['Float']['input']>;
    /** boolean: required. */
    value?: InputMaybe<Scalars['Boolean']['input']>;
};

export type TestEligibleShippingMethodsInput = {
    lines: Array<TestShippingMethodOrderLineInput>;
    shippingAddress: CreateAddressInput;
};

export type TestShippingMethodInput = {
    calculator: ConfigurableOperationInput;
    checker: ConfigurableOperationInput;
    lines: Array<TestShippingMethodOrderLineInput>;
    shippingAddress: CreateAddressInput;
};

export type TestShippingMethodOrderLineInput = {
    productVariantId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type TestShippingMethodQuote = {
    metadata: Maybe<Scalars['JSON']['output']>;
    price: Scalars['Money']['output'];
    priceWithTax: Scalars['Money']['output'];
};

export type TestShippingMethodResult = {
    eligible: Scalars['Boolean']['output'];
    quote: Maybe<TestShippingMethodQuote>;
};

export type TextCustomFieldConfig = CustomField & {
    deprecated: Maybe<Scalars['Boolean']['output']>;
    deprecationReason: Maybe<Scalars['String']['output']>;
    description: Maybe<Array<LocalizedString>>;
    internal: Maybe<Scalars['Boolean']['output']>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable: Maybe<Scalars['Boolean']['output']>;
    readonly: Maybe<Scalars['Boolean']['output']>;
    requiresPermission: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type TextStructFieldConfig = StructField & {
    description: Maybe<Array<LocalizedString>>;
    label: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    type: Scalars['String']['output'];
    ui: Maybe<Scalars['JSON']['output']>;
};

export type TradingPoint = {
    address: Scalars['String']['output'];
    contacts: Array<ContactPerson>;
    customerOwned: Scalars['Boolean']['output'];
    customerStatus: Scalars['String']['output'];
    customerUsable: Scalars['Boolean']['output'];
    defects: Array<Scalars['String']['output']>;
    deliveryComment: Maybe<Scalars['String']['output']>;
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    latitude: Maybe<Scalars['Float']['output']>;
    longitude: Maybe<Scalars['Float']['output']>;
    name: Scalars['String']['output'];
    pendingChange: Maybe<TradingPointChange>;
    servicingBranchId: Maybe<Scalars['String']['output']>;
    workingHours: Maybe<Scalars['String']['output']>;
};

export type TradingPointChange = {
    address: Scalars['String']['output'];
    contactName: Maybe<Scalars['String']['output']>;
    contactPhone: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    latitude: Scalars['Float']['output'];
    longitude: Scalars['Float']['output'];
    name: Scalars['String']['output'];
    status: Scalars['String']['output'];
    tradingPointId: Scalars['ID']['output'];
    workingHours: Maybe<Scalars['String']['output']>;
};

export type TradingPointDetailsInput = {
    address?: InputMaybe<Scalars['String']['input']>;
    contacts?: InputMaybe<Array<ContactPersonInput>>;
    deliveryComment?: InputMaybe<Scalars['String']['input']>;
    latitude?: InputMaybe<Scalars['Float']['input']>;
    longitude?: InputMaybe<Scalars['Float']['input']>;
    name?: InputMaybe<Scalars['String']['input']>;
    servicingBranchId?: InputMaybe<Scalars['String']['input']>;
    workingHours?: InputMaybe<Scalars['String']['input']>;
};

export type TradingPointList = {
    items: Array<TradingPoint>;
    totalItems: Scalars['Int']['output'];
};

export type TradingPointSuggestion = {
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

export type TransitionFulfillmentToStateResult = Fulfillment | FulfillmentStateTransitionError;

export type TransitionOrderToStateResult = Order | OrderStateTransitionError;

export type TransitionPaymentToStateResult = Payment | PaymentStateTransitionError;

export type TwoFactorAuthInput = {
    challenge: Scalars['String']['input'];
    code: Scalars['String']['input'];
};

export type TwoFactorChallenge = {
    challenge: Maybe<Scalars['String']['output']>;
    expiresAt: Maybe<Scalars['DateTime']['output']>;
    stage: TwoFactorStage;
};

export type TwoFactorEnrolment = {
    expiresAt: Scalars['DateTime']['output'];
    otpauthUri: Scalars['String']['output'];
    secret: Scalars['String']['output'];
};

export type TwoFactorError = ErrorResult & {
    errorCode: ErrorCode;
    failure: TwoFactorFailure;
    message: Scalars['String']['output'];
};

export type TwoFactorFailure =
    | 'CHALLENGE_INVALID'
    | 'CODE_REQUIRED'
    | 'ENROLMENT_EXPIRED'
    | 'INVALID_CODE'
    | 'INVALID_CREDENTIALS'
    | 'NOT_ENROLLED'
    | 'PASSWORD_INVALID'
    | 'RECOVERY_LINK_INVALID';

export type TwoFactorRecoveryRequested = {
    maskedEmailAddress: Scalars['String']['output'];
    success: Scalars['Boolean']['output'];
};

export type TwoFactorStage = 'ENROL' | 'NONE' | 'VERIFY';

export type TwoFactorStatus = {
    activatedAt: Maybe<Scalars['DateTime']['output']>;
    enrolled: Scalars['Boolean']['output'];
    method: Maybe<Scalars['String']['output']>;
    pendingEnrolment: Scalars['Boolean']['output'];
    required: Scalars['Boolean']['output'];
};

export type UnassignedCounterparty = {
    /** Days since the counterparty was last in a territory of the channel, or was created. */
    daysWithout: Scalars['Int']['output'];
    erpId: Scalars['String']['output'];
    groupErpId: Maybe<Scalars['String']['output']>;
    groupName: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
};

export type UnassignedCounterpartyFilterParameter = {
    _and?: InputMaybe<Array<UnassignedCounterpartyFilterParameter>>;
    _or?: InputMaybe<Array<UnassignedCounterpartyFilterParameter>>;
    daysWithout?: InputMaybe<NumberOperators>;
    groupName?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
};

export type UnassignedCounterpartyList = {
    items: Array<UnassignedCounterparty>;
    totalItems: Scalars['Int']['output'];
};

export type UnassignedCounterpartyListOptions = {
    filter?: InputMaybe<UnassignedCounterpartyFilterParameter>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    sort?: InputMaybe<UnassignedCounterpartySortParameter>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type UnassignedCounterpartySortParameter = {
    daysWithout?: InputMaybe<SortOrder>;
    groupName?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
};

export type UnsortedAdministrator = {
    departmentId: Maybe<Scalars['String']['output']>;
    emailAddress: Scalars['String']['output'];
    firstName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    lastName: Scalars['String']['output'];
    roleCodes: Array<Scalars['String']['output']>;
};

export type UnsortedAdministratorPage = {
    items: Array<UnsortedAdministrator>;
    totalItems: Scalars['Int']['output'];
};

export type UnsortedCounterpartyPage = {
    items: Array<Counterparty>;
    totalItems: Scalars['Int']['output'];
};

export type UpdateActiveAdministratorInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    emailAddress?: InputMaybe<Scalars['String']['input']>;
    firstName?: InputMaybe<Scalars['String']['input']>;
    lastName?: InputMaybe<Scalars['String']['input']>;
    password?: InputMaybe<Scalars['String']['input']>;
};

/**
 * Input used to update an Address.
 *
 * The countryCode must correspond to a `code` property of a Country that has been defined in the
 * Vendure server. The `code` property is typically a 2-character ISO code such as "GB", "US", "DE" etc.
 * If an invalid code is passed, the mutation will fail.
 */
export type UpdateAddressInput = {
    city?: InputMaybe<Scalars['String']['input']>;
    company?: InputMaybe<Scalars['String']['input']>;
    countryCode?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    defaultBillingAddress?: InputMaybe<Scalars['Boolean']['input']>;
    defaultShippingAddress?: InputMaybe<Scalars['Boolean']['input']>;
    fullName?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    postalCode?: InputMaybe<Scalars['String']['input']>;
    province?: InputMaybe<Scalars['String']['input']>;
    streetLine1?: InputMaybe<Scalars['String']['input']>;
    streetLine2?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateAdministratorInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    emailAddress?: InputMaybe<Scalars['String']['input']>;
    firstName?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    lastName?: InputMaybe<Scalars['String']['input']>;
    password?: InputMaybe<Scalars['String']['input']>;
    roleIds?: InputMaybe<Array<Scalars['ID']['input']>>;
};

export type UpdateApiKeyInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    /** ID of the ApiKey */
    id: Scalars['ID']['input'];
    /**
     * Which roles to attach to this ApiKey.
     * You may only grant roles which you, yourself have.
     */
    roleIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    translations?: InputMaybe<Array<UpdateApiKeyTranslationInput>>;
};

export type UpdateApiKeyTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    /** A descriptive name so you can remind yourself where the API-Key gets used */
    name?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateAssetInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    focalPoint?: InputMaybe<CoordinateInput>;
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
    tags?: InputMaybe<Array<Scalars['String']['input']>>;
    translations?: InputMaybe<Array<AssetTranslationInput>>;
};

export type UpdateChannelInput = {
    availableCurrencyCodes?: InputMaybe<Array<CurrencyCode>>;
    availableLanguageCodes?: InputMaybe<Array<LanguageCode>>;
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    defaultCurrencyCode?: InputMaybe<CurrencyCode>;
    defaultLanguageCode?: InputMaybe<LanguageCode>;
    defaultShippingZoneId?: InputMaybe<Scalars['ID']['input']>;
    defaultTaxZoneId?: InputMaybe<Scalars['ID']['input']>;
    id: Scalars['ID']['input'];
    outOfStockThreshold?: InputMaybe<Scalars['Int']['input']>;
    pricesIncludeTax?: InputMaybe<Scalars['Boolean']['input']>;
    sellerId?: InputMaybe<Scalars['ID']['input']>;
    token?: InputMaybe<Scalars['String']['input']>;
    trackInventory?: InputMaybe<Scalars['Boolean']['input']>;
};

export type UpdateChannelResult = Channel | LanguageNotAvailableError;

export type UpdateCheckPolicyInput = {
    branchId?: InputMaybe<Scalars['String']['input']>;
    checkCode: Scalars['String']['input'];
    consequence: Scalars['String']['input'];
    enabled: Scalars['Boolean']['input'];
    recipient?: InputMaybe<Scalars['String']['input']>;
    stage: Scalars['String']['input'];
};

export type UpdateCollectionCustomFieldsInput = {
    visibilityOverride?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateCollectionInput = {
    assetIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    customFields?: InputMaybe<UpdateCollectionCustomFieldsInput>;
    featuredAssetId?: InputMaybe<Scalars['ID']['input']>;
    filters?: InputMaybe<Array<ConfigurableOperationInput>>;
    id: Scalars['ID']['input'];
    inheritFilters?: InputMaybe<Scalars['Boolean']['input']>;
    isPrivate?: InputMaybe<Scalars['Boolean']['input']>;
    parentId?: InputMaybe<Scalars['ID']['input']>;
    translations?: InputMaybe<Array<UpdateCollectionTranslationInput>>;
};

export type UpdateCollectionTranslationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    id?: InputMaybe<Scalars['ID']['input']>;
    languageCode: LanguageCode;
    name?: InputMaybe<Scalars['String']['input']>;
    slug?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateContractCommitmentInput = {
    brandManufacturerId?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    isActive?: InputMaybe<Scalars['Boolean']['input']>;
    kind?: InputMaybe<Scalars['String']['input']>;
    mode?: InputMaybe<Scalars['String']['input']>;
    productCategoryId?: InputMaybe<Scalars['String']['input']>;
    reason?: InputMaybe<Scalars['String']['input']>;
    scope?: InputMaybe<Scalars['String']['input']>;
    target?: InputMaybe<Scalars['String']['input']>;
    /** Both ends or none; both null returns the period to the contract term */
    validFrom?: InputMaybe<Scalars['String']['input']>;
    validTo?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateContractInput = {
    brandManufacturerId?: InputMaybe<Scalars['String']['input']>;
    contractDate?: InputMaybe<Scalars['String']['input']>;
    contractKind?: InputMaybe<Scalars['String']['input']>;
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    currency?: InputMaybe<Scalars['String']['input']>;
    expectedVersion?: InputMaybe<Scalars['Int']['input']>;
    id: Scalars['ID']['input'];
    isActive?: InputMaybe<Scalars['Boolean']['input']>;
    name?: InputMaybe<Scalars['String']['input']>;
    organizationId?: InputMaybe<Scalars['String']['input']>;
    paymentDelayDays?: InputMaybe<Scalars['Int']['input']>;
    paymentKind?: InputMaybe<Scalars['String']['input']>;
    priceTypeId?: InputMaybe<Scalars['String']['input']>;
    /** Required when any term changes; stored on the amendment */
    reason?: InputMaybe<Scalars['String']['input']>;
    settlementMode?: InputMaybe<Scalars['String']['input']>;
    validFrom?: InputMaybe<Scalars['String']['input']>;
    validTo?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateCountryInput = {
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    id: Scalars['ID']['input'];
    translations?: InputMaybe<Array<CountryTranslationInput>>;
};

export type UpdateCustomerGroupInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateCustomerInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    emailAddress?: InputMaybe<Scalars['String']['input']>;
    firstName?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    lastName?: InputMaybe<Scalars['String']['input']>;
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    title?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateCustomerNoteInput = {
    note: Scalars['String']['input'];
    noteId: Scalars['ID']['input'];
};

export type UpdateCustomerResult = Customer | EmailAddressConflictError;

export type UpdateFacetInput = {
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    isPrivate?: InputMaybe<Scalars['Boolean']['input']>;
    translations?: InputMaybe<Array<FacetTranslationInput>>;
};

export type UpdateFacetValueInput = {
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    translations?: InputMaybe<Array<FacetValueTranslationInput>>;
};

export type UpdateGlobalSettingsCustomFieldsInput = {
    autoReserveOnPlacement?: InputMaybe<Scalars['Boolean']['input']>;
    defaultLanguage?: InputMaybe<Scalars['String']['input']>;
    deferredOrderMaxAgeDays?: InputMaybe<Scalars['Int']['input']>;
    externalOrderRetentionMonths?: InputMaybe<Scalars['Int']['input']>;
    organizationSplitEnabled?: InputMaybe<Scalars['Boolean']['input']>;
    pickingWorkStages?: InputMaybe<Array<Scalars['String']['input']>>;
    settlementRetentionMonths?: InputMaybe<Scalars['Int']['input']>;
    stockTierLowMax?: InputMaybe<Scalars['Int']['input']>;
    stockTierMediumMax?: InputMaybe<Scalars['Int']['input']>;
};

export type UpdateGlobalSettingsInput = {
    availableLanguages?: InputMaybe<Array<LanguageCode>>;
    customFields?: InputMaybe<UpdateGlobalSettingsCustomFieldsInput>;
    outOfStockThreshold?: InputMaybe<Scalars['Int']['input']>;
    trackInventory?: InputMaybe<Scalars['Boolean']['input']>;
};

export type UpdateGlobalSettingsResult = ChannelDefaultLanguageError | GlobalSettings;

export type UpdateOrderAddressInput = {
    city?: InputMaybe<Scalars['String']['input']>;
    company?: InputMaybe<Scalars['String']['input']>;
    countryCode?: InputMaybe<Scalars['String']['input']>;
    fullName?: InputMaybe<Scalars['String']['input']>;
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    postalCode?: InputMaybe<Scalars['String']['input']>;
    province?: InputMaybe<Scalars['String']['input']>;
    streetLine1?: InputMaybe<Scalars['String']['input']>;
    streetLine2?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateOrderInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
};

/** Union type of all possible errors that can occur when adding or removing items from an Order. */
export type UpdateOrderItemErrorResult =
    | InsufficientStockError
    | NegativeQuantityError
    | OrderInterceptorError
    | OrderLimitError
    | OrderModificationError;

export type UpdateOrderItemsResult =
    | InsufficientStockError
    | NegativeQuantityError
    | Order
    | OrderInterceptorError
    | OrderLimitError
    | OrderModificationError;

export type UpdateOrderNoteInput = {
    isPublic?: InputMaybe<Scalars['Boolean']['input']>;
    note?: InputMaybe<Scalars['String']['input']>;
    noteId: Scalars['ID']['input'];
};

export type UpdatePaymentMethodInput = {
    checker?: InputMaybe<ConfigurableOperationInput>;
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    handler?: InputMaybe<ConfigurableOperationInput>;
    id: Scalars['ID']['input'];
    translations?: InputMaybe<Array<PaymentMethodTranslationInput>>;
};

export type UpdateProductInput = {
    assetIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    facetValueIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    featuredAssetId?: InputMaybe<Scalars['ID']['input']>;
    id: Scalars['ID']['input'];
    translations?: InputMaybe<Array<ProductTranslationInput>>;
};

export type UpdateProductOptionGroupInput = {
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    translations?: InputMaybe<Array<ProductOptionGroupTranslationInput>>;
};

export type UpdateProductOptionInput = {
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    translations?: InputMaybe<Array<ProductOptionGroupTranslationInput>>;
};

export type UpdateProductVariantInput = {
    assetIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    facetValueIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    featuredAssetId?: InputMaybe<Scalars['ID']['input']>;
    id: Scalars['ID']['input'];
    optionIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    outOfStockThreshold?: InputMaybe<Scalars['Int']['input']>;
    /** Sets the price for the ProductVariant in the Channel's default currency */
    price?: InputMaybe<Scalars['Money']['input']>;
    /** Allows multiple prices to be set for the ProductVariant in different currencies. */
    prices?: InputMaybe<Array<UpdateProductVariantPriceInput>>;
    sku?: InputMaybe<Scalars['String']['input']>;
    stockLevels?: InputMaybe<Array<StockLevelInput>>;
    stockOnHand?: InputMaybe<Scalars['Int']['input']>;
    taxCategoryId?: InputMaybe<Scalars['ID']['input']>;
    trackInventory?: InputMaybe<GlobalFlag>;
    translations?: InputMaybe<Array<ProductVariantTranslationInput>>;
    useGlobalOutOfStockThreshold?: InputMaybe<Scalars['Boolean']['input']>;
};

/**
 * Used to set up update the price of a ProductVariant in a particular Channel.
 * If the `delete` flag is `true`, the price will be deleted for the given Channel.
 */
export type UpdateProductVariantPriceInput = {
    currencyCode: CurrencyCode;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    delete?: InputMaybe<Scalars['Boolean']['input']>;
    price: Scalars['Money']['input'];
};

export type UpdatePromotionInput = {
    actions?: InputMaybe<Array<ConfigurableOperationInput>>;
    conditions?: InputMaybe<Array<ConfigurableOperationInput>>;
    couponCode?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    endsAt?: InputMaybe<Scalars['DateTime']['input']>;
    id: Scalars['ID']['input'];
    perCustomerUsageLimit?: InputMaybe<Scalars['Int']['input']>;
    startsAt?: InputMaybe<Scalars['DateTime']['input']>;
    translations?: InputMaybe<Array<PromotionTranslationInput>>;
    usageLimit?: InputMaybe<Scalars['Int']['input']>;
};

export type UpdatePromotionResult = MissingConditionsError | Promotion;

export type UpdateProvinceInput = {
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    id: Scalars['ID']['input'];
    translations?: InputMaybe<Array<ProvinceTranslationInput>>;
};

export type UpdateRoleInput = {
    channelIds?: InputMaybe<Array<Scalars['ID']['input']>>;
    code?: InputMaybe<Scalars['String']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    permissions?: InputMaybe<Array<Permission>>;
};

export type UpdateScheduledTaskInput = {
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    id: Scalars['String']['input'];
};

export type UpdateSellerInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateShippingMethodInput = {
    calculator?: InputMaybe<ConfigurableOperationInput>;
    checker?: InputMaybe<ConfigurableOperationInput>;
    code?: InputMaybe<Scalars['String']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    fulfillmentHandler?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    translations: Array<ShippingMethodTranslationInput>;
};

export type UpdateStockLocationInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    description?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateTagInput = {
    id: Scalars['ID']['input'];
    value?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateTaxCategoryInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    isDefault?: InputMaybe<Scalars['Boolean']['input']>;
    name?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateTaxRateInput = {
    categoryId?: InputMaybe<Scalars['ID']['input']>;
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    customerGroupId?: InputMaybe<Scalars['ID']['input']>;
    enabled?: InputMaybe<Scalars['Boolean']['input']>;
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
    value?: InputMaybe<Scalars['Float']['input']>;
    zoneId?: InputMaybe<Scalars['ID']['input']>;
};

export type UpdateZoneInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
};

export type User = Node & {
    authenticationMethods: Array<AuthenticationMethod>;
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<UserCustomFields>;
    id: Scalars['ID']['output'];
    identifier: Scalars['String']['output'];
    lastLogin: Maybe<Scalars['DateTime']['output']>;
    roles: Array<Role>;
    updatedAt: Scalars['DateTime']['output'];
    verified: Scalars['Boolean']['output'];
};

export type UserCustomFields = {
    passwordChangeRequired: Maybe<Scalars['Boolean']['output']>;
};

export type VariantOrganizationHealth = {
    total: Scalars['Int']['output'];
    withoutOrganization: Scalars['Int']['output'];
};

export type VariantPriceEntry = {
    price: Scalars['Int']['output'];
    variantId: Scalars['ID']['output'];
};

export type VariantReservationHolder = {
    counterpartyName: Maybe<Scalars['String']['output']>;
    managerName: Maybe<Scalars['String']['output']>;
    orderCode: Scalars['String']['output'];
    orderId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
    source: ReservationSource;
    until: Maybe<Scalars['DateTime']['output']>;
};

export type VariantUnitHealth = {
    /** Variants that name a default sales unit. */
    total: Scalars['Int']['output'];
    /** Of those, variants whose unit has not arrived on the unit stream (unit fields stay empty until it does). */
    unitMissing: Scalars['Int']['output'];
};

export type VisibilityCandidate = {
    firstName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    lastName: Scalars['String']['output'];
};

/** A grant of one more manager's clients to an administrator; status is active | scheduled | expired | revoked. */
export type VisibilityGrant = {
    createdAt: Scalars['DateTime']['output'];
    grantedByAdministratorId: Maybe<Scalars['ID']['output']>;
    grantedByName: Maybe<Scalars['String']['output']>;
    granteeAdministratorId: Scalars['ID']['output'];
    granteeName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    managerAdministratorId: Scalars['ID']['output'];
    managerName: Scalars['String']['output'];
    reason: Scalars['String']['output'];
    revokedAt: Maybe<Scalars['DateTime']['output']>;
    revokedByAdministratorId: Maybe<Scalars['ID']['output']>;
    status: Scalars['String']['output'];
    subjectKind: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
    validFrom: Maybe<Scalars['DateTime']['output']>;
    validTo: Maybe<Scalars['DateTime']['output']>;
};

export type VisibilityGrantPage = {
    items: Array<VisibilityGrant>;
    totalItems: Scalars['Int']['output'];
};

export type Warehouse = {
    branchId: Maybe<Scalars['String']['output']>;
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    includedInBranchAtp: Scalars['Boolean']['output'];
    isActive: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
};

export type WorkAccess = {
    accessToken: Scalars['String']['output'];
    apiBaseUrl: Scalars['String']['output'];
    expiresAt: Scalars['DateTime']['output'];
    hubBaseUrl: Maybe<Scalars['String']['output']>;
    source: Scalars['String']['output'];
};

export type Zone = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    members: Array<Region>;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ZoneFilterParameter = {
    _and?: InputMaybe<Array<ZoneFilterParameter>>;
    _or?: InputMaybe<Array<ZoneFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type ZoneList = PaginatedList & {
    items: Array<Zone>;
    totalItems: Scalars['Int']['output'];
};

export type ZoneListOptions = {
    /** Allows the results to be filtered */
    filter?: InputMaybe<ZoneFilterParameter>;
    /** Specifies whether multiple top-level "filter" fields should be combined with a logical AND or OR operation. Defaults to AND. */
    filterOperator?: InputMaybe<LogicalOperator>;
    /** Skips the first n results, for use in pagination */
    skip?: InputMaybe<Scalars['Int']['input']>;
    /** Specifies which properties to sort the results by */
    sort?: InputMaybe<ZoneSortParameter>;
    /** Takes n results, for use in pagination */
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ZoneSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

export type ChangeOwnPasswordMutationVariables = Exact<{
    password: Scalars['String']['input'];
}>;

export type ChangeOwnPasswordMutation = { updateActiveAdministrator: { id: string } };

export type StartActingSessionMutationVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    tradingPointId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type StartActingSessionMutation = {
    startActingSession: { ticket: string; storefrontUrl: string; expiresAt: any };
};

export type AnalyticsReportsQueryVariables = Exact<{ [key: string]: never }>;

export type AnalyticsReportsQuery = {
    analyticsReports: Array<{
        key: string;
        title: string;
        description: string;
        area: string;
        status: string;
        note: string;
    }>;
};

export type ActiveAdministratorFieldsFragment = {
    id: string;
    firstName: string;
    lastName: string;
    emailAddress: string;
    customFields: { departmentId: string | null; branchId: string | null } | null;
    user: {
        identifier: string;
        customFields: { passwordChangeRequired: boolean | null } | null;
        roles: Array<{ code: string; description: string; permissions: Array<Permission> }>;
    };
};

export type ActiveAdministratorQueryVariables = Exact<{ [key: string]: never }>;

export type ActiveAdministratorQuery = {
    activeAdministrator: {
        id: string;
        firstName: string;
        lastName: string;
        emailAddress: string;
        customFields: { departmentId: string | null; branchId: string | null } | null;
        user: {
            identifier: string;
            customFields: { passwordChangeRequired: boolean | null } | null;
            roles: Array<{ code: string; description: string; permissions: Array<Permission> }>;
        };
    } | null;
};

export type LoginMutationVariables = Exact<{
    username: Scalars['String']['input'];
    password: Scalars['String']['input'];
    rememberMe?: InputMaybe<Scalars['Boolean']['input']>;
}>;

export type LoginMutation = {
    login:
        | { __typename: 'CurrentUser'; id: string }
        | { __typename: 'InvalidCredentialsError'; errorCode: ErrorCode }
        | { __typename: 'NativeAuthStrategyError' };
};

export type LogoutMutationVariables = Exact<{ [key: string]: never }>;

export type LogoutMutation = { logout: { success: boolean } };

export type WarehouseFieldsFragment = {
    id: string;
    erpId: string;
    name: string;
    branchId: string | null;
    isActive: boolean;
    includedInBranchAtp: boolean;
};

export type BranchSettingsFieldsFragment = {
    id: string;
    branchId: string;
    defaultPriceTypeId: string;
    visiblePriceTypeIds: Array<string> | null;
    defaultWarehouseId: string | null;
    visibleWarehouseIds: Array<string> | null;
    packagesOnly: boolean;
    prepaymentReserveDays: number;
    prepaymentMaxReservationDays: number;
    deferredMaxReservationDays: number;
    proformaPaymentTermDays: number;
};

export type WarehousesQueryVariables = Exact<{ [key: string]: never }>;

export type WarehousesQuery = {
    warehouses: Array<{
        id: string;
        erpId: string;
        name: string;
        branchId: string | null;
        isActive: boolean;
        includedInBranchAtp: boolean;
    }>;
};

export type BranchOptionsQueryVariables = Exact<{ [key: string]: never }>;

export type BranchOptionsQuery = { branches: Array<{ id: string; erpId: string; name: string }> };

export type PriceTypeOptionsQueryVariables = Exact<{ [key: string]: never }>;

export type PriceTypeOptionsQuery = {
    priceTypes: Array<{ id: string; code: string; name: string }>;
};

export type UpdateWarehouseBranchAssignmentMutationVariables = Exact<{
    warehouseId: Scalars['ID']['input'];
    branchId: Scalars['String']['input'];
    includedInBranchAtp: Scalars['Boolean']['input'];
}>;

export type UpdateWarehouseBranchAssignmentMutation = {
    updateWarehouseBranchAssignment: {
        id: string;
        erpId: string;
        name: string;
        branchId: string | null;
        isActive: boolean;
        includedInBranchAtp: boolean;
    };
};

export type BranchSettingsForBranchQueryVariables = Exact<{
    branchId: Scalars['String']['input'];
}>;

export type BranchSettingsForBranchQuery = {
    branchSettings: {
        id: string;
        branchId: string;
        defaultPriceTypeId: string;
        visiblePriceTypeIds: Array<string> | null;
        defaultWarehouseId: string | null;
        visibleWarehouseIds: Array<string> | null;
        packagesOnly: boolean;
        prepaymentReserveDays: number;
        prepaymentMaxReservationDays: number;
        deferredMaxReservationDays: number;
        proformaPaymentTermDays: number;
    } | null;
};

export type SetBranchSettingsMutationVariables = Exact<{
    branchId: Scalars['String']['input'];
    defaultPriceTypeId: Scalars['String']['input'];
    visiblePriceTypeIds?: InputMaybe<
        Array<Scalars['String']['input']> | Scalars['String']['input']
    >;
    defaultWarehouseId: Scalars['String']['input'];
    visibleWarehouseIds?: InputMaybe<
        Array<Scalars['String']['input']> | Scalars['String']['input']
    >;
    packagesOnly: Scalars['Boolean']['input'];
    prepaymentReserveDays: Scalars['Int']['input'];
    prepaymentMaxReservationDays: Scalars['Int']['input'];
    deferredMaxReservationDays: Scalars['Int']['input'];
    proformaPaymentTermDays: Scalars['Int']['input'];
}>;

export type SetBranchSettingsMutation = {
    setBranchSettings: {
        id: string;
        branchId: string;
        defaultPriceTypeId: string;
        visiblePriceTypeIds: Array<string> | null;
        defaultWarehouseId: string | null;
        visibleWarehouseIds: Array<string> | null;
        packagesOnly: boolean;
        prepaymentReserveDays: number;
        prepaymentMaxReservationDays: number;
        deferredMaxReservationDays: number;
        proformaPaymentTermDays: number;
    };
};

export type BulkBatchFieldsFragment = {
    uuid: string;
    number: string;
    operationType: string;
    parameters: any;
    status: string;
    createdById: string;
    createdByName: string | null;
    undoOfUuid: string | null;
    totalCount: number;
    appliedCount: number;
    skippedCount: number;
    failedCount: number;
    startedAt: any | null;
    finishedAt: any | null;
    createdAt: any;
    errorMessage: string | null;
    undoable: boolean;
};

export type BulkBatchItemFieldsFragment = {
    targetId: string;
    label: string | null;
    previewOutcome: string;
    previewReasonCode: string | null;
    outcome: string | null;
    reasonCode: string | null;
    message: string | null;
};

export type BulkOperationCatalogQueryVariables = Exact<{ [key: string]: never }>;

export type BulkOperationCatalogQuery = {
    bulkOperationCatalog: Array<{
        type: string;
        title: string;
        description: string;
        area: string;
        undoable: boolean;
        supportsMatching: boolean;
        maxRecords: number;
    }>;
};

export type BulkBatchesQueryVariables = Exact<{
    options?: InputMaybe<BulkBatchListOptions>;
}>;

export type BulkBatchesQuery = {
    bulkBatches: {
        totalItems: number;
        items: Array<{
            uuid: string;
            number: string;
            operationType: string;
            parameters: any;
            status: string;
            createdById: string;
            createdByName: string | null;
            undoOfUuid: string | null;
            totalCount: number;
            appliedCount: number;
            skippedCount: number;
            failedCount: number;
            startedAt: any | null;
            finishedAt: any | null;
            createdAt: any;
            errorMessage: string | null;
            undoable: boolean;
        }>;
    };
};

export type BulkBatchQueryVariables = Exact<{
    uuid: Scalars['String']['input'];
}>;

export type BulkBatchQuery = {
    bulkBatch: {
        uuid: string;
        number: string;
        operationType: string;
        parameters: any;
        status: string;
        createdById: string;
        createdByName: string | null;
        undoOfUuid: string | null;
        totalCount: number;
        appliedCount: number;
        skippedCount: number;
        failedCount: number;
        startedAt: any | null;
        finishedAt: any | null;
        createdAt: any;
        errorMessage: string | null;
        undoable: boolean;
    };
};

export type BulkBatchItemsQueryVariables = Exact<{
    uuid: Scalars['String']['input'];
    options?: InputMaybe<BulkBatchItemListOptions>;
}>;

export type BulkBatchItemsQuery = {
    bulkBatchItems: {
        totalItems: number;
        items: Array<{
            targetId: string;
            label: string | null;
            previewOutcome: string;
            previewReasonCode: string | null;
            outcome: string | null;
            reasonCode: string | null;
            message: string | null;
        }>;
    };
};

export type PreviewBulkBatchMutationVariables = Exact<{
    type: Scalars['String']['input'];
    parameters?: InputMaybe<Scalars['JSON']['input']>;
    selection: BulkSelectionInput;
}>;

export type PreviewBulkBatchMutation = {
    previewBulkBatch: {
        uuid: string;
        number: string;
        operationType: string;
        parameters: any;
        status: string;
        createdById: string;
        createdByName: string | null;
        undoOfUuid: string | null;
        totalCount: number;
        appliedCount: number;
        skippedCount: number;
        failedCount: number;
        startedAt: any | null;
        finishedAt: any | null;
        createdAt: any;
        errorMessage: string | null;
        undoable: boolean;
    };
};

export type RunBulkBatchMutationVariables = Exact<{
    uuid: Scalars['String']['input'];
}>;

export type RunBulkBatchMutation = {
    runBulkBatch: {
        uuid: string;
        number: string;
        operationType: string;
        parameters: any;
        status: string;
        createdById: string;
        createdByName: string | null;
        undoOfUuid: string | null;
        totalCount: number;
        appliedCount: number;
        skippedCount: number;
        failedCount: number;
        startedAt: any | null;
        finishedAt: any | null;
        createdAt: any;
        errorMessage: string | null;
        undoable: boolean;
    };
};

export type UndoBulkBatchMutationVariables = Exact<{
    uuid: Scalars['String']['input'];
}>;

export type UndoBulkBatchMutation = {
    undoBulkBatch: {
        uuid: string;
        number: string;
        operationType: string;
        parameters: any;
        status: string;
        createdById: string;
        createdByName: string | null;
        undoOfUuid: string | null;
        totalCount: number;
        appliedCount: number;
        skippedCount: number;
        failedCount: number;
        startedAt: any | null;
        finishedAt: any | null;
        createdAt: any;
        errorMessage: string | null;
        undoable: boolean;
    };
};

export type CategoryCollectionFieldsFragment = {
    id: string;
    name: string;
    slug: string;
    isPrivate: boolean;
    breadcrumbs: Array<{ id: string; name: string }>;
    customFields: { visibilityOverride: string | null } | null;
};

export type CategoryVisibilityCollectionsQueryVariables = Exact<{
    skip: Scalars['Int']['input'];
    take: Scalars['Int']['input'];
}>;

export type CategoryVisibilityCollectionsQuery = {
    collections: {
        totalItems: number;
        items: Array<{
            id: string;
            name: string;
            slug: string;
            isPrivate: boolean;
            breadcrumbs: Array<{ id: string; name: string }>;
            customFields: { visibilityOverride: string | null } | null;
        }>;
    };
};

export type SetCategoryVisibilityOverrideMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    visibilityOverride?: InputMaybe<Scalars['String']['input']>;
    isPrivate?: InputMaybe<Scalars['Boolean']['input']>;
}>;

export type SetCategoryVisibilityOverrideMutation = {
    updateCollection: {
        id: string;
        name: string;
        slug: string;
        isPrivate: boolean;
        breadcrumbs: Array<{ id: string; name: string }>;
        customFields: { visibilityOverride: string | null } | null;
    };
};

export type ChangeJournalEntryFieldsFragment = {
    id: string;
    occurredAt: any;
    actorType: string;
    userId: string | null;
    administratorId: string | null;
    source: string;
    entityType: string;
    entityId: string;
    action: string;
    changes: any;
};

export type ChangeJournalForEntityQueryVariables = Exact<{
    entityType: Scalars['String']['input'];
    entityId: Scalars['ID']['input'];
    filter?: InputMaybe<ChangeJournalFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type ChangeJournalForEntityQuery = {
    changeJournalForEntity: {
        totalItems: number;
        items: Array<{
            id: string;
            occurredAt: any;
            actorType: string;
            userId: string | null;
            administratorId: string | null;
            source: string;
            entityType: string;
            entityId: string;
            action: string;
            changes: any;
        }>;
    };
};

export type ChangeJournalQueryVariables = Exact<{
    filter?: InputMaybe<ChangeJournalFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type ChangeJournalQuery = {
    changeJournal: {
        totalItems: number;
        items: Array<{
            id: string;
            occurredAt: any;
            actorType: string;
            userId: string | null;
            administratorId: string | null;
            source: string;
            entityType: string;
            entityId: string;
            action: string;
            changes: any;
        }>;
    };
};

export type ChangeJournalUserSuggestionsQueryVariables = Exact<{
    prefix: Scalars['String']['input'];
}>;

export type ChangeJournalUserSuggestionsQuery = { changeJournalUserSuggestions: Array<string> };

export type DefaultCurrencyQueryVariables = Exact<{ [key: string]: never }>;

export type DefaultCurrencyQuery = { activeChannel: { defaultCurrencyCode: CurrencyCode } };

export type CheckDefinitionsQueryVariables = Exact<{ [key: string]: never }>;

export type CheckDefinitionsQuery = {
    checkDefinitions: Array<{
        code: string;
        subjectType: string;
        stages: Array<string>;
        description: string;
        defaultConsequence: string;
        allowedConsequences: Array<string>;
        stageConsequences: any | null;
        stageDefaults: any | null;
        defaultEnabled: any;
    }>;
};

export type CheckPoliciesQueryVariables = Exact<{ [key: string]: never }>;

export type CheckPoliciesQuery = {
    checkPolicies: Array<{
        id: string;
        checkCode: string;
        stage: string;
        branchId: string | null;
        consequence: string;
        recipient: string | null;
        enabled: boolean;
    }>;
};

export type UpdateCheckPolicyMutationVariables = Exact<{
    input: UpdateCheckPolicyInput;
}>;

export type UpdateCheckPolicyMutation = {
    updateCheckPolicy: {
        id: string;
        checkCode: string;
        stage: string;
        branchId: string | null;
        consequence: string;
        recipient: string | null;
        enabled: boolean;
    };
};

export type ResetCheckPolicyOverrideMutationVariables = Exact<{
    checkCode: Scalars['String']['input'];
    stage: Scalars['String']['input'];
    branchId: Scalars['String']['input'];
}>;

export type ResetCheckPolicyOverrideMutation = { resetCheckPolicyOverride: boolean };

export type CounterpartyContractsQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    withoutScan?: InputMaybe<Scalars['Boolean']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type CounterpartyContractsQuery = {
    counterpartyContracts: {
        totalItems: number;
        items: Array<{
            id: string;
            erpId: string | null;
            name: string | null;
            isActive: boolean;
            currency: string | null;
            hasScan: boolean;
            files: Array<{
                id: string;
                uuid: string;
                kind: string;
                fileName: string;
                uploadedBy: string | null;
                createdAt: any;
                downloadUrl: string;
            }>;
        }>;
    };
};

export type UploadContractFileMutationVariables = Exact<{
    contractId: Scalars['ID']['input'];
    kind: Scalars['String']['input'];
    file: Scalars['Upload']['input'];
}>;

export type UploadContractFileMutation = { uploadContractFile: { id: string; uuid: string } };

export type DeleteContractFileMutationVariables = Exact<{
    uuid: Scalars['String']['input'];
}>;

export type DeleteContractFileMutation = { deleteContractFile: boolean };

export type ContractFieldsFragment = {
    id: string;
    uuid: string;
    number: string;
    version: number;
    erpId: string | null;
    awaitingErp: boolean;
    counterpartyId: string;
    name: string | null;
    organizationId: string;
    priceTypeId: string;
    currency: string | null;
    contractKind: string;
    contractType: string;
    paymentKind: string | null;
    paymentDelayDays: number | null;
    brandManufacturerId: string | null;
    isActive: boolean;
    contractDate: string | null;
    settlementMode: string | null;
    validFrom: string | null;
    validTo: string | null;
    status: string;
    creditLimit: string | null;
    effectiveCreditLimit: string | null;
    debtDaysLimit: number | null;
    controlledIndividually: boolean | null;
    isCustomerContract: boolean | null;
};

export type CounterpartyContractTermsQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
}>;

export type CounterpartyContractTermsQuery = {
    contracts: Array<{
        id: string;
        uuid: string;
        number: string;
        version: number;
        erpId: string | null;
        awaitingErp: boolean;
        counterpartyId: string;
        name: string | null;
        organizationId: string;
        priceTypeId: string;
        currency: string | null;
        contractKind: string;
        contractType: string;
        paymentKind: string | null;
        paymentDelayDays: number | null;
        brandManufacturerId: string | null;
        isActive: boolean;
        contractDate: string | null;
        settlementMode: string | null;
        validFrom: string | null;
        validTo: string | null;
        status: string;
        creditLimit: string | null;
        effectiveCreditLimit: string | null;
        debtDaysLimit: number | null;
        controlledIndividually: boolean | null;
        isCustomerContract: boolean | null;
    }>;
};

export type ContractCardQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type ContractCardQuery = {
    contract: {
        id: string;
        uuid: string;
        number: string;
        version: number;
        erpId: string | null;
        awaitingErp: boolean;
        counterpartyId: string;
        name: string | null;
        organizationId: string;
        priceTypeId: string;
        currency: string | null;
        contractKind: string;
        contractType: string;
        paymentKind: string | null;
        paymentDelayDays: number | null;
        brandManufacturerId: string | null;
        isActive: boolean;
        contractDate: string | null;
        settlementMode: string | null;
        validFrom: string | null;
        validTo: string | null;
        status: string;
        creditLimit: string | null;
        effectiveCreditLimit: string | null;
        debtDaysLimit: number | null;
        controlledIndividually: boolean | null;
        isCustomerContract: boolean | null;
    } | null;
};

export type ContractSettingsQueryVariables = Exact<{ [key: string]: never }>;

export type ContractSettingsQuery = {
    globalSettings: {
        customFields: {
            contractMaxTermMonths: number | null;
            contractExpiringDays: number | null;
        } | null;
    };
};

export type CreateContractMutationVariables = Exact<{
    input: CreateContractInput;
}>;

export type CreateContractMutation = {
    createContract: {
        id: string;
        uuid: string;
        number: string;
        version: number;
        erpId: string | null;
        awaitingErp: boolean;
        counterpartyId: string;
        name: string | null;
        organizationId: string;
        priceTypeId: string;
        currency: string | null;
        contractKind: string;
        contractType: string;
        paymentKind: string | null;
        paymentDelayDays: number | null;
        brandManufacturerId: string | null;
        isActive: boolean;
        contractDate: string | null;
        settlementMode: string | null;
        validFrom: string | null;
        validTo: string | null;
        status: string;
        creditLimit: string | null;
        effectiveCreditLimit: string | null;
        debtDaysLimit: number | null;
        controlledIndividually: boolean | null;
        isCustomerContract: boolean | null;
    };
};

export type UpdateContractMutationVariables = Exact<{
    input: UpdateContractInput;
}>;

export type UpdateContractMutation = {
    updateContract: {
        id: string;
        uuid: string;
        number: string;
        version: number;
        erpId: string | null;
        awaitingErp: boolean;
        counterpartyId: string;
        name: string | null;
        organizationId: string;
        priceTypeId: string;
        currency: string | null;
        contractKind: string;
        contractType: string;
        paymentKind: string | null;
        paymentDelayDays: number | null;
        brandManufacturerId: string | null;
        isActive: boolean;
        contractDate: string | null;
        settlementMode: string | null;
        validFrom: string | null;
        validTo: string | null;
        status: string;
        creditLimit: string | null;
        effectiveCreditLimit: string | null;
        debtDaysLimit: number | null;
        controlledIndividually: boolean | null;
        isCustomerContract: boolean | null;
    };
};

export type RenewContractMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    termMonths?: InputMaybe<Scalars['Int']['input']>;
    validTo?: InputMaybe<Scalars['String']['input']>;
}>;

export type RenewContractMutation = {
    renewContract: {
        id: string;
        uuid: string;
        number: string;
        version: number;
        erpId: string | null;
        awaitingErp: boolean;
        counterpartyId: string;
        name: string | null;
        organizationId: string;
        priceTypeId: string;
        currency: string | null;
        contractKind: string;
        contractType: string;
        paymentKind: string | null;
        paymentDelayDays: number | null;
        brandManufacturerId: string | null;
        isActive: boolean;
        contractDate: string | null;
        settlementMode: string | null;
        validFrom: string | null;
        validTo: string | null;
        status: string;
        creditLimit: string | null;
        effectiveCreditLimit: string | null;
        debtDaysLimit: number | null;
        controlledIndividually: boolean | null;
        isCustomerContract: boolean | null;
    };
};

export type ContractAmendmentsQueryVariables = Exact<{
    contractId: Scalars['ID']['input'];
}>;

export type ContractAmendmentsQuery = {
    contractAmendments: Array<{
        id: string;
        number: string;
        effectiveFrom: string;
        type: string;
        beforeValues: any;
        afterValues: any;
        reason: string | null;
        createdByAdministratorId: string | null;
        createdAt: any;
    }>;
};

export type ExpiringContractsQueryVariables = Exact<{
    withinDays?: InputMaybe<Scalars['Int']['input']>;
    options?: InputMaybe<ExpiringContractListOptions>;
}>;

export type ExpiringContractsQuery = {
    contractsExpiring: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            name: string | null;
            counterpartyId: string;
            counterpartyName: string | null;
            organizationId: string;
            validFrom: string | null;
            validTo: string;
            status: string;
        }>;
    };
};

export type ContractCommitmentFieldsFragment = {
    id: string;
    number: string;
    contractId: string;
    kind: string;
    scope: string;
    brandManufacturerId: string | null;
    productCategoryId: string | null;
    target: string;
    mode: string;
    validFrom: string | null;
    validTo: string | null;
    effectiveFrom: string | null;
    effectiveTo: string | null;
    currency: string | null;
    isActive: boolean;
    consumption: {
        state: string;
        consumed: string | null;
        remaining: string | null;
        percent: string | null;
    };
};

export type ContractCommitmentsQueryVariables = Exact<{
    contractId: Scalars['ID']['input'];
}>;

export type ContractCommitmentsQuery = {
    contractCommitments: Array<{
        id: string;
        number: string;
        contractId: string;
        kind: string;
        scope: string;
        brandManufacturerId: string | null;
        productCategoryId: string | null;
        target: string;
        mode: string;
        validFrom: string | null;
        validTo: string | null;
        effectiveFrom: string | null;
        effectiveTo: string | null;
        currency: string | null;
        isActive: boolean;
        consumption: {
            state: string;
            consumed: string | null;
            remaining: string | null;
            percent: string | null;
        };
    }>;
};

export type CreateContractCommitmentMutationVariables = Exact<{
    input: CreateContractCommitmentInput;
}>;

export type CreateContractCommitmentMutation = {
    createContractCommitment: {
        id: string;
        number: string;
        contractId: string;
        kind: string;
        scope: string;
        brandManufacturerId: string | null;
        productCategoryId: string | null;
        target: string;
        mode: string;
        validFrom: string | null;
        validTo: string | null;
        effectiveFrom: string | null;
        effectiveTo: string | null;
        currency: string | null;
        isActive: boolean;
        consumption: {
            state: string;
            consumed: string | null;
            remaining: string | null;
            percent: string | null;
        };
    };
};

export type UpdateContractCommitmentMutationVariables = Exact<{
    input: UpdateContractCommitmentInput;
}>;

export type UpdateContractCommitmentMutation = {
    updateContractCommitment: {
        id: string;
        number: string;
        contractId: string;
        kind: string;
        scope: string;
        brandManufacturerId: string | null;
        productCategoryId: string | null;
        target: string;
        mode: string;
        validFrom: string | null;
        validTo: string | null;
        effectiveFrom: string | null;
        effectiveTo: string | null;
        currency: string | null;
        isActive: boolean;
        consumption: {
            state: string;
            consumed: string | null;
            remaining: string | null;
            percent: string | null;
        };
    };
};

export type DeactivateContractCommitmentMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    reason?: InputMaybe<Scalars['String']['input']>;
}>;

export type DeactivateContractCommitmentMutation = {
    deactivateContractCommitment: {
        id: string;
        number: string;
        contractId: string;
        kind: string;
        scope: string;
        brandManufacturerId: string | null;
        productCategoryId: string | null;
        target: string;
        mode: string;
        validFrom: string | null;
        validTo: string | null;
        effectiveFrom: string | null;
        effectiveTo: string | null;
        currency: string | null;
        isActive: boolean;
        consumption: {
            state: string;
            consumed: string | null;
            remaining: string | null;
            percent: string | null;
        };
    };
};

export type ContractReferenceListsQueryVariables = Exact<{ [key: string]: never }>;

export type ContractReferenceListsQuery = {
    priceTypes: Array<{ code: string; externalId: string | null; name: string; isActive: boolean }>;
    activeChannel: {
        defaultCurrencyCode: CurrencyCode;
        availableCurrencyCodes: Array<CurrencyCode>;
    };
};

export type CounterpartyActivationCandidatesQueryVariables = Exact<{
    options?: InputMaybe<CounterpartyListOptions>;
}>;

export type CounterpartyActivationCandidatesQuery = {
    counterparties: {
        totalItems: number;
        items: Array<{
            id: string;
            shortName: string;
            inn: string | null;
            isActive: boolean;
            managerErpId: string | null;
            branchId: string | null;
            erpGroupLabel: string | null;
            phone: string | null;
            officialEmail: string | null;
            linkedCustomerId: string | null;
            portalReadiness: string;
        }>;
    };
};

export type CounterpartyActivationCountsQueryVariables = Exact<{
    all?: InputMaybe<CounterpartyListOptions>;
    ready?: InputMaybe<CounterpartyListOptions>;
    missing?: InputMaybe<CounterpartyListOptions>;
    duplicate?: InputMaybe<CounterpartyListOptions>;
    inactive?: InputMaybe<CounterpartyListOptions>;
    activated?: InputMaybe<CounterpartyListOptions>;
}>;

export type CounterpartyActivationCountsQuery = {
    all: { totalItems: number };
    ready: { totalItems: number };
    missing: { totalItems: number };
    duplicate: { totalItems: number };
    inactive: { totalItems: number };
    activated: { totalItems: number };
};

export type CounterpartyManagerOptionsQueryVariables = Exact<{ [key: string]: never }>;

export type CounterpartyManagerOptionsQuery = {
    counterpartyManagerOptions: Array<{ erpId: string; name: string }>;
};

export type CounterpartyMetricsQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
}>;

export type CounterpartyMetricsQuery = {
    counterpartyMetrics: {
        currency: string;
        balanceMinor: any;
        salesLast30DaysMinor: any;
        salesPrev30DaysMinor: any;
        salesLast12MonthsMinor: any;
        saleDocumentsLast12Months: number;
        averageCheckMinor: any | null;
        openOrdersCount: number;
        computedAt: any;
        balances: Array<{ currency: string; amountMinor: any }>;
        contractBalances: Array<{
            contractId: string | null;
            contractErpId: string;
            contractName: string | null;
            organizationName: string | null;
            currency: string;
            closingBalanceMinor: any;
            openingDate: any | null;
        }>;
    } | null;
};

export type CounterpartyOverdueQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
}>;

export type CounterpartyOverdueQuery = {
    counterpartyOverdue: { amount: any; currency: string; oldestDays: number | null } | null;
};

export type CounterpartyPortalUsersQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
}>;

export type CounterpartyPortalUsersQuery = {
    counterparty: {
        id: string;
        portalUsers: Array<{
            id: string;
            firstName: string;
            lastName: string;
            emailAddress: string;
            active: boolean;
            createdAt: any;
            emailConfirmationPending: string | null;
            emailConfirmationSentAt: any | null;
            customFields: { portalRole: string | null } | null;
        }>;
    } | null;
};

export type ResendEmailConfirmationMutationVariables = Exact<{
    customerId: Scalars['ID']['input'];
}>;

export type ResendEmailConfirmationMutation = { resendEmailConfirmation: boolean };

export type CounterpartyTeamMemberFieldsFragment = {
    id: string;
    administratorId: string;
    role: string;
    phone: string | null;
    createdAt: any;
};

export type CounterpartyTeamQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type CounterpartyTeamQuery = {
    counterparty: {
        teamMembers: Array<{
            id: string;
            administratorId: string;
            role: string;
            phone: string | null;
            createdAt: any;
        }>;
    } | null;
};

export type AddCounterpartyTeamMemberMutationVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    administratorId: Scalars['ID']['input'];
    role: Scalars['String']['input'];
    phone?: InputMaybe<Scalars['String']['input']>;
}>;

export type AddCounterpartyTeamMemberMutation = {
    addCounterpartyTeamMember: {
        id: string;
        administratorId: string;
        role: string;
        phone: string | null;
        createdAt: any;
    };
};

export type RemoveCounterpartyTeamMemberMutationVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    administratorId: Scalars['ID']['input'];
}>;

export type RemoveCounterpartyTeamMemberMutation = { removeCounterpartyTeamMember: boolean };

export type CreditTermRequestRowFieldsFragment = {
    id: string;
    number: string;
    status: string;
    counterpartyErpId: string;
    counterpartyName: string | null;
    currentTermDays: number;
    requestedExtraDays: number;
    requestedAmount: number | null;
    justification: string;
    statusReason: string | null;
    createdAt: any;
    decidedAt: any | null;
};

export type CreditTermRequestsPageQueryVariables = Exact<{
    options?: InputMaybe<CreditTermExtensionListOptions>;
}>;

export type CreditTermRequestsPageQuery = {
    page: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            status: string;
            counterpartyErpId: string;
            counterpartyName: string | null;
            currentTermDays: number;
            requestedExtraDays: number;
            requestedAmount: number | null;
            justification: string;
            statusReason: string | null;
            createdAt: any;
            decidedAt: any | null;
        }>;
    };
};

export type CreditTermRequestViewCountsQueryVariables = Exact<{
    all?: InputMaybe<CreditTermExtensionFilterParameter>;
    submitted?: InputMaybe<CreditTermExtensionFilterParameter>;
    approved?: InputMaybe<CreditTermExtensionFilterParameter>;
    rejected?: InputMaybe<CreditTermExtensionFilterParameter>;
}>;

export type CreditTermRequestViewCountsQuery = {
    all: { totalItems: number };
    submitted: { totalItems: number };
    approved: { totalItems: number };
    rejected: { totalItems: number };
};

export type CreditWarningPercentQueryVariables = Exact<{ [key: string]: never }>;

export type CreditWarningPercentQuery = { creditWarningPercent: number };

export type SetCreditWarningPercentMutationVariables = Exact<{
    percent: Scalars['Int']['input'];
}>;

export type SetCreditWarningPercentMutation = { setCreditWarningPercent: number };

export type CustomerPlanTotalSumsFieldsFragment = {
    customers: number;
    total: any | null;
    primaryAmount: any | null;
    productAmount: any | null;
    missingPrimary: number;
    missingProduct: number;
    draftOnly: number;
    notAdded: number;
    otherTerritory: number;
};

export type CustomerPlanTotalFieldsFragment = {
    counterpartyId: string;
    counterpartyName: string;
    total: any | null;
    primaryAmount: any | null;
    productAmount: any | null;
    missingPrimary: boolean;
    missingProduct: boolean;
    draftOnly: boolean;
    notAdded: boolean;
    otherTerritory: boolean;
    uncoveredMonths: Array<string>;
    parts: Array<{
        territoryId: string;
        territoryName: string;
        territoryType: string;
        channelName: string;
        amount: any | null;
        uncoveredMonths: Array<string>;
        plans: Array<{
            planId: string;
            number: string;
            periodStart: string;
            periodEnd: string;
            amount: any | null;
            state: string;
        }>;
    }>;
};

export type CustomerPlanTotalMetricsQueryVariables = Exact<{ [key: string]: never }>;

export type CustomerPlanTotalMetricsQuery = {
    salesPlanMetrics: Array<{ code: string; name: string; additive: boolean }>;
};

export type CustomerPlanTotalLevelQueryVariables = Exact<{
    period: CustomerPlanTotalPeriod;
    person?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type CustomerPlanTotalLevelQuery = {
    customerPlanTotalLevel: {
        childCount: number;
        directCustomers: number;
        path: Array<{ personErpId: string; name: string | null }>;
        node: {
            personErpId: string | null;
            name: string | null;
            totals: {
                customers: number;
                total: any | null;
                primaryAmount: any | null;
                productAmount: any | null;
                missingPrimary: number;
                missingProduct: number;
                draftOnly: number;
                notAdded: number;
                otherTerritory: number;
            };
        };
        children: Array<{
            personErpId: string | null;
            name: string | null;
            totals: {
                customers: number;
                total: any | null;
                primaryAmount: any | null;
                productAmount: any | null;
                missingPrimary: number;
                missingProduct: number;
                draftOnly: number;
                notAdded: number;
                otherTerritory: number;
            };
        }>;
    };
};

export type CustomerPlanTotalsQueryVariables = Exact<{
    period: CustomerPlanTotalPeriod;
    person?: InputMaybe<Scalars['String']['input']>;
    options?: InputMaybe<CustomerPlanTotalListOptions>;
}>;

export type CustomerPlanTotalsQuery = {
    customerPlanTotals: {
        totalItems: number;
        items: Array<{
            counterpartyId: string;
            counterpartyName: string;
            total: any | null;
            primaryAmount: any | null;
            productAmount: any | null;
            missingPrimary: boolean;
            missingProduct: boolean;
            draftOnly: boolean;
            notAdded: boolean;
            otherTerritory: boolean;
            uncoveredMonths: Array<string>;
            parts: Array<{
                territoryId: string;
                territoryName: string;
                territoryType: string;
                channelName: string;
                amount: any | null;
                uncoveredMonths: Array<string>;
                plans: Array<{
                    planId: string;
                    number: string;
                    periodStart: string;
                    periodEnd: string;
                    amount: any | null;
                    state: string;
                }>;
            }>;
        }>;
    };
};

export type CustomerPlanTotalsForQueryVariables = Exact<{
    period: CustomerPlanTotalPeriod;
    counterpartyIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type CustomerPlanTotalsForQuery = {
    customerPlanTotalsFor: Array<{
        counterpartyId: string;
        counterpartyName: string;
        total: any | null;
        primaryAmount: any | null;
        productAmount: any | null;
        missingPrimary: boolean;
        missingProduct: boolean;
        draftOnly: boolean;
        notAdded: boolean;
        otherTerritory: boolean;
        uncoveredMonths: Array<string>;
        parts: Array<{
            territoryId: string;
            territoryName: string;
            territoryType: string;
            channelName: string;
            amount: any | null;
            uncoveredMonths: Array<string>;
            plans: Array<{
                planId: string;
                number: string;
                periodStart: string;
                periodEnd: string;
                amount: any | null;
                state: string;
            }>;
        }>;
    }>;
};

export type CustomerListItemFieldsFragment = {
    id: string;
    shortName: string;
    legalName: string;
    inn: string | null;
    innStatus: string;
    isActive: boolean;
    priceType: string | null;
    assignedManagerId: string | null;
    managerErpId: string | null;
    branchId: string | null;
    erpGroupLabel: string | null;
    tradingPoints: Array<{
        id: string;
        name: string;
        address: string;
        latitude: number | null;
        longitude: number | null;
        workingHours: string | null;
        deliveryComment: string | null;
        isActive: boolean;
        defects: Array<string>;
        customerUsable: boolean;
        contacts: Array<{
            name: string;
            phone: string | null;
            email: string | null;
            isPrimary: boolean;
        }>;
    }>;
};

export type CustomersPageQueryVariables = Exact<{
    options?: InputMaybe<CounterpartyListOptions>;
}>;

export type CustomersPageQuery = {
    counterparties: {
        totalItems: number;
        items: Array<{
            portalState: string | null;
            lastOrderAt: any | null;
            hasUnscannedActiveContract: boolean;
            id: string;
            shortName: string;
            legalName: string;
            inn: string | null;
            innStatus: string;
            isActive: boolean;
            priceType: string | null;
            assignedManagerId: string | null;
            managerErpId: string | null;
            branchId: string | null;
            erpGroupLabel: string | null;
            tradingPoints: Array<{
                id: string;
                name: string;
                address: string;
                latitude: number | null;
                longitude: number | null;
                workingHours: string | null;
                deliveryComment: string | null;
                isActive: boolean;
                defects: Array<string>;
                customerUsable: boolean;
                contacts: Array<{
                    name: string;
                    phone: string | null;
                    email: string | null;
                    isPrimary: boolean;
                }>;
            }>;
        }>;
    };
};

export type CustomerFilterSuggestionsQueryVariables = Exact<{
    field: Scalars['String']['input'];
    prefix: Scalars['String']['input'];
    group?: InputMaybe<Scalars['Boolean']['input']>;
}>;

export type CustomerFilterSuggestionsQuery = { counterpartyFilterSuggestions: Array<string> };

export type CustomersViewCountsQueryVariables = Exact<{
    all?: InputMaybe<CounterpartyListOptions>;
    none?: InputMaybe<CounterpartyListOptions>;
    invited?: InputMaybe<CounterpartyListOptions>;
    verified?: InputMaybe<CounterpartyListOptions>;
    active?: InputMaybe<CounterpartyListOptions>;
}>;

export type CustomersViewCountsQuery = {
    all: { totalItems: number };
    none: { totalItems: number };
    invited: { totalItems: number };
    verified: { totalItems: number };
    active: { totalItems: number };
};

export type UnassignedCounterpartyCountQueryVariables = Exact<{ [key: string]: never }>;

export type UnassignedCounterpartyCountQuery = { unassignedCounterpartyCount: number };

export type CustomersSummaryQueryVariables = Exact<{ [key: string]: never }>;

export type CustomersSummaryQuery = {
    counterpartySummary: {
        totalCount: number;
        activeCount: number;
        totalCreditBalance: number | null;
        highUsageCount: number | null;
    };
};

export type CreditLimitExceededCounterpartyIdsQueryVariables = Exact<{ [key: string]: never }>;

export type CreditLimitExceededCounterpartyIdsQuery = {
    creditLimitExceededCounterpartyIds: Array<string>;
};

export type HighUsageCustomersQueryVariables = Exact<{
    limit: Scalars['Int']['input'];
}>;

export type HighUsageCustomersQuery = {
    highUsageCounterparties: Array<{
        creditLimit: number | null;
        creditBalance: number | null;
        id: string;
        shortName: string;
        legalName: string;
        inn: string | null;
        innStatus: string;
        isActive: boolean;
        priceType: string | null;
        assignedManagerId: string | null;
        managerErpId: string | null;
        branchId: string | null;
        erpGroupLabel: string | null;
        tradingPoints: Array<{
            id: string;
            name: string;
            address: string;
            latitude: number | null;
            longitude: number | null;
            workingHours: string | null;
            deliveryComment: string | null;
            isActive: boolean;
            defects: Array<string>;
            customerUsable: boolean;
            contacts: Array<{
                name: string;
                phone: string | null;
                email: string | null;
                isPrimary: boolean;
            }>;
        }>;
    }>;
};

export type CustomerByIdQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type CustomerByIdQuery = {
    counterparty: {
        id: string;
        shortName: string;
        legalName: string;
        inn: string | null;
        innStatus: string;
        isActive: boolean;
        priceType: string | null;
        assignedManagerId: string | null;
        managerErpId: string | null;
        branchId: string | null;
        erpGroupLabel: string | null;
        tradingPoints: Array<{
            id: string;
            name: string;
            address: string;
            latitude: number | null;
            longitude: number | null;
            workingHours: string | null;
            deliveryComment: string | null;
            isActive: boolean;
            defects: Array<string>;
            customerUsable: boolean;
            contacts: Array<{
                name: string;
                phone: string | null;
                email: string | null;
                isPrimary: boolean;
            }>;
        }>;
    } | null;
};

export type CounterpartyShortNameQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type CounterpartyShortNameQuery = { counterparty: { shortName: string } | null };

export type ReassignCounterpartyManagerMutationVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    administratorId: Scalars['ID']['input'];
}>;

export type ReassignCounterpartyManagerMutation = { reassignCounterpartyManager: { id: string } };

export type UpdateTradingPointDetailsMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    input: TradingPointDetailsInput;
}>;

export type UpdateTradingPointDetailsMutation = { updateTradingPointDetails: { id: string } };

export type SetTradingPointActiveMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    isActive: Scalars['Boolean']['input'];
}>;

export type SetTradingPointActiveMutation = { setTradingPointActive: { id: string } };

export type PendingTradingPointChangeFieldsFragment = {
    id: string;
    tradingPointId: string;
    name: string;
    address: string;
    latitude: number;
    longitude: number;
    workingHours: string | null;
    contactName: string | null;
    contactPhone: string | null;
};

export type PendingTradingPointChangesQueryVariables = Exact<{ [key: string]: never }>;

export type PendingTradingPointChangesQuery = {
    pendingTradingPointChanges: Array<{
        id: string;
        tradingPointId: string;
        name: string;
        address: string;
        latitude: number;
        longitude: number;
        workingHours: string | null;
        contactName: string | null;
        contactPhone: string | null;
    }>;
};

export type AcceptTradingPointChangeMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type AcceptTradingPointChangeMutation = { acceptTradingPointChange: { id: string } };

export type RejectTradingPointChangeMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    comment?: InputMaybe<Scalars['String']['input']>;
}>;

export type RejectTradingPointChangeMutation = { rejectTradingPointChange: { id: string } };

export type CustomerIdForCounterpartyQueryVariables = Exact<{
    counterpartyId: Scalars['String']['input'];
}>;

export type CustomerIdForCounterpartyQuery = { customers: { items: Array<{ id: string }> } };

export type CustomerOrderItemFieldsFragment = {
    id: string;
    code: string;
    state: string;
    totalWithTax: any;
    currencyCode: CurrencyCode;
    orderPlacedAt: any | null;
    createdAt: any;
    totalQuantity: number;
    customer: { firstName: string; lastName: string } | null;
    customFields: {
        latestFulfillmentState: string | null;
        placedByAdministratorId: string | null;
        reservationState: string | null;
    } | null;
};

export type CustomerOrdersQueryVariables = Exact<{
    customerId: Scalars['ID']['input'];
    take: Scalars['Int']['input'];
}>;

export type CustomerOrdersQuery = {
    visibleOrders: {
        items: Array<{
            id: string;
            code: string;
            state: string;
            totalWithTax: any;
            currencyCode: CurrencyCode;
            orderPlacedAt: any | null;
            createdAt: any;
            totalQuantity: number;
            customer: { firstName: string; lastName: string } | null;
            customFields: {
                latestFulfillmentState: string | null;
                placedByAdministratorId: string | null;
                reservationState: string | null;
            } | null;
        }>;
    };
};

export type CustomerDocumentsPageQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    options?: InputMaybe<DocumentListOptions>;
}>;

export type CustomerDocumentsPageQuery = {
    documents: {
        totalItems: number;
        items: Array<{ id: string; type: string; number: string; status: string; issueDate: any }>;
    };
};

export type CustomerDocumentTypesQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
}>;

export type CustomerDocumentTypesQuery = { documentTypes: Array<string> };

export type CreditByCounterpartyIdQueryVariables = Exact<{
    options?: InputMaybe<CounterpartyListOptions>;
}>;

export type CreditByCounterpartyIdQuery = {
    counterparties: {
        items: Array<{
            id: string;
            creditLimit: number | null;
            creditBalance: number | null;
            paymentDelayDays: number;
        }>;
    };
};

export type CreditForCounterpartyQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type CreditForCounterpartyQuery = {
    counterparty: {
        creditLimit: number | null;
        creditBalance: number | null;
        paymentDelayDays: number;
    } | null;
};

export type ActiveDiscountCountsQueryVariables = Exact<{
    counterpartyIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type ActiveDiscountCountsQuery = {
    activeDiscountCounts: Array<{ counterpartyId: string; count: number }>;
};

export type TradingPointFilterSuggestionsQueryVariables = Exact<{
    prefix: Scalars['String']['input'];
}>;

export type TradingPointFilterSuggestionsQuery = {
    tradingPointFilterSuggestions: Array<{ id: string; name: string }>;
};

export type DashboardOrdersQueryVariables = Exact<{
    excludedStates: Array<Scalars['String']['input']> | Scalars['String']['input'];
    since24h: Scalars['DateTime']['input'];
    overdueBefore: Scalars['DateTime']['input'];
}>;

export type DashboardOrdersQuery = {
    activeOrders: { totalItems: number };
    activeOrdersLast24h: { totalItems: number };
    awaitingShipment: { totalItems: number };
    overdue: { totalItems: number };
    recentOrdersList: {
        items: Array<{
            code: string;
            state: string;
            totalWithTax: any;
            currencyCode: CurrencyCode;
            orderPlacedAt: any | null;
            createdAt: any;
            customer: { firstName: string; lastName: string } | null;
        }>;
    };
};

export type DashboardClientsQueryVariables = Exact<{ [key: string]: never }>;

export type DashboardClientsQuery = {
    unassignedCounterpartyCount: number;
    counterpartySummary: { totalCount: number };
};

export type WorkAccessQueryVariables = Exact<{ [key: string]: never }>;

export type WorkAccessQuery = {
    workAccess: {
        accessToken: string;
        expiresAt: any;
        apiBaseUrl: string;
        source: string;
        hubBaseUrl: string | null;
    } | null;
};

export type DepartmentBranchNodeFieldsFragment = {
    departmentErpId: string;
    name: string;
    parentErpId: string | null;
    isActive: boolean;
    ownBranchId: string | null;
    effectiveBranchId: string | null;
    inheritedFromErpId: string | null;
    userCount: number;
    counterpartyCount: number;
};

export type DepartmentBranchOverviewQueryVariables = Exact<{ [key: string]: never }>;

export type DepartmentBranchOverviewQuery = {
    departmentBranchOverview: Array<{
        departmentErpId: string;
        name: string;
        parentErpId: string | null;
        isActive: boolean;
        ownBranchId: string | null;
        effectiveBranchId: string | null;
        inheritedFromErpId: string | null;
        userCount: number;
        counterpartyCount: number;
    }>;
};

export type SetDepartmentBranchMutationVariables = Exact<{
    departmentErpId: Scalars['String']['input'];
    branchId: Scalars['String']['input'];
}>;

export type SetDepartmentBranchMutation = { setDepartmentBranch: boolean };

export type ClearDepartmentBranchMutationVariables = Exact<{
    departmentErpId: Scalars['String']['input'];
}>;

export type ClearDepartmentBranchMutation = { clearDepartmentBranch: boolean };

export type DiscountSetupRowFieldsFragment = {
    id: string;
    documentNumber: string;
    percent: number;
    validFrom: any;
    validTo: any | null;
    status: string;
    inactiveReason: string | null;
    priceTypeCode: string | null;
    allProducts: boolean;
    productMode: string;
    productCount: number;
    recipientCount: number;
    counterparties: Array<{ id: string | null; name: string; contractErpId: string | null }>;
};

export type DiscountSetupsPageQueryVariables = Exact<{
    options?: InputMaybe<DiscountSetupListOptions>;
}>;

export type DiscountSetupsPageQuery = {
    discountSetups: {
        totalItems: number;
        items: Array<{
            id: string;
            documentNumber: string;
            percent: number;
            validFrom: any;
            validTo: any | null;
            status: string;
            inactiveReason: string | null;
            priceTypeCode: string | null;
            allProducts: boolean;
            productMode: string;
            productCount: number;
            recipientCount: number;
            counterparties: Array<{
                id: string | null;
                name: string;
                contractErpId: string | null;
            }>;
        }>;
    };
};

export type DiscountSetupCountsQueryVariables = Exact<{
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type DiscountSetupCountsQuery = {
    discountSetupCounts: {
        all: number;
        running: number;
        expiringSoon: number;
        upcoming: number;
        expired: number;
        inactive: number;
    };
};

export type DiscountRegistryItemFieldsFragment = {
    id: string;
    uuid: string;
    number: string;
    createdAt: any;
    ruleErpId: string | null;
    discountRuleId: string | null;
    status: string;
    priceTypeCode: string;
    facetCode: string | null;
    facetValueCode: string | null;
    percent: number;
    validFrom: any;
    validTo: any;
    justification: string | null;
    counterpartyIds: Array<string> | null;
};

export type DiscountRegistryPageQueryVariables = Exact<{
    options?: InputMaybe<DiscountRegistryListOptions>;
}>;

export type DiscountRegistryPageQuery = {
    discountRegistryPage: {
        totalItems: number;
        items: Array<{
            id: string;
            uuid: string;
            number: string;
            createdAt: any;
            ruleErpId: string | null;
            discountRuleId: string | null;
            status: string;
            priceTypeCode: string;
            facetCode: string | null;
            facetValueCode: string | null;
            percent: number;
            validFrom: any;
            validTo: any;
            justification: string | null;
            counterpartyIds: Array<string> | null;
        }>;
    };
};

export type DiscountViewCountsQueryVariables = Exact<{
    search?: InputMaybe<Scalars['String']['input']>;
    filter?: InputMaybe<DiscountRegistryFilterParameter>;
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type DiscountViewCountsQuery = {
    all: { totalItems: number };
    active: { totalItems: number };
    expiringSoon: { totalItems: number };
    pending: { totalItems: number };
    rejected: { totalItems: number };
};

export type PriceTypeCodesQueryVariables = Exact<{ [key: string]: never }>;

export type PriceTypeCodesQuery = { priceTypeCodes: Array<string> };

export type DiscountFacetsQueryVariables = Exact<{ [key: string]: never }>;

export type DiscountFacetsQuery = {
    discountFacetOptions: Array<{
        code: string;
        name: string;
        values: Array<{ code: string; name: string }>;
    }>;
};

export type RequestDiscountGrantMutationVariables = Exact<{
    input: DiscountGrantInput;
}>;

export type RequestDiscountGrantMutation = { requestDiscountGrant: { id: string } };

export type ExpiringDiscountGrantsQueryVariables = Exact<{
    withinDays: Scalars['Int']['input'];
}>;

export type ExpiringDiscountGrantsQuery = {
    expiringDiscountGrants: {
        totalItems: number;
        items: Array<{
            id: string;
            validTo: any;
            counterparties: Array<{ id: string; legalName: string }>;
        }>;
    };
};

export type DiscountCounterpartySearchQueryVariables = Exact<{
    search: Scalars['String']['input'];
}>;

export type DiscountCounterpartySearchQuery = {
    counterparties: { items: Array<{ id: string; legalName: string }> };
};

export type ErpDocumentRowFieldsFragment = {
    id: string;
    number: string;
    date: any | null;
    counterpartyId: string | null;
    counterpartyName: string | null;
    orderId: string | null;
    orderCode: string | null;
    organizationName: string | null;
    contractName: string | null;
    currency: string | null;
    amount: any;
    comment: string | null;
    lineCount: number;
    productNames: Array<string>;
};

export type CustomerClaimsPageQueryVariables = Exact<{
    list?: InputMaybe<ErpDocumentListInput>;
}>;

export type CustomerClaimsPageQuery = {
    page: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            date: any | null;
            counterpartyId: string | null;
            counterpartyName: string | null;
            orderId: string | null;
            orderCode: string | null;
            organizationName: string | null;
            contractName: string | null;
            currency: string | null;
            amount: any;
            comment: string | null;
            lineCount: number;
            productNames: Array<string>;
        }>;
    };
};

export type SalesCorrectionsPageQueryVariables = Exact<{
    list?: InputMaybe<ErpDocumentListInput>;
}>;

export type SalesCorrectionsPageQuery = {
    page: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            date: any | null;
            counterpartyId: string | null;
            counterpartyName: string | null;
            orderId: string | null;
            orderCode: string | null;
            organizationName: string | null;
            contractName: string | null;
            currency: string | null;
            amount: any;
            comment: string | null;
            lineCount: number;
            productNames: Array<string>;
        }>;
    };
};

export type OrderCorrectionsPageQueryVariables = Exact<{
    list?: InputMaybe<ErpDocumentListInput>;
}>;

export type OrderCorrectionsPageQuery = {
    page: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            date: any | null;
            counterpartyId: string | null;
            counterpartyName: string | null;
            orderId: string | null;
            orderCode: string | null;
            organizationName: string | null;
            contractName: string | null;
            currency: string | null;
            amount: any;
            comment: string | null;
            lineCount: number;
            productNames: Array<string>;
        }>;
    };
};

export type RelatedErpDocumentCountsQueryVariables = Exact<{
    orderId?: InputMaybe<Scalars['ID']['input']>;
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type RelatedErpDocumentCountsQuery = {
    counts: {
        customerClaims: number;
        salesCorrections: number;
        orderCorrections: number;
        powersOfAttorney: number;
    };
};

export type ErpDocumentFilterSuggestionsQueryVariables = Exact<{
    field: Scalars['String']['input'];
    prefix: Scalars['String']['input'];
}>;

export type ErpDocumentFilterSuggestionsQuery = { erpDocumentFilterSuggestions: Array<string> };

export type ExchangeConsistencyReportsQueryVariables = Exact<{
    options?: InputMaybe<ConsistencyReportListOptions>;
}>;

export type ExchangeConsistencyReportsQuery = {
    consistencyReports: {
        totalItems: number;
        items: Array<{
            id: string;
            number: number;
            source: string;
            type: string;
            severity: string;
            entityType: string;
            entityId: string;
            expected: any | null;
            actual: any | null;
            details: string;
            occurrences: number;
            lastDetectedAt: any;
            resolvedAt: any | null;
            status: string;
        }>;
    };
};

export type ExchangeConsistencySourcesQueryVariables = Exact<{ [key: string]: never }>;

export type ExchangeConsistencySourcesQuery = {
    consistencySources: Array<{
        source: string;
        health: string;
        healthDetail: string;
        summary: any | null;
        lastFinishedAt: any | null;
        lastSuccessAt: any | null;
        localOpenByType: any;
        localOpenBySeverity: any;
        ignoredEntityTypes: Array<{ entityType: string; reason: string }>;
    }>;
};

export type ExchangeReconciliationIssuesQueryVariables = Exact<{
    options?: InputMaybe<OpenErpReconciliationIssueListOptions>;
}>;

export type ExchangeReconciliationIssuesQuery = {
    openErpReconciliationIssues: {
        totalItems: number;
        items: Array<{
            id: string;
            issueType: string;
            aggregateType: string;
            ourCount: number;
            theirActiveCount: number;
            detectedAt: any;
            status: string;
            triggeredBy: string;
        }>;
    };
};

export type ExchangeReconciliationStatesQueryVariables = Exact<{ [key: string]: never }>;

export type ExchangeReconciliationStatesQuery = {
    erpReconciliationStates: Array<{
        aggregateType: string;
        state: string;
        reason: string | null;
        filter: string;
        ourCount: number;
        theirCount: number;
        gap: number;
        explainedGap: number;
        seedingSince: any | null;
        seedingAlarm: boolean;
        lastRunAt: any;
        healAttempts: number;
        healOutcome: string | null;
        healDetail: string | null;
        healRealRun: boolean | null;
    }>;
};

export type ExchangeInboxIssuesQueryVariables = Exact<{
    options?: InputMaybe<IntegrationInboxIssueListOptions>;
}>;

export type ExchangeInboxIssuesQuery = {
    integrationInboxIssues: {
        totalItems: number;
        totalItemsCapped: boolean;
        items: Array<{
            id: string;
            source: string;
            stream: string;
            entityId: string;
            status: string;
            attempts: number;
            firstFailedAt: any | null;
            lastError: string | null;
            updatedAt: any;
            outcome: string | null;
            outcomeReason: string | null;
        }>;
    };
};

export type ExchangeOutboxProblemsQueryVariables = Exact<{
    options?: InputMaybe<IntegrationOutboxProblemListOptions>;
}>;

export type ExchangeOutboxProblemsQuery = {
    integrationOutboxProblems: {
        totalItems: number;
        totalItemsCapped: boolean;
        items: Array<{
            id: string;
            eventId: string;
            eventType: string;
            status: string;
            retryCount: number;
            lastError: string | null;
            lastErrorAt: any | null;
            createdAt: any;
            subjectId: string | null;
        }>;
    };
};

export type ExchangeStreamHealthQueryVariables = Exact<{ [key: string]: never }>;

export type ExchangeStreamHealthQuery = {
    integrationStreamHealth: {
        contractVersion: string;
        versionDrift: { installed: string; latest: string | null; status: string };
        streams: Array<{
            stream: string;
            topic: string | null;
            inContract: boolean;
            consumed: boolean;
            ignoredReason: string | null;
            drift: string | null;
            pending: number;
            processing: number;
            failed: number;
            dependencyMissing: number;
            replayPending: number;
            oldestPendingAt: any | null;
            noop24h: number;
            lag: { totalLag: string | null; polledAt: any } | null;
        }>;
    };
    variantUnitHealth: { total: number; unitMissing: number };
    variantOrganizationHealth: { total: number; withoutOrganization: number };
};

export type ExchangeOutboxHealthQueryVariables = Exact<{ [key: string]: never }>;

export type ExchangeOutboxHealthQuery = {
    rejectedOrderCount: number;
    integrationOutboxHealth: Array<{
        eventType: string;
        pending: number;
        failed: number;
        skipped: number;
        held: number;
        oldestPendingAt: any | null;
        lastPublishedAt: any | null;
        lastError: string | null;
        lastSkipReason: string | null;
        schemaSource: string | null;
    }>;
};

export type ExchangeHealthSnapshotQueryVariables = Exact<{ [key: string]: never }>;

export type ExchangeHealthSnapshotQuery = {
    exchangeHealth: {
        state: string;
        reason: string | null;
        polledAt: any | null;
        health: {
            scopes: Array<{ scope: string; status: string; summary: string | null }>;
            degradedBy: Array<{
                scope: string;
                entity: string | null;
                status: string;
                reasonCode: string;
            }>;
            channels: Array<{
                channel: string;
                status: string;
                lastActivityAt: string | null;
                streams: Array<{
                    stream: string;
                    status: string;
                    lastActivityAt: string | null;
                    pending: number | null;
                    oldestAgeSeconds: number | null;
                    failedLast24h: number | null;
                }>;
            }>;
            publish: {
                status: string;
                aggregates: Array<{
                    aggregateType: string;
                    status: string;
                    mappingErrorsLast24h: number | null;
                    mappingErrorCodes: Array<string>;
                    deadLetteredLast24h: number | null;
                    pending: number | null;
                    oldestPendingAgeSeconds: number | null;
                    lastPublishedAt: string | null;
                }>;
            } | null;
            mappingErrors: Array<{
                kind: string;
                code: string;
                message: string;
                occurrences: number | null;
            }>;
            failures: {
                inboxFailedLast24h: number | null;
                outboxFailedLast24h: number | null;
                outboundRejectedLast24h: number | null;
            };
            resync: {
                pending: number | null;
                delivered: number | null;
                acknowledgedLast24h: number | null;
                rejectedLast24h: number | null;
            };
        } | null;
    };
};

export type IntegrationEventFilterSuggestionsQueryVariables = Exact<{
    list: Scalars['String']['input'];
    prefix: Scalars['String']['input'];
}>;

export type IntegrationEventFilterSuggestionsQuery = {
    integrationEventFilterSuggestions: Array<string>;
};

export type ExchangeConsistencyReportSuggestionsQueryVariables = Exact<{
    field: Scalars['String']['input'];
    prefix: Scalars['String']['input'];
}>;

export type ExchangeConsistencyReportSuggestionsQuery = {
    consistencyReportFilterSuggestions: Array<string>;
};

export type ExternalApprovalHealthQueryVariables = Exact<{ [key: string]: never }>;

export type ExternalApprovalHealthQuery = {
    externalApprovalHealth: {
        oldestWaitingSeconds: number | null;
        problemsTruncated: boolean;
        requests: {
            queued: number;
            sent: number;
            accepted: number;
            notRequired: number;
            waiting: number;
            approved: number;
            rejected: number;
            returned: number;
            cancelled: number;
            failed: number;
        };
        results: {
            applied: number;
            stale: number;
            rejected: number;
            foreign: number;
            errors: number;
        };
        problems: Array<{
            kind: ExternalApprovalProblemKind;
            orderId: string;
            orderCode: string;
            requestNumber: string | null;
            httpStatus: number | null;
            reasonCode: string | null;
            detail: string | null;
            since: any;
        }>;
    };
};

export type ExternalApprovalsQueryVariables = Exact<{
    options?: InputMaybe<ExternalApprovalListOptions>;
}>;

export type ExternalApprovalsQuery = {
    externalApprovals: {
        totalItems: number;
        items: Array<{
            id: string;
            type: string;
            documentId: string | null;
            documentNumber: string | null;
            subject: string | null;
            requestNumber: string | null;
            createdAt: any;
            state: string;
            httpStatus: number | null;
            approvalUrl: string | null;
            failureKind: string | null;
            creditTriggers: Array<string> | null;
        }>;
    };
};

export type WaitingApprovalsCountQueryVariables = Exact<{ [key: string]: never }>;

export type WaitingApprovalsCountQuery = { externalApprovals: { totalItems: number } };

export type FadingCustomersQueryVariables = Exact<{
    options?: InputMaybe<FadingCustomerListOptions>;
}>;

export type FadingCustomersQuery = {
    fadingCustomers: {
        outcome: FadingOutcome;
        totalItems: number;
        scopeCustomers: number;
        stateCounts: Array<{ state: FadingState; customers: number }>;
        items: Array<{
            counterpartyId: string | null;
            counterpartyName: string;
            territoryNames: Array<string>;
            responsibleNames: Array<string>;
            lastShipmentDate: any | null;
            daysSinceLast: number;
            medianGapDays: number | null;
            cycleDays: number | null;
            cycleBasis: FadingCycleBasis | null;
            shipmentDays: number;
            amount: any;
            state: FadingState;
        }>;
    };
};

export type GeoConfigQueryVariables = Exact<{ [key: string]: never }>;

export type GeoConfigQuery = {
    geoConfig: {
        defaultProvider: string | null;
        defaultLatitude: number | null;
        defaultLongitude: number | null;
        defaultZoom: number | null;
        providers: Array<{ key: string; publicKey: string | null; params: string | null }>;
    };
};

export type SearchAddressQueryVariables = Exact<{
    query: Scalars['String']['input'];
    biasLatitude?: InputMaybe<Scalars['Float']['input']>;
    biasLongitude?: InputMaybe<Scalars['Float']['input']>;
    provider?: InputMaybe<Scalars['String']['input']>;
}>;

export type SearchAddressQuery = {
    searchAddress: Array<{ address: string; latitude: number | null; longitude: number | null }>;
};

export type ReverseGeocodeQueryVariables = Exact<{
    latitude: Scalars['Float']['input'];
    longitude: Scalars['Float']['input'];
    provider?: InputMaybe<Scalars['String']['input']>;
}>;

export type ReverseGeocodeQuery = { reverseGeocode: string | null };

export type SuggestAddressQueryVariables = Exact<{
    query: Scalars['String']['input'];
}>;

export type SuggestAddressQuery = { suggestAddress: Array<string> };

export type GlobalSearchQueryVariables = Exact<{
    term: Scalars['String']['input'];
    limitPerKind?: InputMaybe<Scalars['Int']['input']>;
}>;

export type GlobalSearchQuery = {
    globalSearch: Array<{
        kind: string;
        items: Array<{
            id: string;
            number: string;
            title: string;
            subtitle: string | null;
            status: string | null;
            counterpartyId: string | null;
        }>;
    }>;
};

export type EntityVersionRowFieldsFragment = {
    id: string;
    entityName: string;
    entityId: string;
    action: string;
    changedFields: string | null;
    administratorId: string | null;
    comment: string | null;
    createdAt: any;
};

export type EntityVersionsQueryVariables = Exact<{
    entityName: Scalars['String']['input'];
    entityId: Scalars['ID']['input'];
}>;

export type EntityVersionsQuery = {
    entityVersions: Array<{
        id: string;
        entityName: string;
        entityId: string;
        action: string;
        changedFields: string | null;
        administratorId: string | null;
        comment: string | null;
        createdAt: any;
    }>;
};

export type EntityVersionsForEntitiesQueryVariables = Exact<{
    refs: Array<EntityRefInput> | EntityRefInput;
    options?: InputMaybe<EntityVersionListOptions>;
}>;

export type EntityVersionsForEntitiesQuery = {
    entityVersionsForEntities: {
        totalItems: number;
        items: Array<{
            id: string;
            entityName: string;
            entityId: string;
            action: string;
            changedFields: string | null;
            administratorId: string | null;
            comment: string | null;
            createdAt: any;
        }>;
    };
};

export type FailedIntegrationInboxEventsQueryVariables = Exact<{
    options?: InputMaybe<FailedIntegrationInboxEventListOptions>;
}>;

export type FailedIntegrationInboxEventsQuery = {
    failedIntegrationInboxEvents: {
        items: Array<{
            id: string;
            stream: string;
            entityId: string;
            lastError: string | null;
            attempts: number;
            updatedAt: any;
        }>;
    };
};

export type RunErpReconciliationMutationVariables = Exact<{ [key: string]: never }>;

export type RunErpReconciliationMutation = {
    runErpReconciliation: { checked: number; issuesFound: number; skipped: Array<string> };
};

export type OrderCheckHealthQueryVariables = Exact<{ [key: string]: never }>;

export type OrderCheckHealthQuery = {
    orderCheckHealth: Array<{
        checkCode: string;
        reason: string | null;
        orderCount: number;
        staleOrderCount: number;
    }>;
};

export type ManagerCardQueryVariables = Exact<{
    administratorId: Scalars['ID']['input'];
    lostAfterDays?: InputMaybe<Scalars['Int']['input']>;
}>;

export type ManagerCardQuery = {
    managerCard: {
        administratorId: string;
        administratorName: string;
        currency: string;
        customersTotal: number;
        customersVisible: number;
        openOrders: number;
        computedAt: any;
        sales: {
            averageCheckMinor: any | null;
            saleDocuments12m: number;
            last30: { currentMinor: any; previousMinor: any };
            monthToDayVsPrevMonth: { currentMinor: any; previousMinor: any };
            monthToDayVsPrevYear: { currentMinor: any; previousMinor: any };
            yearToDay: { currentMinor: any; previousMinor: any };
        };
        receivables: {
            debtMinor: any;
            overdueMinor: any;
            aging: {
                notDueMinor: any;
                overdue1to30Minor: any;
                overdue31to60Minor: any;
                overdueOver60Minor: any;
            };
            topDebtors: Array<{
                counterpartyId: string;
                name: string;
                debtMinor: any;
                overdueMinor: any;
            }>;
        };
        lost: {
            thresholdDays: number;
            count60: number;
            count90: number;
            count180: number;
            rows: Array<{
                counterpartyId: string;
                name: string;
                lastSaleDay: string;
                idleDays: number;
                turnover12mMinor: any;
            }>;
        };
        dynamics: {
            historyStartsAt: string | null;
            current: { active: number; newCustomers: number; returned: number; lost: number };
            previous: { active: number; newCustomers: number; returned: number; lost: number };
            previousYear: { active: number; newCustomers: number; returned: number; lost: number };
        };
    } | null;
};

export type NotificationTypeSettingFieldsFragment = {
    id: string;
    code: string;
    enabledFrom: string | null;
};

export type NotificationTypeSettingsQueryVariables = Exact<{ [key: string]: never }>;

export type NotificationTypeSettingsQuery = {
    notificationTypeSettings: Array<{ id: string; code: string; enabledFrom: string | null }>;
};

export type SetNotificationTypeEnabledFromMutationVariables = Exact<{
    code: Scalars['String']['input'];
    enabledFrom?: InputMaybe<Scalars['String']['input']>;
}>;

export type SetNotificationTypeEnabledFromMutation = {
    setNotificationTypeEnabledFrom: { id: string; code: string; enabledFrom: string | null };
};

export type NotificationFieldsFragment = {
    id: string;
    kind: NotificationKind;
    sourceType: string;
    sourceId: string | null;
    title: string;
    message: string;
    status: NotificationStatus;
    readAt: any | null;
    resolvedAt: any | null;
    resolution: string | null;
    createdAt: any;
};

export type NotificationsQueryVariables = Exact<{
    options?: InputMaybe<NotificationListOptions>;
}>;

export type NotificationsQuery = {
    notifications: {
        totalItems: number;
        items: Array<{
            id: string;
            kind: NotificationKind;
            sourceType: string;
            sourceId: string | null;
            title: string;
            message: string;
            status: NotificationStatus;
            readAt: any | null;
            resolvedAt: any | null;
            resolution: string | null;
            createdAt: any;
        }>;
    };
};

export type NotificationReceivedSubscriptionVariables = Exact<{ [key: string]: never }>;

export type NotificationReceivedSubscription = {
    notificationReceived: {
        id: string;
        kind: NotificationKind;
        sourceType: string;
        sourceId: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt: any | null;
        resolvedAt: any | null;
        resolution: string | null;
        createdAt: any;
    };
};

export type MarkNotificationReadMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type MarkNotificationReadMutation = {
    markNotificationRead: {
        id: string;
        kind: NotificationKind;
        sourceType: string;
        sourceId: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt: any | null;
        resolvedAt: any | null;
        resolution: string | null;
        createdAt: any;
    };
};

export type ResolveNotificationMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    resolution: Scalars['String']['input'];
}>;

export type ResolveNotificationMutation = {
    resolveNotification: {
        id: string;
        kind: NotificationKind;
        sourceType: string;
        sourceId: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt: any | null;
        resolvedAt: any | null;
        resolution: string | null;
        createdAt: any;
    };
};

export type CreateClientNotificationMutationVariables = Exact<{
    input: ClientNotificationInput;
}>;

export type CreateClientNotificationMutation = {
    createClientNotification: {
        id: string;
        kind: NotificationKind;
        sourceType: string;
        sourceId: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt: any | null;
        resolvedAt: any | null;
        resolution: string | null;
        createdAt: any;
    } | null;
};

export type OidcSignInQueryVariables = Exact<{ [key: string]: never }>;

export type OidcSignInQuery = { oidcSignIn: { host: string; iconUrl: string } | null };

export type StartOidcSignInMutationVariables = Exact<{ [key: string]: never }>;

export type StartOidcSignInMutation = { startOidcSignIn: { authorizationUrl: string } };

export type CompleteOidcSignInMutationVariables = Exact<{
    code: Scalars['String']['input'];
    state: Scalars['String']['input'];
}>;

export type CompleteOidcSignInMutation = { completeOidcSignIn: OidcSignInResult };

export type AuthenticateOidcMutationVariables = Exact<{
    state: Scalars['String']['input'];
}>;

export type AuthenticateOidcMutation = {
    authenticate:
        | { __typename: 'CurrentUser' }
        | { __typename: 'InvalidCredentialsError'; authenticationError: string };
};

export type PrepareOidcSignOutMutationVariables = Exact<{ [key: string]: never }>;

export type PrepareOidcSignOutMutation = { prepareOidcSignOut: string | null };

export type OrderAnalyticsQueryVariables = Exact<{
    input: OrderAnalyticsInput;
}>;

export type OrderAnalyticsQuery = {
    orderAnalytics: {
        state: OrderAnalyticsState;
        limitedToVisibleCustomers: boolean;
        rows: Array<{
            periodStart: any | null;
            dimensionId: string;
            label: string;
            currency: string;
            turnover: string;
            turnoverExcludingVat: string;
            vatTotal: string;
            orderCount: number;
            ordersWithoutAmount: number;
            productQuantity: string;
            productAmount: string;
            productLinesWithoutAmount: number;
        }>;
    };
};

export type OrderAnalyticsSuggestQueryVariables = Exact<{
    kind: OrderAnalyticsFilterKind;
    prefix: Scalars['String']['input'];
}>;

export type OrderAnalyticsSuggestQuery = { orderAnalyticsSuggest: Array<string> };

export type OrderAnalyticsGroupSuggestQueryVariables = Exact<{
    kind: OrderAnalyticsGroupKind;
    prefix: Scalars['String']['input'];
}>;

export type OrderAnalyticsGroupSuggestQuery = {
    orderAnalyticsGroupSuggest: Array<{ id: string; name: string }>;
};

export type AnalyticsFilterCapabilitiesQueryVariables = Exact<{ [key: string]: never }>;

export type AnalyticsFilterCapabilitiesQuery = {
    analyticsFilterCapabilities: { groupKinds: Array<OrderAnalyticsGroupKind> };
};

export type OrderAnalyticsFilterValuesQueryVariables = Exact<{
    kind: OrderAnalyticsValueKind;
}>;

export type OrderAnalyticsFilterValuesQuery = {
    orderAnalyticsFilterValues: {
        state: OrderAnalyticsState;
        values: Array<{ value: string; orderCount: number }>;
    };
};

export type ResendOrderApprovalRequestMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type ResendOrderApprovalRequestMutation = { resendOrderApprovalRequest: boolean };

export type CancelOrderAsStaffMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type CancelOrderAsStaffMutation = {
    cancelOrderAsStaff:
        | { reason: OrderCancelRefusalReason; message: string }
        | { outcome: OrderCancelOutcome };
};

export type OrderCheckDefinitionsQueryVariables = Exact<{ [key: string]: never }>;

export type OrderCheckDefinitionsQuery = {
    checkDefinitions: Array<{
        code: string;
        subjectType: string;
        stages: Array<string>;
        description: string;
        defaultConsequence: string;
        allowedConsequences: Array<string>;
        stageConsequences: any | null;
        stageDefaults: any | null;
        defaultEnabled: any;
    }>;
};

export type OrderCheckPoliciesQueryVariables = Exact<{ [key: string]: never }>;

export type OrderCheckPoliciesQuery = {
    checkPolicies: Array<{
        id: string;
        checkCode: string;
        stage: string;
        branchId: string | null;
        consequence: string;
        recipient: string | null;
        enabled: boolean;
    }>;
};

export type OrderCheckResultFieldsFragment = {
    id: string;
    checkCode: string;
    stage: string | null;
    lineRef: string | null;
    severity: string;
    messageKey: string;
    facts: any;
    computedAt: any;
    stale: boolean;
};

export type OrderCheckResultsQueryVariables = Exact<{
    orderId: Scalars['String']['input'];
}>;

export type OrderCheckResultsQuery = {
    checkResults: Array<{
        id: string;
        checkCode: string;
        stage: string | null;
        lineRef: string | null;
        severity: string;
        messageKey: string;
        facts: any;
        computedAt: any;
        stale: boolean;
    }>;
};

export type RecomputeOrderChecksMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type RecomputeOrderChecksMutation = {
    recomputeOrderChecks: Array<{
        id: string;
        checkCode: string;
        stage: string | null;
        lineRef: string | null;
        severity: string;
        messageKey: string;
        facts: any;
        computedAt: any;
        stale: boolean;
    }>;
};

export type SetOrderDeliveryMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    method: OrderDeliveryMethod;
    tradingPointId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type SetOrderDeliveryMutation = { setOrderDelivery: boolean };

export type OrderDetailQueryVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type OrderDetailQuery = {
    visibleOrders: {
        items: Array<{
            id: string;
            code: string;
            state: string;
            cancellable: boolean;
            orderPlacedAt: any | null;
            createdAt: any;
            creditLimitExceeded: boolean;
            creditOverdue: boolean;
            shippableAmount: any;
            currencyCode: CurrencyCode;
            packagesOnlySales: boolean;
            subTotalWithTax: any;
            shippingWithTax: any;
            totalWithTax: any;
            soldTotalWithTax: any | null;
            payments: Array<{
                id: string;
                method: string;
                state: string;
                metadata: any | null;
            }> | null;
            customFields: {
                reservationState: string | null;
                branchId: string | null;
                isExternal: boolean | null;
                reservationFailureReason: string | null;
                reservationFailureDetail: string | null;
                reservationFailedAt: any | null;
                approvalState: string | null;
                approvalReason: string | null;
                approvalDetail: string | null;
                erpStatus: string | null;
                erpOrderId: string | null;
                erpPaidAmount: number | null;
                erpRegistrationStatus: string | null;
                erpRegistrationDocumentNumber: string | null;
                erpRejectionReasonCode: string | null;
                erpRejectionReasonText: string | null;
                tradingPointId: string | null;
                deliveryAddress: string | null;
            } | null;
            shippingLines: Array<{ shippingMethod: { code: string } }>;
            lineChanges: Array<{
                orderLineId: string;
                ordered: number;
                actual: number;
                events: Array<{
                    kind: string;
                    titleKey: string;
                    subtitleKey: string;
                    quantity: number;
                    remainder: number;
                    documentNumber: string;
                }>;
            }>;
            statusHistory: Array<{
                uuid: string;
                status: string;
                occurredAt: any;
                reference: { name: string; description: string } | null;
            }>;
            lines: Array<{
                id: string;
                quantity: number;
                unitPriceWithTax: any;
                discountedUnitPriceWithTax: any;
                discountedLinePriceWithTax: any;
                featuredAsset: { preview: string } | null;
                productVariant: {
                    id: string;
                    name: string;
                    sku: string;
                    customFields: {
                        unitName: string | null;
                        unitRatioToBase: number | null;
                        unitWeightKg: number | null;
                        unitVolumeM3: number | null;
                    } | null;
                };
                customFields: {
                    manualUnitPrice: number | null;
                    manualPriceReason: string | null;
                } | null;
            }>;
            customer: { firstName: string; lastName: string } | null;
            counterparty: {
                id: string;
                shortName: string;
                inn: string | null;
                assignedManagerId: string | null;
                priceType: string | null;
                tradingPoints: Array<{
                    id: string;
                    name: string;
                    address: string;
                    isActive: boolean;
                    customerStatus: string;
                }>;
            } | null;
        }>;
    };
};

export type RelatedDocumentsQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type RelatedDocumentsQuery = {
    documents: {
        items: Array<{
            id: string;
            type: string;
            number: string;
            status: string;
            issueDate: any;
            orderId: string | null;
        }>;
    };
};

export type OrderLineDiscountsQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderLineDiscountsQuery = {
    orderLineDiscounts: Array<{ orderLineId: string; discountPercent: number | null }>;
};

export type OrderLineAvailabilityFieldsFragment = {
    orderLineId: string;
    needed: number;
    available: number;
    fitting: number;
    limitedBy: string | null;
    warehouseShort: boolean;
    step: number;
    warehouses: Array<{ warehouseErpId: string; name: string | null; free: number }>;
    organizations: Array<{
        id: string;
        name: string | null;
        stock: number;
        hasContract: boolean;
        selling: boolean;
    }>;
};

export type OrderLineAvailabilityQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderLineAvailabilityQuery = {
    orderLineAvailability: Array<{
        orderLineId: string;
        needed: number;
        available: number;
        fitting: number;
        limitedBy: string | null;
        warehouseShort: boolean;
        step: number;
        warehouses: Array<{ warehouseErpId: string; name: string | null; free: number }>;
        organizations: Array<{
            id: string;
            name: string | null;
            stock: number;
            hasContract: boolean;
            selling: boolean;
        }>;
    }>;
};

export type ChangeOrderLineQuantityMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
}>;

export type ChangeOrderLineQuantityMutation = { changeOrderLineQuantity: boolean };

export type RemoveOrderLineMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
}>;

export type RemoveOrderLineMutation = { removeOrderLine: boolean };

export type AddOrderLineBySkuMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    sku: Scalars['String']['input'];
    quantity: Scalars['Int']['input'];
}>;

export type AddOrderLineBySkuMutation = { addOrderLineBySku: boolean };

export type ProductVariantsBySkuQueryVariables = Exact<{
    term: Scalars['String']['input'];
}>;

export type ProductVariantsBySkuQuery = {
    productVariants: { items: Array<{ id: string; sku: string; name: string }> };
};

export type OrderLineIdsBySkuQueryVariables = Exact<{
    orderId: Scalars['String']['input'];
}>;

export type OrderLineIdsBySkuQuery = {
    visibleOrders: {
        items: Array<{
            lines: Array<{
                id: string;
                unitPriceWithTax: any;
                discountedUnitPriceWithTax: any;
                productVariant: { sku: string };
            }>;
        }>;
    };
};

export type SplitOrderLinesByStockMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type SplitOrderLinesByStockMutation = {
    splitOrderLinesByStock: Array<{
        orderLineId: string;
        requested: number;
        kept: number;
        shortfall: number;
    }>;
};

export type OrderLineShortfallsQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderLineShortfallsQuery = {
    orderLineShortfalls: Array<{
        id: string;
        orderLineId: string;
        sku: string | null;
        name: string | null;
        requestedQuantity: number;
        keptQuantity: number;
        shortfallQuantity: number;
        limitedBy: string | null;
        createdAt: any;
    }>;
};

export type OrderLineQuoteQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
    sku: Scalars['String']['input'];
    quantity?: InputMaybe<Scalars['Int']['input']>;
}>;

export type OrderLineQuoteQuery = {
    orderLineQuote: {
        variantId: string;
        sku: string;
        name: string;
        customerPrice: number;
        referencePrice: number;
        unitName: string | null;
        multiple: number;
        available: number;
    };
};

export type OrderPrepaymentApprovalQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderPrepaymentApprovalQuery = {
    orderPrepaymentApproval: { canRequest: boolean; state: string | null };
};

export type RequestOrderPrepaymentApprovalMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type RequestOrderPrepaymentApprovalMutation = {
    requestOrderPrepaymentApproval: { canRequest: boolean; state: string | null };
};

export type OrderProformaInvoicesQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderProformaInvoicesQuery = {
    proformaInvoicesForOrder: Array<{
        id: string;
        number: string;
        version: number;
        displayStatus: string;
        issuedAt: any;
        dueDate: any;
        kind: string;
        salesInvoiceNumber: string | null;
        amount: number;
        currencyCode: string;
        organizationId: string;
        orderChangedDifference: number | null;
        seller: { legalName: string } | null;
        supersedes: { id: string; number: string; version: number } | null;
        supersededBy: { id: string; number: string; version: number } | null;
        document: { status: string; pdfUrl: string | null } | null;
    }>;
};

export type RequestProformaInvoicesForOrderMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type RequestProformaInvoicesForOrderMutation = {
    requestProformaInvoicesForOrder: Array<{ id: string }>;
};

export type WithdrawProformaInvoiceMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type WithdrawProformaInvoiceMutation = { withdrawProformaInvoice: { id: string } };

export type OrderRetroBonusQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderRetroBonusQuery = {
    orderRetroBonus: {
        hasRules: boolean;
        lines: Array<{ orderLineId: string; percent: number; amount: any | null }>;
    };
};

export type OrderStatusesQueryVariables = Exact<{ [key: string]: never }>;

export type OrderStatusesQuery = {
    orderStatuses: Array<{
        code: string;
        name: string;
        rank: number;
        customerGroup: string;
        terminal: boolean;
        warehouseStarted: boolean;
        shipped: boolean;
        delivered: boolean;
        cancelled: boolean;
        rejected: boolean;
    }>;
};

export type OrderListItemFieldsFragment = {
    id: string;
    code: string;
    state: string;
    totalWithTax: any;
    currencyCode: CurrencyCode;
    orderPlacedAt: any | null;
    createdAt: any;
    creditLimitExceeded: boolean;
    creditOverdue: boolean;
    customFields: {
        reservationState: string | null;
        reservationFailureReason: string | null;
        erpStatus: string | null;
        hasCheckFindings: boolean | null;
        placedByAdministratorId: string | null;
    } | null;
    customer: { firstName: string; lastName: string } | null;
    counterparty: {
        shortName: string;
        inn: string | null;
        priceType: string | null;
        assignedManagerId: string | null;
        branchId: string | null;
    } | null;
};

export type OrdersPageQueryVariables = Exact<{
    list?: InputMaybe<OrderListInput>;
    managerId?: InputMaybe<Scalars['ID']['input']>;
    customerId?: InputMaybe<Scalars['ID']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
}>;

export type OrdersPageQuery = {
    visibleOrders: {
        totalItems: number;
        items: Array<{
            id: string;
            code: string;
            state: string;
            totalWithTax: any;
            currencyCode: CurrencyCode;
            orderPlacedAt: any | null;
            createdAt: any;
            creditLimitExceeded: boolean;
            creditOverdue: boolean;
            customFields: {
                reservationState: string | null;
                reservationFailureReason: string | null;
                erpStatus: string | null;
                hasCheckFindings: boolean | null;
                placedByAdministratorId: string | null;
            } | null;
            customer: { firstName: string; lastName: string } | null;
            counterparty: {
                shortName: string;
                inn: string | null;
                priceType: string | null;
                assignedManagerId: string | null;
                branchId: string | null;
            } | null;
        }>;
    };
};

export type OrdersViewCountsQueryVariables = Exact<{
    customerId?: InputMaybe<Scalars['ID']['input']>;
    managerId?: InputMaybe<Scalars['ID']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    all?: InputMaybe<OrderListFilter>;
    awaitingConfirmation?: InputMaybe<OrderListFilter>;
    processing?: InputMaybe<OrderListFilter>;
    awaitingShipment?: InputMaybe<OrderListFilter>;
    rejectedByErp?: InputMaybe<OrderListFilter>;
    reservationFailed?: InputMaybe<OrderListFilter>;
    erpRequirements?: InputMaybe<OrderListFilter>;
    overdue?: InputMaybe<OrderListFilter>;
}>;

export type OrdersViewCountsQuery = {
    all: { totalItems: number };
    awaitingConfirmation: { totalItems: number };
    processing: { totalItems: number };
    awaitingShipment: { totalItems: number };
    rejectedByErp: { totalItems: number };
    reservationFailed: { totalItems: number };
    erpRequirements: { totalItems: number };
    overdue: { totalItems: number };
};

export type TeamMembersQueryVariables = Exact<{ [key: string]: never }>;

export type TeamMembersQuery = {
    teamMembers: Array<{
        id: string;
        firstName: string;
        lastName: string;
        emailAddress: string;
        roleCodes: Array<string>;
    }>;
};

export type BranchesQueryVariables = Exact<{ [key: string]: never }>;

export type BranchesQuery = { branches: Array<{ id: string; erpId: string; name: string }> };

export type OrganizationRequisitesFieldsFragment = {
    id: string;
    erpId: string;
    legalName: string;
    isActive: boolean;
    createdAt: any;
    hasCompleteRequisites: boolean;
};

export type OrganizationsQueryVariables = Exact<{ [key: string]: never }>;

export type OrganizationsQuery = {
    organizationRequisites: Array<{
        id: string;
        erpId: string;
        legalName: string;
        isActive: boolean;
        createdAt: any;
        hasCompleteRequisites: boolean;
    }>;
};

export type PartnerStructureLogQueryVariables = Exact<{
    partnerId: Scalars['ID']['input'];
    take?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
}>;

export type PartnerStructureLogQuery = {
    partnerStructureLog: {
        totalItems: number;
        items: Array<{
            id: string;
            uuid: string;
            operation: string;
            reason: string;
            actorAdministratorId: string | null;
            effectiveDate: string;
            partnerIds: Array<string>;
            counterpartyIds: Array<string>;
            createdAt: any;
        }>;
    };
};

export type MovePartnerCounterpartyMutationVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    toPartnerId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
}>;

export type MovePartnerCounterpartyMutation = { movePartnerCounterparty: { id: string } };

export type SplitPartnerMutationVariables = Exact<{
    partnerId: Scalars['ID']['input'];
    counterpartyIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
    newName: Scalars['String']['input'];
    reason: Scalars['String']['input'];
}>;

export type SplitPartnerMutation = { splitPartner: { id: string } };

export type MergePartnersMutationVariables = Exact<{
    sourcePartnerId: Scalars['ID']['input'];
    targetPartnerId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
}>;

export type MergePartnersMutation = { mergePartners: { id: string } };

export type ResolvePartnerReviewMutationVariables = Exact<{
    partnerId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
}>;

export type ResolvePartnerReviewMutation = { resolvePartnerReview: { id: string } };

export type PartnerLogActorsQueryVariables = Exact<{
    ids?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
}>;

export type PartnerLogActorsQuery = {
    administrators: { items: Array<{ id: string; firstName: string; lastName: string }> };
};

export type PartnerFieldsFragment = {
    id: string;
    uuid: string;
    number: string;
    name: string;
    responsibleAdministratorId: string | null;
    responsibleName: string | null;
    status: string;
    reviewReason: string | null;
    reviewedAt: any | null;
    counterpartyCount: number;
    createdAt: any;
};

export type PartnersPageQueryVariables = Exact<{
    options?: InputMaybe<PartnerListOptions>;
}>;

export type PartnersPageQuery = {
    partners: {
        totalItems: number;
        items: Array<{
            id: string;
            uuid: string;
            number: string;
            name: string;
            responsibleAdministratorId: string | null;
            responsibleName: string | null;
            status: string;
            reviewReason: string | null;
            reviewedAt: any | null;
            counterpartyCount: number;
            createdAt: any;
        }>;
    };
};

export type PartnerCardQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type PartnerCardQuery = {
    partner: {
        id: string;
        uuid: string;
        number: string;
        name: string;
        responsibleAdministratorId: string | null;
        responsibleName: string | null;
        status: string;
        reviewReason: string | null;
        reviewedAt: any | null;
        counterpartyCount: number;
        createdAt: any;
    } | null;
};

export type PartnerCounterpartiesPageQueryVariables = Exact<{
    partnerId: Scalars['ID']['input'];
    take?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
}>;

export type PartnerCounterpartiesPageQuery = {
    partnerCounterparties: {
        totalItems: number;
        items: Array<{
            counterpartyId: string;
            erpId: string;
            name: string;
            inn: string | null;
            kpp: string | null;
            validFrom: string;
        }>;
    };
};

export type PartnerResponsibleCandidatesQueryVariables = Exact<{ [key: string]: never }>;

export type PartnerResponsibleCandidatesQuery = {
    partnerResponsibleCandidates: Array<{ id: string; name: string }>;
};

export type CreatePartnerMutationVariables = Exact<{
    input: PartnerCreateInput;
}>;

export type CreatePartnerMutation = { createPartner: { id: string } };

export type UpdatePartnerMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    input: PartnerInput;
}>;

export type UpdatePartnerMutation = {
    updatePartner: {
        id: string;
        uuid: string;
        number: string;
        name: string;
        responsibleAdministratorId: string | null;
        responsibleName: string | null;
        status: string;
        reviewReason: string | null;
        reviewedAt: any | null;
        counterpartyCount: number;
        createdAt: any;
    };
};

export type LinkPartnerCounterpartyMutationVariables = Exact<{
    partnerId: Scalars['ID']['input'];
    counterpartyId: Scalars['ID']['input'];
}>;

export type LinkPartnerCounterpartyMutation = { linkPartnerCounterparty: { id: string } };

export type UnlinkPartnerCounterpartyMutationVariables = Exact<{
    partnerId: Scalars['ID']['input'];
    counterpartyId: Scalars['ID']['input'];
}>;

export type UnlinkPartnerCounterpartyMutation = { unlinkPartnerCounterparty: { id: string } };

export type PaymentCardQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type PaymentCardQuery = {
    payment: {
        id: string;
        number: string;
        createdAt: any;
        channel: string;
        paymentStatus: string;
        amount: number;
        currencyCode: string;
        providerPaymentId: string;
        customer: { id: string; shortName: string | null; inn: string | null } | null;
        proformaInvoice: {
            id: string;
            number: string;
            version: number;
            amount: number;
            currencyCode: string;
            displayStatus: string;
            dueDate: any;
        } | null;
        order: { code: string; state: string; orderTotal: number; currencyCode: string } | null;
        refunds: Array<{
            id: string;
            number: string;
            amount: number;
            status: string;
            reason: string;
            createdAt: any;
        }>;
    } | null;
};

export type ConfirmPaymentReceivedMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type ConfirmPaymentReceivedMutation = { confirmPaymentReceived: { id: string } };

export type PaymentListItemFieldsFragment = {
    id: string;
    number: string;
    createdAt: any;
    providerPaymentId: string;
    channel: string;
    paymentStatus: string;
    amount: number;
    currencyCode: string;
    proformaInvoiceId: string | null;
    counterpartyId: string | null;
    counterpartyShortName: string | null;
    proformaInvoiceNumber: string | null;
    orderCode: string | null;
};

export type PaymentViewCountsQueryVariables = Exact<{
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    filter?: InputMaybe<PaymentFilterParameter>;
}>;

export type PaymentViewCountsQuery = {
    all: { totalItems: number };
    captured: { totalItems: number };
    pending: { totalItems: number };
    failed: { totalItems: number };
    refunded: { totalItems: number };
};

export type PaymentsPageQueryVariables = Exact<{
    options?: InputMaybe<PaymentListOptions>;
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type PaymentsPageQuery = {
    visiblePayments: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            createdAt: any;
            providerPaymentId: string;
            channel: string;
            paymentStatus: string;
            amount: number;
            currencyCode: string;
            proformaInvoiceId: string | null;
            counterpartyId: string | null;
            counterpartyShortName: string | null;
            proformaInvoiceNumber: string | null;
            orderCode: string | null;
        }>;
    };
};

export type TerritoryPlanCoverageQueryVariables = Exact<{
    type: Scalars['String']['input'];
}>;

export type TerritoryPlanCoverageQuery = {
    territoryPlanCoverage: {
        territories: number;
        planned: number;
        noPlan: number;
        cancelled: number;
        withoutAssignee: number;
        territoriesOutside: number;
        outsideCustomers: number;
        outsidePairs: number;
    };
};

export type TerritoryPlanStatesQueryVariables = Exact<{
    type: Scalars['String']['input'];
    options?: InputMaybe<TerritoryPlanStateListOptions>;
}>;

export type TerritoryPlanStatesQuery = {
    territoryPlanStates: {
        totalItems: number;
        items: Array<{
            territoryId: string;
            territoryName: string;
            channelId: string;
            channelName: string;
            planState: string;
            members: number;
            assignee: string;
            outsideCustomers: number | null;
            outsidePairs: number | null;
        }>;
    };
};

export type TerritoryOutsidePlanCustomersQueryVariables = Exact<{
    type: Scalars['String']['input'];
    options?: InputMaybe<TerritoryOutsidePlanCustomerListOptions>;
}>;

export type TerritoryOutsidePlanCustomersQuery = {
    territoryOutsidePlanCustomers: {
        totalItems: number;
        items: Array<{
            territoryId: string;
            territoryName: string;
            channelId: string;
            channelName: string;
            counterpartyId: string;
            counterpartyName: string;
            since: string | null;
            outsidePairs: number | null;
        }>;
    };
};

export type TerritoryOutsidePlanProductsQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    counterpartyId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type TerritoryOutsidePlanProductsQuery = {
    territoryOutsidePlanProducts: {
        totalItems: number;
        items: Array<{ id: string; name: string; code: string | null; brandName: string | null }>;
    };
};

export type PositionRoleSuggestionFieldsFragment = {
    status: string;
    roleCode: string | null;
    positionName: string | null;
    rules: Array<{
        id: string;
        kind: string;
        positionErpId: string | null;
        keyword: string | null;
        roleCode: string;
        priority: number;
    }>;
};

export type PositionRoleRulesQueryVariables = Exact<{ [key: string]: never }>;

export type PositionRoleRulesQuery = {
    positionRoleRules: Array<{
        id: string;
        kind: string;
        positionErpId: string | null;
        positionName: string | null;
        keyword: string | null;
        roleCode: string;
        priority: number;
        matchCount: number;
        holderCount: number;
    }>;
};

export type PositionRoleProposalQueryVariables = Exact<{ [key: string]: never }>;

export type PositionRoleProposalQuery = {
    positionRoleProposal: {
        positions: Array<{
            positionErpId: string;
            name: string;
            roleCode: string;
            holderCount: number;
            agreeCount: number;
            currentRoleCode: string | null;
        }>;
        conflicts: Array<{
            positionErpId: string;
            name: string;
            holderCount: number;
            votes: Array<{ roleCode: string; count: number }>;
        }>;
        keywords: Array<{
            keyword: string;
            roleCode: string;
            priority: number;
            holderCount: number;
            agreeCount: number;
            matchCount: number;
            ambiguousCount: number;
        }>;
    };
};

export type PositionRoleSuggestionForNameQueryVariables = Exact<{
    name: Scalars['String']['input'];
}>;

export type PositionRoleSuggestionForNameQuery = {
    positionRoleSuggestionForName: {
        status: string;
        roleCode: string | null;
        positionName: string | null;
        rules: Array<{
            id: string;
            kind: string;
            positionErpId: string | null;
            keyword: string | null;
            roleCode: string;
            priority: number;
        }>;
    };
};

export type SetPositionRoleRuleMutationVariables = Exact<{
    input: PositionRoleRuleInput;
}>;

export type SetPositionRoleRuleMutation = { setPositionRoleRule: boolean };

export type DeletePositionRoleRuleMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type DeletePositionRoleRuleMutation = { deletePositionRoleRule: boolean };

export type PowerOfAttorneyRowFieldsFragment = {
    id: string;
    number: string;
    holderName: string;
    validFrom: any | null;
    validUntil: any | null;
    status: string;
    scanId: string | null;
    hasScan: boolean;
    contractId: string | null;
    contractName: string | null;
    counterpartyId: string | null;
    counterpartyName: string | null;
    contractDeleted: boolean;
};

export type PowersOfAttorneyPageQueryVariables = Exact<{
    list?: InputMaybe<PowerOfAttorneyListInput>;
}>;

export type PowersOfAttorneyPageQuery = {
    page: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            holderName: string;
            validFrom: any | null;
            validUntil: any | null;
            status: string;
            scanId: string | null;
            hasScan: boolean;
            contractId: string | null;
            contractName: string | null;
            counterpartyId: string | null;
            counterpartyName: string | null;
            contractDeleted: boolean;
        }>;
    };
};

export type PowerOfAttorneyFilterSuggestionsQueryVariables = Exact<{
    field: Scalars['String']['input'];
    prefix: Scalars['String']['input'];
}>;

export type PowerOfAttorneyFilterSuggestionsQuery = {
    powerOfAttorneyFilterSuggestions: Array<string>;
};

export type RequestPriceAdjustmentMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    orderLineId: Scalars['ID']['input'];
    requestedPrice: Scalars['Int']['input'];
    justification?: InputMaybe<Scalars['String']['input']>;
}>;

export type RequestPriceAdjustmentMutation = { requestPriceAdjustment: { decision: string } };

export type PriceTypeGapCounterpartiesQueryVariables = Exact<{
    take?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
}>;

export type PriceTypeGapCounterpartiesQuery = {
    priceTypeGapCounterparties: {
        totalItems: number;
        items: Array<{
            id: string;
            shortName: string;
            legalName: string;
            inn: string | null;
            mainContractId: string | null;
            reason: string;
        }>;
    };
};

export type ProformaInvoiceListItemFieldsFragment = {
    id: string;
    number: string;
    version: number;
    createdAt: any;
    orderId: string | null;
    counterpartyId: string;
    counterpartyShortName: string | null;
    amount: number;
    currencyCode: string;
    displayStatus: string;
    issuedAt: any;
    dueDate: any;
    branchId: string | null;
    supersededBy: { number: string; version: number } | null;
    order: { code: string } | null;
};

export type ProformaInvoicesPageQueryVariables = Exact<{
    options?: InputMaybe<ProformaInvoiceListOptions>;
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type ProformaInvoicesPageQuery = {
    visibleProformaInvoices: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            version: number;
            createdAt: any;
            orderId: string | null;
            counterpartyId: string;
            counterpartyShortName: string | null;
            amount: number;
            currencyCode: string;
            displayStatus: string;
            issuedAt: any;
            dueDate: any;
            branchId: string | null;
            supersededBy: { number: string; version: number } | null;
            order: { code: string } | null;
        }>;
    };
};

export type ProformaInvoiceViewCountsQueryVariables = Exact<{
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    filter?: InputMaybe<ProformaInvoiceFilterParameter>;
}>;

export type ProformaInvoiceViewCountsQuery = {
    all: { totalItems: number };
    current: { totalItems: number };
    superseded: { totalItems: number };
    cancelled: { totalItems: number };
};

export type ProformaInvoiceOutstandingBalanceQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
}>;

export type ProformaInvoiceOutstandingBalanceQuery = {
    proformaInvoiceOutstandingBalance: { amount: number; currencyCode: string } | null;
};

export type ProformaCardVersionFieldsFragment = {
    id: string;
    number: string;
    version: number;
    kind: string;
    displayStatus: string;
    amount: number;
    issuedAt: any;
    lines: Array<{
        quantity: number;
        linePriceWithTax: number;
        discountAmount: number;
        productVariant: { name: string; sku: string };
    }>;
};

export type ProformaInvoiceCardQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type ProformaInvoiceCardQuery = {
    proformaInvoice: {
        status: string;
        orderId: string | null;
        counterpartyId: string;
        counterpartyShortName: string | null;
        currencyCode: string;
        dueDate: any;
        salesInvoiceNumber: string | null;
        contractName: string | null;
        id: string;
        number: string;
        version: number;
        kind: string;
        displayStatus: string;
        amount: number;
        issuedAt: any;
        order: { id: string; code: string } | null;
        seller: { legalName: string; inn: string | null; kpp: string | null } | null;
        document: { status: string; pdfUrl: string | null } | null;
        lines: Array<{
            unitPriceWithTax: number;
            quantity: number;
            linePriceWithTax: number;
            discountAmount: number;
            productVariant: { name: string; sku: string };
        }>;
        payments: Array<{
            id: string;
            number: string;
            createdAt: any;
            channel: string;
            paymentStatus: string;
            amount: number;
        }>;
        versions: Array<{
            id: string;
            number: string;
            version: number;
            kind: string;
            displayStatus: string;
            amount: number;
            issuedAt: any;
            lines: Array<{
                quantity: number;
                linePriceWithTax: number;
                discountAmount: number;
                productVariant: { name: string; sku: string };
            }>;
        }>;
    } | null;
};

export type OrderReservationFieldsFragment = {
    id: string;
    orderLineId: string;
    productVariantId: string;
    quantity: number;
    status: string;
    reservedAt: any;
    expiresAt: any;
    releasedAt: any | null;
};

export type OrderReservationsQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderReservationsQuery = {
    orderReservations: Array<{
        id: string;
        orderLineId: string;
        productVariantId: string;
        quantity: number;
        status: string;
        reservedAt: any;
        expiresAt: any;
        releasedAt: any | null;
    }>;
};

export type ConfirmOrderMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    reservationDays: Scalars['Int']['input'];
    justification?: InputMaybe<Scalars['String']['input']>;
}>;

export type ConfirmOrderMutation = {
    confirmOrder: Array<{
        id: string;
        orderLineId: string;
        productVariantId: string;
        quantity: number;
        status: string;
        reservedAt: any;
        expiresAt: any;
        releasedAt: any | null;
    }>;
};

export type ReleaseOrderReservationMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type ReleaseOrderReservationMutation = { releaseOrderReservation: number };

export type ReservationTermRequestFieldsFragment = {
    id: string;
    number: string;
    kind: string;
    status: string;
    requestedDays: number;
    totalDays: number;
    currentExpiresAt: any | null;
    targetExpiresAt: any | null;
    justification: string | null;
    statusReason: string | null;
    failureCode: string | null;
    applyOutcome: string | null;
    createdAt: any;
    approvalUrl: string | null;
};

export type OrderReservationTermRequestsQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderReservationTermRequestsQuery = {
    orderReservationTermRequests: Array<{
        id: string;
        number: string;
        kind: string;
        status: string;
        requestedDays: number;
        totalDays: number;
        currentExpiresAt: any | null;
        targetExpiresAt: any | null;
        justification: string | null;
        statusReason: string | null;
        failureCode: string | null;
        applyOutcome: string | null;
        createdAt: any;
        approvalUrl: string | null;
    }>;
};

export type OrderReservationEndsQueryVariables = Exact<{
    orderIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type OrderReservationEndsQuery = {
    orderReservationEnds: Array<{ orderId: string; endsAt: any }>;
};

export type ExtendOrderReservationMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    newEndDate: Scalars['String']['input'];
    justification: Scalars['String']['input'];
}>;

export type ExtendOrderReservationMutation = {
    extendOrderReservation: {
        id: string;
        number: string;
        kind: string;
        status: string;
        requestedDays: number;
        totalDays: number;
        currentExpiresAt: any | null;
        targetExpiresAt: any | null;
        justification: string | null;
        statusReason: string | null;
        failureCode: string | null;
        applyOutcome: string | null;
        createdAt: any;
        approvalUrl: string | null;
    };
};

export type ResendReservationTermRequestMutationVariables = Exact<{
    requestId: Scalars['ID']['input'];
}>;

export type ResendReservationTermRequestMutation = {
    resendReservationTermRequest: {
        id: string;
        number: string;
        kind: string;
        status: string;
        requestedDays: number;
        totalDays: number;
        currentExpiresAt: any | null;
        targetExpiresAt: any | null;
        justification: string | null;
        statusReason: string | null;
        failureCode: string | null;
        applyOutcome: string | null;
        createdAt: any;
        approvalUrl: string | null;
    };
};

export type AvailableStockQueryVariables = Exact<{
    productVariantId: Scalars['ID']['input'];
    orderId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type AvailableStockQuery = { availableStock: number };

export type OrderContractOptionFieldsFragment = {
    erpId: string;
    name: string | null;
    organizationId: string;
    organizationName: string | null;
    paymentKind: string | null;
    isMain: boolean;
    isSelected: boolean;
};

export type OrderContractsQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderContractsQuery = {
    orderContracts: Array<{
        erpId: string;
        name: string | null;
        organizationId: string;
        organizationName: string | null;
        paymentKind: string | null;
        isMain: boolean;
        isSelected: boolean;
    }>;
};

export type SetOrderContractMutationVariables = Exact<{
    orderId: Scalars['ID']['input'];
    contractId: Scalars['String']['input'];
}>;

export type SetOrderContractMutation = {
    setOrderContract: Array<{
        erpId: string;
        name: string | null;
        organizationId: string;
        organizationName: string | null;
        paymentKind: string | null;
        isMain: boolean;
        isSelected: boolean;
    }>;
};

export type OrderReservationDetailsQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderReservationDetailsQuery = {
    orderReservationDetails: Array<{
        orderLineId: string;
        productVariantId: string;
        sku: string;
        source: ReservationSource;
        quantity: number;
        until: any | null;
        status: string;
    }>;
};

export type OrderConfirmabilityQueryVariables = Exact<{
    orderId: Scalars['ID']['input'];
}>;

export type OrderConfirmabilityQuery = {
    orderConfirmability: { allowed: boolean; reasons: Array<OrderConfirmBlocker> };
};

export type SalesAmountFieldsFragment = {
    amount: string;
    amountExcludingVatBasis: string;
    documentCount: number;
    documentsWithoutAmount: number;
};

export type SalesAnalyticsQueryVariables = Exact<{
    input: SalesAnalyticsInput;
}>;

export type SalesAnalyticsQuery = {
    salesAnalytics: {
        state: OrderAnalyticsState;
        limitedToVisibleCustomers: boolean;
        correctionsWithoutEffect: number;
        unresolvedCurrencies: Array<string>;
        rows: Array<{
            periodStart: any | null;
            dimensionId: string;
            label: string;
            currency: string;
            sales: {
                amount: string;
                amountExcludingVatBasis: string;
                documentCount: number;
                documentsWithoutAmount: number;
            };
            returns: {
                amount: string;
                amountExcludingVatBasis: string;
                documentCount: number;
                documentsWithoutAmount: number;
            };
            corrections: {
                amount: string;
                amountExcludingVatBasis: string;
                documentCount: number;
                documentsWithoutAmount: number;
            };
            netSales: {
                amount: string;
                amountExcludingVatBasis: string;
                documentCount: number;
                documentsWithoutAmount: number;
            };
        }>;
    };
};

export type SalesChannelFieldsFragment = {
    id: string;
    uuid: string;
    name: string;
    active: boolean;
    territoryCount: number;
};

export type SalesChannelsQueryVariables = Exact<{
    options?: InputMaybe<SalesChannelListOptions>;
}>;

export type SalesChannelsQuery = {
    salesChannels: {
        totalItems: number;
        items: Array<{
            id: string;
            uuid: string;
            name: string;
            active: boolean;
            territoryCount: number;
        }>;
    };
};

export type CreateSalesChannelMutationVariables = Exact<{
    name: Scalars['String']['input'];
}>;

export type CreateSalesChannelMutation = {
    createSalesChannel: {
        id: string;
        uuid: string;
        name: string;
        active: boolean;
        territoryCount: number;
    };
};

export type RenameSalesChannelMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    name: Scalars['String']['input'];
}>;

export type RenameSalesChannelMutation = {
    renameSalesChannel: {
        id: string;
        uuid: string;
        name: string;
        active: boolean;
        territoryCount: number;
    };
};

export type SetSalesChannelActiveMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    active: Scalars['Boolean']['input'];
}>;

export type SetSalesChannelActiveMutation = {
    setSalesChannelActive: {
        id: string;
        uuid: string;
        name: string;
        active: boolean;
        territoryCount: number;
    };
};

export type SalesPlanTransferChangesQueryVariables = Exact<{
    planId: Scalars['ID']['input'];
}>;

export type SalesPlanTransferChangesQuery = {
    salesPlanTransferChanges: Array<{
        id: string;
        kind: SalesPlanChangeKind;
        territoryName: string;
        effectiveFrom: string;
        customers: number;
        products: number;
        canDismiss: boolean;
    }>;
};

export type SalesPlanDismissedChangesQueryVariables = Exact<{
    planId: Scalars['ID']['input'];
}>;

export type SalesPlanDismissedChangesQuery = {
    salesPlanDismissedChanges: Array<{
        id: string;
        kind: SalesPlanChangeKind;
        territoryName: string;
        effectiveFrom: string;
        customers: number;
        products: number;
        comment: string;
        dismissedByName: string | null;
        dismissedAt: any;
    }>;
};

export type SalesPlanCountSplitQueryVariables = Exact<{
    planId: Scalars['ID']['input'];
    lineId: Scalars['ID']['input'];
    kpiCode: Scalars['String']['input'];
    month: Scalars['String']['input'];
    by: SalesPlanCountSplitBy;
}>;

export type SalesPlanCountSplitQuery = {
    salesPlanCountSplit: {
        unavailableReason: string | null;
        rows: Array<{ valueId: string | null; name: string; activeUnits: number }>;
    };
};

export type SalesPlanCreatableDepartmentsQueryVariables = Exact<{
    periodStart: Scalars['DateTime']['input'];
    periodEnd: Scalars['DateTime']['input'];
}>;

export type SalesPlanCreatableDepartmentsQuery = {
    salesPlanCreatableDepartments: Array<{
        erpId: string;
        name: string;
        planExists: boolean;
        existingPlanId: string | null;
    }>;
};

export type CreateSalesPlanMutationVariables = Exact<{
    input: CreateSalesPlanInput;
}>;

export type CreateSalesPlanMutation = { createSalesPlan: { id: string; number: string } };

export type SalesPlanFrozenCustomersQueryVariables = Exact<{
    versionId: Scalars['ID']['input'];
    metric: Scalars['String']['input'];
    options?: InputMaybe<SalesPlanFrozenCustomerListOptions>;
}>;

export type SalesPlanFrozenCustomersQuery = {
    salesPlanFrozenCustomers: {
        totalItems: number;
        items: Array<{
            id: string;
            customerId: string | null;
            customerName: string | null;
            member: boolean;
            lineId: string | null;
            amount: any | null;
            proposalAmount: any | null;
        }>;
    };
};

export type SalesPlanFrozenPairsQueryVariables = Exact<{
    versionId: Scalars['ID']['input'];
    options?: InputMaybe<SalesPlanFrozenPairListOptions>;
}>;

export type SalesPlanFrozenPairsQuery = {
    salesPlanFrozenPairs: {
        territoryType: string | null;
        totalItems: number;
        items: Array<{
            id: string;
            customerErpId: string;
            customerId: string | null;
            customerName: string | null;
            productErpId: string;
            productName: string | null;
            productCode: string | null;
            productTerritoryId: string;
            productTerritoryName: string | null;
            validFrom: string;
            validTo: string | null;
        }>;
        productTerritories: Array<{ id: string; name: string }>;
    };
};

export type SalesPlanLineFactsQueryVariables = Exact<{
    versionId: Scalars['ID']['input'];
    lineIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type SalesPlanLineFactsQuery = {
    salesPlanLineFacts: {
        rows: Array<{
            lineId: string;
            fact: any | null;
            gap: any | null;
            unavailableReason: string | null;
            linesWithoutVat: boolean;
            coverage: { linesTotal: number; linesWithCost: number; linesEstimated: number } | null;
        }>;
    };
};

export type SalesPlanKpiFieldsFragment = {
    code: string;
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
    factAvailable: boolean;
    validFrom: any | null;
    validTo: any | null;
    active: boolean;
    definitionVersion: number;
    count: { countingUnit: string; thresholdAmount: any | null } | null;
    filters: Array<{ dimension: SalesSliceDimension; setCode: string; setName: string }>;
};

export type SalesPlanKpisQueryVariables = Exact<{
    includeInactive?: InputMaybe<Scalars['Boolean']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
}>;

export type SalesPlanKpisQuery = {
    salesPlanKpis: Array<{
        code: string;
        name: string;
        unit: string;
        additive: boolean;
        factSource: string | null;
        factAvailable: boolean;
        validFrom: any | null;
        validTo: any | null;
        active: boolean;
        definitionVersion: number;
        count: { countingUnit: string; thresholdAmount: any | null } | null;
        filters: Array<{ dimension: SalesSliceDimension; setCode: string; setName: string }>;
    }>;
};

export type CreateSalesPlanKpiMutationVariables = Exact<{
    input: SalesPlanKpiInput;
}>;

export type CreateSalesPlanKpiMutation = {
    createSalesPlanKpi: {
        code: string;
        name: string;
        unit: string;
        additive: boolean;
        factSource: string | null;
        factAvailable: boolean;
        validFrom: any | null;
        validTo: any | null;
        active: boolean;
        definitionVersion: number;
        count: { countingUnit: string; thresholdAmount: any | null } | null;
        filters: Array<{ dimension: SalesSliceDimension; setCode: string; setName: string }>;
    };
};

export type UpdateSalesPlanKpiMutationVariables = Exact<{
    code: Scalars['String']['input'];
    input: SalesPlanKpiInput;
}>;

export type UpdateSalesPlanKpiMutation = {
    updateSalesPlanKpi: {
        code: string;
        name: string;
        unit: string;
        additive: boolean;
        factSource: string | null;
        factAvailable: boolean;
        validFrom: any | null;
        validTo: any | null;
        active: boolean;
        definitionVersion: number;
        count: { countingUnit: string; thresholdAmount: any | null } | null;
        filters: Array<{ dimension: SalesSliceDimension; setCode: string; setName: string }>;
    };
};

export type SetSalesPlanKpiActiveMutationVariables = Exact<{
    code: Scalars['String']['input'];
    active: Scalars['Boolean']['input'];
}>;

export type SetSalesPlanKpiActiveMutation = {
    setSalesPlanKpiActive: {
        code: string;
        name: string;
        unit: string;
        additive: boolean;
        factSource: string | null;
        factAvailable: boolean;
        validFrom: any | null;
        validTo: any | null;
        active: boolean;
        definitionVersion: number;
        count: { countingUnit: string; thresholdAmount: any | null } | null;
        filters: Array<{ dimension: SalesSliceDimension; setCode: string; setName: string }>;
    };
};

export type SalesPlanVersionKpisQueryVariables = Exact<{
    versionId: Scalars['ID']['input'];
}>;

export type SalesPlanVersionKpisQuery = {
    salesPlanVersionKpis: Array<{
        code: string;
        name: string;
        unit: string;
        additive: boolean;
        factSource: string | null;
        definitionVersion: number;
        count: { countingUnit: string; thresholdAmount: any | null } | null;
        filters: Array<{
            dimension: SalesSliceDimension;
            setCode: string;
            setName: string;
            memberCount: number;
            ruleCount: number;
        }>;
    }>;
};

export type SalesPlanListFieldsFragment = {
    id: string;
    number: string;
    periodStart: any;
    periodEnd: any;
    departmentErpId: string;
    departmentName: string | null;
    territoryId: string | null;
    warnings: Array<string>;
    ownerName: string | null;
    effectiveVersionId: string | null;
    canEdit: boolean;
    canEditLines: boolean;
    canRevise: boolean;
    createdAt: any;
    latestVersion: {
        id: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
    };
};

export type SalesPlanVersionFieldsFragment = {
    id: string;
    planId: string;
    versionNumber: number;
    number: string;
    status: SalesPlanVersionStatus;
    basis: SalesPlanBasis;
    justification: string | null;
    submittedAt: any | null;
    decidedAt: any | null;
    createdAt: any;
};

export type SalesPlanLineFieldsFragment = {
    id: string;
    parentLineId: string | null;
    kind: SalesPlanLineKind;
    subjectId: string;
    subjectName: string | null;
    metric: string;
    targetAmount: any;
    proposalAmount: any | null;
    amount: any;
    allocated: any;
    remainder: any;
    editable: boolean;
    proposable: boolean;
    canAddChildren: boolean;
    totalBase: number | null;
};

export type SalesPlansPageQueryVariables = Exact<{
    options?: InputMaybe<SalesPlanListOptions>;
}>;

export type SalesPlansPageQuery = {
    salesPlans: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            periodStart: any;
            periodEnd: any;
            departmentErpId: string;
            departmentName: string | null;
            territoryId: string | null;
            warnings: Array<string>;
            ownerName: string | null;
            effectiveVersionId: string | null;
            canEdit: boolean;
            canEditLines: boolean;
            canRevise: boolean;
            createdAt: any;
            latestVersion: {
                id: string;
                versionNumber: number;
                number: string;
                status: SalesPlanVersionStatus;
                basis: SalesPlanBasis;
            };
        }>;
    };
};

export type SalesPlanStatusCountsQueryVariables = Exact<{
    options?: InputMaybe<SalesPlanListOptions>;
}>;

export type SalesPlanStatusCountsQuery = {
    counts: Array<{ status: SalesPlanVersionStatus; count: number }>;
};

export type SalesPlanCardQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type SalesPlanCardQuery = {
    salesPlan: {
        uuid: string;
        ownerAdministratorId: string | null;
        parentPlanId: string | null;
        id: string;
        number: string;
        periodStart: any;
        periodEnd: any;
        departmentErpId: string;
        departmentName: string | null;
        territoryId: string | null;
        warnings: Array<string>;
        ownerName: string | null;
        effectiveVersionId: string | null;
        canEdit: boolean;
        canEditLines: boolean;
        canRevise: boolean;
        createdAt: any;
        latestVersion: {
            id: string;
            versionNumber: number;
            number: string;
            status: SalesPlanVersionStatus;
            basis: SalesPlanBasis;
        };
    } | null;
    salesPlanVersions: Array<{
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    }>;
};

export type SalesPlanLinesQueryVariables = Exact<{
    versionId: Scalars['ID']['input'];
    metric: Scalars['String']['input'];
    parentLineId?: InputMaybe<Scalars['ID']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type SalesPlanLinesQuery = {
    salesPlanLines: Array<{
        id: string;
        parentLineId: string | null;
        kind: SalesPlanLineKind;
        subjectId: string;
        subjectName: string | null;
        metric: string;
        targetAmount: any;
        proposalAmount: any | null;
        amount: any;
        allocated: any;
        remainder: any;
        editable: boolean;
        proposable: boolean;
        canAddChildren: boolean;
        totalBase: number | null;
    }>;
};

export type SalesPlanFactQueryVariables = Exact<{
    versionId: Scalars['ID']['input'];
}>;

export type SalesPlanFactQuery = {
    salesPlanFact: {
        versionId: string;
        basis: SalesPlanBasis;
        rows: Array<{
            lineId: string;
            metric: string;
            plan: any;
            fact: any | null;
            gap: any | null;
            outsideFact: any | null;
            unavailableReason: string | null;
            rangeChangedOn: string | null;
            linesWithoutVat: boolean;
            factMonth: string | null;
            factBase: number | null;
            computedAt: any;
            coverage: { linesTotal: number; linesWithCost: number; linesEstimated: number } | null;
            months: Array<{
                month: string;
                fact: number | null;
                base: number | null;
                unavailableReason: string | null;
            }> | null;
        }>;
    };
};

export type SalesPlanRangeChangesQueryVariables = Exact<{
    planId: Scalars['ID']['input'];
}>;

export type SalesPlanRangeChangesQuery = {
    salesPlanRangeChanges: Array<{
        id: string;
        productTerritoryId: string;
        productTerritoryName: string;
        effectiveFrom: string;
        customers: number;
        products: number;
        canDismiss: boolean;
    }>;
};

export type DismissSalesPlanRangeChangeMutationVariables = Exact<{
    planId: Scalars['ID']['input'];
    changeUuid: Scalars['String']['input'];
    comment: Scalars['String']['input'];
}>;

export type DismissSalesPlanRangeChangeMutation = { dismissSalesPlanRangeChange: boolean };

export type SalesPlanRangeSuggestionsQueryVariables = Exact<{
    versionId: Scalars['ID']['input'];
}>;

export type SalesPlanRangeSuggestionsQuery = {
    salesPlanRangeSuggestions: Array<{
        lineId: string;
        subjectId: string;
        subjectName: string | null;
        metric: string;
        previousAmount: any;
        suggestedAmount: any;
    }>;
};

export type SalesPlanVersionDiffQueryVariables = Exact<{
    fromVersionId: Scalars['ID']['input'];
    toVersionId: Scalars['ID']['input'];
}>;

export type SalesPlanVersionDiffQuery = {
    salesPlanVersionDiff: Array<{
        lineId: string;
        kind: SalesPlanLineKind;
        subjectId: string;
        metric: string;
        before: any | null;
        after: any | null;
    }>;
};

export type ReviseSalesPlanMutationVariables = Exact<{
    planId: Scalars['ID']['input'];
    justification?: InputMaybe<Scalars['String']['input']>;
}>;

export type ReviseSalesPlanMutation = {
    reviseSalesPlan: {
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    };
};

export type RefreshSalesPlanCompositionMutationVariables = Exact<{
    versionId: Scalars['ID']['input'];
    confirmDrop?: InputMaybe<Scalars['String']['input']>;
}>;

export type RefreshSalesPlanCompositionMutation = {
    refreshSalesPlanComposition: {
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    };
};

export type SubmitSalesPlanVersionMutationVariables = Exact<{
    versionId: Scalars['ID']['input'];
    acknowledgedRangeChanges?: InputMaybe<
        Array<Scalars['String']['input']> | Scalars['String']['input']
    >;
}>;

export type SubmitSalesPlanVersionMutation = {
    submitSalesPlanVersion: {
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    };
};

export type CancelSalesPlanDraftMutationVariables = Exact<{
    versionId: Scalars['ID']['input'];
}>;

export type CancelSalesPlanDraftMutation = {
    cancelSalesPlanDraft: {
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    };
};

export type ProposeSalesPlanLinesMutationVariables = Exact<{
    versionId: Scalars['ID']['input'];
    proposals: Array<SalesPlanLineProposalInput> | SalesPlanLineProposalInput;
}>;

export type ProposeSalesPlanLinesMutation = {
    proposeSalesPlanLines: {
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    };
};

export type UpdateSalesPlanLinesMutationVariables = Exact<{
    versionId: Scalars['ID']['input'];
    changes: Array<SalesPlanLineChangeInput> | SalesPlanLineChangeInput;
}>;

export type UpdateSalesPlanLinesMutation = {
    updateSalesPlanLines: {
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    };
};

export type SalesPlanSubjectOptionsQueryVariables = Exact<{
    kind: SalesPlanLineKind;
    search?: InputMaybe<Scalars['String']['input']>;
}>;

export type SalesPlanSubjectOptionsQuery = {
    salesPlanSubjectOptions: Array<{ subjectId: string; name: string }>;
};

export type ChangeSalesPlanLinesUnderMutationVariables = Exact<{
    versionId: Scalars['ID']['input'];
    parentLineId: Scalars['ID']['input'];
    upserts: Array<SalesPlanLineUpsertInput> | SalesPlanLineUpsertInput;
    removeLineIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type ChangeSalesPlanLinesUnderMutation = {
    changeSalesPlanLinesUnder: {
        id: string;
        planId: string;
        versionNumber: number;
        number: string;
        status: SalesPlanVersionStatus;
        basis: SalesPlanBasis;
        justification: string | null;
        submittedAt: any | null;
        decidedAt: any | null;
        createdAt: any;
    };
};

export type SalesPlanCapabilitiesQueryVariables = Exact<{ [key: string]: never }>;

export type SalesPlanCapabilitiesQuery = { salesPlanCapabilities: { canCreate: boolean } };

export type SalesPlanCancellationFieldsFragment = {
    id: string;
    number: string;
    versionId: string;
    status: SalesPlanCancellationStatus;
    reason: string | null;
    comment: string | null;
    auto: boolean;
    createdAt: any;
    decidedAt: any | null;
};

export type SalesPlanCancellationStateQueryVariables = Exact<{
    planId: Scalars['ID']['input'];
}>;

export type SalesPlanCancellationStateQuery = {
    salesPlanCancellationState: {
        canCancel: boolean;
        blockedReason: string | null;
        cancellation: {
            id: string;
            number: string;
            versionId: string;
            status: SalesPlanCancellationStatus;
            reason: string | null;
            comment: string | null;
            auto: boolean;
            createdAt: any;
            decidedAt: any | null;
        } | null;
    };
};

export type RequestSalesPlanCancellationMutationVariables = Exact<{
    planId: Scalars['ID']['input'];
    reason: Scalars['String']['input'];
}>;

export type RequestSalesPlanCancellationMutation = {
    requestSalesPlanCancellation: {
        id: string;
        number: string;
        versionId: string;
        status: SalesPlanCancellationStatus;
        reason: string | null;
        comment: string | null;
        auto: boolean;
        createdAt: any;
        decidedAt: any | null;
    };
};

export type SalesSliceSetFieldsFragment = {
    id: string;
    code: string;
    name: string;
    dimension: SalesSliceDimension;
    activeMemberCount: number;
    activeRuleCount: number;
    createdAt: any;
    status: string;
    approval: {
        number: string;
        status: string;
        comment: string | null;
        decidedAt: any | null;
    } | null;
};

export type SalesSliceMemberFieldsFragment = {
    id: string;
    setId: string;
    subjectId: string;
    subjectName: string | null;
    validFrom: any;
    validTo: any | null;
};

export type SalesSliceSetsPageQueryVariables = Exact<{
    options?: InputMaybe<SalesSliceSetListOptions>;
}>;

export type SalesSliceSetsPageQuery = {
    salesSliceSets: {
        totalItems: number;
        items: Array<{
            id: string;
            code: string;
            name: string;
            dimension: SalesSliceDimension;
            activeMemberCount: number;
            activeRuleCount: number;
            createdAt: any;
            status: string;
            approval: {
                number: string;
                status: string;
                comment: string | null;
                decidedAt: any | null;
            } | null;
        }>;
    };
};

export type SalesSliceSetOptionsQueryVariables = Exact<{ [key: string]: never }>;

export type SalesSliceSetOptionsQuery = {
    salesSliceSets: {
        items: Array<{
            code: string;
            name: string;
            dimension: SalesSliceDimension;
            status: string;
        }>;
    };
};

export type SalesSliceSetCardQueryVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type SalesSliceSetCardQuery = {
    salesSliceSet: {
        id: string;
        code: string;
        name: string;
        dimension: SalesSliceDimension;
        activeMemberCount: number;
        activeRuleCount: number;
        createdAt: any;
        status: string;
        approval: {
            number: string;
            status: string;
            comment: string | null;
            decidedAt: any | null;
        } | null;
    };
};

export type SalesSliceSetMembersQueryVariables = Exact<{
    setId: Scalars['ID']['input'];
    options?: InputMaybe<SalesSliceMemberListOptions>;
}>;

export type SalesSliceSetMembersQuery = {
    salesSliceSetMembers: {
        totalItems: number;
        items: Array<{
            id: string;
            setId: string;
            subjectId: string;
            subjectName: string | null;
            validFrom: any;
            validTo: any | null;
        }>;
    };
};

export type SalesSliceSubjectOptionsQueryVariables = Exact<{
    dimension: SalesSliceDimension;
    search?: InputMaybe<Scalars['String']['input']>;
}>;

export type SalesSliceSubjectOptionsQuery = {
    salesSliceSubjectOptions: Array<{ subjectId: string; name: string }>;
};

export type CreateSalesSliceSetMutationVariables = Exact<{
    input: CreateSalesSliceSetInput;
}>;

export type CreateSalesSliceSetMutation = {
    createSalesSliceSet: {
        id: string;
        code: string;
        name: string;
        dimension: SalesSliceDimension;
        activeMemberCount: number;
        activeRuleCount: number;
        createdAt: any;
        status: string;
        approval: {
            number: string;
            status: string;
            comment: string | null;
            decidedAt: any | null;
        } | null;
    };
};

export type RenameSalesSliceSetMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    name: Scalars['String']['input'];
}>;

export type RenameSalesSliceSetMutation = {
    renameSalesSliceSet: {
        id: string;
        code: string;
        name: string;
        dimension: SalesSliceDimension;
        activeMemberCount: number;
        activeRuleCount: number;
        createdAt: any;
        status: string;
        approval: {
            number: string;
            status: string;
            comment: string | null;
            decidedAt: any | null;
        } | null;
    };
};

export type RequestSalesSliceSetApprovalMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type RequestSalesSliceSetApprovalMutation = {
    requestSalesSliceSetApproval: {
        id: string;
        code: string;
        name: string;
        dimension: SalesSliceDimension;
        activeMemberCount: number;
        activeRuleCount: number;
        createdAt: any;
        status: string;
        approval: {
            number: string;
            status: string;
            comment: string | null;
            decidedAt: any | null;
        } | null;
    };
};

export type AddSalesSliceMembersMutationVariables = Exact<{
    setId: Scalars['ID']['input'];
    members: Array<SalesSliceMemberInput> | SalesSliceMemberInput;
}>;

export type AddSalesSliceMembersMutation = {
    addSalesSliceMembers: Array<{
        id: string;
        setId: string;
        subjectId: string;
        subjectName: string | null;
        validFrom: any;
        validTo: any | null;
    }>;
};

export type EndSalesSliceMemberMutationVariables = Exact<{
    memberId: Scalars['ID']['input'];
    validTo: Scalars['DateTime']['input'];
}>;

export type EndSalesSliceMemberMutation = {
    endSalesSliceMember: {
        id: string;
        setId: string;
        subjectId: string;
        subjectName: string | null;
        validFrom: any;
        validTo: any | null;
    };
};

export type RemoveSalesSliceMemberMutationVariables = Exact<{
    memberId: Scalars['ID']['input'];
}>;

export type RemoveSalesSliceMemberMutation = { removeSalesSliceMember: boolean };

export type MySessionsQueryVariables = Exact<{ [key: string]: never }>;

export type MySessionsQuery = {
    mySessions: Array<{
        id: string;
        userAgent: string | null;
        deviceLabel: string;
        createdAt: any;
        expires: any;
        current: boolean;
    }>;
};

export type EndSessionMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type EndSessionMutation = { endSession: boolean };

export type EndAllSessionsMutationVariables = Exact<{ [key: string]: never }>;

export type EndAllSessionsMutation = { endAllSessions: boolean };

export type MySignInSettingsQueryVariables = Exact<{ [key: string]: never }>;

export type MySignInSettingsQuery = { mySignInSettings: { newDeviceEmail: boolean } };

export type SetNewDeviceEmailMutationVariables = Exact<{
    enabled: Scalars['Boolean']['input'];
}>;

export type SetNewDeviceEmailMutation = { setNewDeviceEmail: { newDeviceEmail: boolean } };

export type RolesQueryVariables = Exact<{
    codes: Array<Scalars['String']['input']> | Scalars['String']['input'];
}>;

export type RolesQuery = {
    roles: { items: Array<{ id: string; code: string; description: string }> };
};

export type RoleDetailQueryVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type RoleDetailQuery = {
    roles: {
        items: Array<{
            id: string;
            code: string;
            description: string;
            permissions: Array<Permission>;
        }>;
    };
};

export type UpdateRolePermissionsMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    permissions: Array<Permission> | Permission;
}>;

export type UpdateRolePermissionsMutation = { updateRole: { id: string } };

export type RoleAccessScopeConfigQueryVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type RoleAccessScopeConfigQuery = { roleAccessScopeConfig: string | null };

export type SetRoleAccessScopeConfigMutationVariables = Exact<{
    code: Scalars['String']['input'];
    config: Scalars['String']['input'];
}>;

export type SetRoleAccessScopeConfigMutation = { setRoleAccessScopeConfig: boolean };

export type CreditTermLimitQueryVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type CreditTermLimitQuery = {
    creditTermLimit: { roleCode: string; maxExtraDays: number; maxAmount: number | null } | null;
};

export type SetCreditTermLimitMutationVariables = Exact<{
    code: Scalars['String']['input'];
    maxExtraDays: Scalars['Int']['input'];
    maxAmount?: InputMaybe<Scalars['Int']['input']>;
}>;

export type SetCreditTermLimitMutation = { setCreditTermLimit: { roleCode: string } };

export type SecurityAdministratorsQueryVariables = Exact<{ [key: string]: never }>;

export type SecurityAdministratorsQuery = {
    administrators: {
        items: Array<{
            id: string;
            firstName: string;
            lastName: string;
            emailAddress: string;
            user: { roles: Array<{ code: string }> };
        }>;
    };
};

export type PermissionCatalogQueryVariables = Exact<{ [key: string]: never }>;

export type PermissionCatalogQuery = {
    globalSettings: { serverConfig: { permissions: Array<{ name: string; description: string }> } };
};

export type SettlementListItemFieldsFragment = {
    id: string;
    documentType: string;
    documentTypeLabel: string;
    category: string;
    number: string;
    date: any;
    counterpartyId: string | null;
    counterpartyShortName: string | null;
    organizationName: string | null;
    contractName: string | null;
    currencyCode: string;
    amount: any;
    orderCodes: Array<string>;
    proformaInvoiceNumber: string | null;
};

export type SettlementTypeCountsQueryVariables = Exact<{
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    filter?: InputMaybe<SettlementFilterParameter>;
}>;

export type SettlementTypeCountsQuery = {
    counts: Array<{ documentType: string; label: string; count: number }>;
};

export type SettlementsPageQueryVariables = Exact<{
    options?: InputMaybe<SettlementListOptions>;
    counterpartyId?: InputMaybe<Scalars['ID']['input']>;
}>;

export type SettlementsPageQuery = {
    visibleSettlementDocuments: {
        totalItems: number;
        items: Array<{
            id: string;
            documentType: string;
            documentTypeLabel: string;
            category: string;
            number: string;
            date: any;
            counterpartyId: string | null;
            counterpartyShortName: string | null;
            organizationName: string | null;
            contractName: string | null;
            currencyCode: string;
            amount: any;
            orderCodes: Array<string>;
            proformaInvoiceNumber: string | null;
        }>;
    };
};

export type SettlementFilterSuggestionsQueryVariables = Exact<{
    field: Scalars['String']['input'];
    prefix: Scalars['String']['input'];
}>;

export type SettlementFilterSuggestionsQuery = { settlementFilterSuggestions: Array<string> };

export type SettlementDocumentTypesQueryVariables = Exact<{ [key: string]: never }>;

export type SettlementDocumentTypesQuery = {
    types: Array<{ documentType: string; label: string; category: string | null }>;
};

export type SignInCaptchaRequirementQueryVariables = Exact<{
    login: Scalars['String']['input'];
}>;

export type SignInCaptchaRequirementQuery = {
    signInCaptchaRequirement: {
        required: boolean;
        siteKey: string | null;
        scriptUrl: string | null;
        widgetGlobal: string | null;
    };
};

export type SiteDefaultLanguageQueryVariables = Exact<{ [key: string]: never }>;

export type SiteDefaultLanguageQuery = { siteDefaultLanguage: string | null };

export type SalesSliceRuleFieldsFragment = {
    id: string;
    exclude: boolean;
    validFrom: string;
    validTo: string | null;
    filter: {
        collectionIds: Array<string> | null;
        manufacturerIds: Array<string> | null;
        properties: Array<Array<string>> | null;
        namePart: string | null;
        productIds: Array<string> | null;
        characteristics: Array<{
            key: string;
            kind: string;
            contains: string | null;
            min: number | null;
            max: number | null;
            value: boolean | null;
        }> | null;
    };
};

export type SalesSliceRulesQueryVariables = Exact<{
    setId: Scalars['ID']['input'];
}>;

export type SalesSliceRulesQuery = {
    salesSliceRules: Array<{
        id: string;
        exclude: boolean;
        validFrom: string;
        validTo: string | null;
        filter: {
            collectionIds: Array<string> | null;
            manufacturerIds: Array<string> | null;
            properties: Array<Array<string>> | null;
            namePart: string | null;
            productIds: Array<string> | null;
            characteristics: Array<{
                key: string;
                kind: string;
                contains: string | null;
                min: number | null;
                max: number | null;
                value: boolean | null;
            }> | null;
        };
    }>;
};

export type SalesSliceRuleDatesQueryVariables = Exact<{
    setId: Scalars['ID']['input'];
}>;

export type SalesSliceRuleDatesQuery = {
    salesSliceRuleDates: { earliestStart: string | null; defaultStart: string };
};

export type PreviewSalesSliceRulesQueryVariables = Exact<{
    setId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
    validFrom?: InputMaybe<Scalars['String']['input']>;
}>;

export type PreviewSalesSliceRulesQuery = {
    previewSalesSliceRules: { matchedProducts: number; productsCap: number };
};

export type PreviewSalesSliceProductListQueryVariables = Exact<{
    setId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
    validFrom?: InputMaybe<Scalars['String']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type PreviewSalesSliceProductListQuery = {
    previewSalesSliceProductList: {
        totalItems: number;
        items: Array<{ id: string; name: string; code: string | null; brandName: string | null }>;
    };
};

export type SalesSliceProductsQueryVariables = Exact<{
    setId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type SalesSliceProductsQuery = {
    salesSliceProducts: {
        totalItems: number;
        items: Array<{ id: string; name: string; code: string | null; brandName: string | null }>;
    };
};

export type SetSalesSliceRulesMutationVariables = Exact<{
    setId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
    validFrom?: InputMaybe<Scalars['String']['input']>;
}>;

export type SetSalesSliceRulesMutation = { setSalesSliceRules: Array<{ id: string }> };

export type SystemHealthChecklistQueryVariables = Exact<{ [key: string]: never }>;

export type SystemHealthChecklistQuery = {
    systemHealthChecklist: Array<{ id: string; label: string; ok: boolean; detail: string | null }>;
};

export type SavedTableViewFieldsFragment = {
    id: string;
    name: string;
    filters: string;
    visibleColumns: Array<string>;
    scope: SavedTableViewScope;
    isDefault: boolean;
};

export type TableViewsQueryVariables = Exact<{
    pageKey: Scalars['String']['input'];
}>;

export type TableViewsQuery = {
    tableViews: Array<{
        id: string;
        name: string;
        filters: string;
        visibleColumns: Array<string>;
        scope: SavedTableViewScope;
        isDefault: boolean;
    }>;
};

export type SaveTableViewMutationVariables = Exact<{
    pageKey: Scalars['String']['input'];
    name: Scalars['String']['input'];
    filters: Scalars['String']['input'];
    visibleColumns: Array<Scalars['String']['input']> | Scalars['String']['input'];
    scope?: InputMaybe<SavedTableViewScope>;
}>;

export type SaveTableViewMutation = {
    saveTableView: {
        id: string;
        name: string;
        filters: string;
        visibleColumns: Array<string>;
        scope: SavedTableViewScope;
        isDefault: boolean;
    };
};

export type UpdateTableViewMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    name?: InputMaybe<Scalars['String']['input']>;
    filters?: InputMaybe<Scalars['String']['input']>;
    visibleColumns?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
}>;

export type UpdateTableViewMutation = {
    updateTableView: {
        id: string;
        name: string;
        filters: string;
        visibleColumns: Array<string>;
        scope: SavedTableViewScope;
        isDefault: boolean;
    } | null;
};

export type SetTableViewDefaultMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    isDefault: Scalars['Boolean']['input'];
}>;

export type SetTableViewDefaultMutation = {
    setTableViewDefault: {
        id: string;
        name: string;
        filters: string;
        visibleColumns: Array<string>;
        scope: SavedTableViewScope;
        isDefault: boolean;
    } | null;
};

export type DeleteTableViewMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type DeleteTableViewMutation = { deleteTableView: boolean };

export type DepartmentsQueryVariables = Exact<{ [key: string]: never }>;

export type DepartmentsQuery = { departments: Array<{ id: string; erpId: string; name: string }> };

export type PositionsQueryVariables = Exact<{ [key: string]: never }>;

export type PositionsQuery = { positions: Array<{ id: string; erpId: string; name: string }> };

export type TeamDirectoryQueryVariables = Exact<{
    options?: InputMaybe<TeamDirectoryListOptions>;
}>;

export type TeamDirectoryQuery = {
    teamDirectory: {
        totalItems: number;
        items: Array<{
            id: string;
            erpId: string | null;
            firstName: string | null;
            lastName: string | null;
            active: boolean;
            roleCodes: Array<string>;
            departmentId: string | null;
            departmentName: string | null;
            branchId: string | null;
            position: string | null;
        }>;
    };
};

export type TeamDirectoryCountsQueryVariables = Exact<{
    all?: InputMaybe<TeamDirectoryListOptions>;
    active?: InputMaybe<TeamDirectoryListOptions>;
    inactive?: InputMaybe<TeamDirectoryListOptions>;
    unassigned?: InputMaybe<TeamDirectoryListOptions>;
}>;

export type TeamDirectoryCountsQuery = {
    all: { totalItems: number };
    active: { totalItems: number };
    inactive: { totalItems: number };
    unassigned: { totalItems: number };
};

export type TerritoryFieldsFragment = {
    id: string;
    uuid: string;
    name: string;
    type: string;
    departmentErpId: string;
    channelId: string;
    channelName: string;
    status: string;
    headAdministratorId: string;
    headName: string;
    currentAssigneeId: string | null;
    currentAssigneeName: string | null;
    currentMemberCount: number;
    canEdit: boolean;
};

export type TerritoriesPageQueryVariables = Exact<{
    options?: InputMaybe<TerritoryListOptions>;
}>;

export type TerritoriesPageQuery = {
    territories: {
        totalItems: number;
        items: Array<{
            id: string;
            uuid: string;
            name: string;
            type: string;
            departmentErpId: string;
            channelId: string;
            channelName: string;
            status: string;
            headAdministratorId: string;
            headName: string;
            currentAssigneeId: string | null;
            currentAssigneeName: string | null;
            currentMemberCount: number;
            canEdit: boolean;
        }>;
    };
};

export type TerritoryFilterPeopleQueryVariables = Exact<{ [key: string]: never }>;

export type TerritoryFilterPeopleQuery = {
    territoryFilterPeople: {
        heads: Array<{ id: string; name: string }>;
        assignees: Array<{ id: string; name: string }>;
    };
};

export type TerritoryCardQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type TerritoryCardQuery = {
    territory: {
        id: string;
        uuid: string;
        name: string;
        type: string;
        departmentErpId: string;
        channelId: string;
        channelName: string;
        status: string;
        headAdministratorId: string;
        headName: string;
        currentAssigneeId: string | null;
        currentAssigneeName: string | null;
        currentMemberCount: number;
        canEdit: boolean;
    } | null;
};

export type TerritoryMembersPageQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    options?: InputMaybe<TerritoryMemberListOptions>;
}>;

export type TerritoryMembersPageQuery = {
    territoryMembers: {
        totalItems: number;
        items: Array<{
            id: string;
            counterpartyId: string;
            counterpartyErpId: string;
            counterpartyName: string;
            validFrom: string;
            validTo: string | null;
        }>;
    };
};

export type TerritoryJournalQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    filter?: InputMaybe<ChangeJournalFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type TerritoryJournalQuery = {
    territoryJournal: {
        totalItems: number;
        items: Array<{
            id: string;
            occurredAt: any;
            actorType: string;
            userId: string | null;
            administratorId: string | null;
            source: string;
            entityType: string;
            entityId: string;
            action: string;
            changes: any;
        }>;
    };
};

export type TerritoryAssigneeHistoryQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
}>;

export type TerritoryAssigneeHistoryQuery = {
    territoryAssignees: Array<{
        id: string;
        administratorId: string;
        administratorName: string;
        validFrom: string;
        validTo: string | null;
    }>;
};

export type CreateTerritoryMutationVariables = Exact<{
    input: CreateTerritoryInput;
}>;

export type CreateTerritoryMutation = { createTerritory: { id: string } };

export type AddTerritoryMembersMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    counterpartyIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type AddTerritoryMembersMutation = { addTerritoryMembers: Array<{ id: string }> };

export type SetTerritoryAssigneeMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    administratorId: Scalars['ID']['input'];
}>;

export type SetTerritoryAssigneeMutation = { setTerritoryAssignee: { id: string } };

export type TerritoryFillPreviewQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    criteria?: InputMaybe<TerritoryFillCriteriaInput>;
    take?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
}>;

export type TerritoryFillPreviewQuery = {
    previewTerritoryFill: {
        effectiveDate: string;
        totalMatching: number;
        addableCount: number;
        fillCeiling: number;
        takenCount: number;
        conflictCount: number;
        conflicts: Array<{
            id: string;
            name: string;
            otherTerritoryName: string;
            otherTerritories: number;
            products: number;
        }>;
        items: Array<{
            id: string;
            erpId: string;
            name: string;
            takenInChannel: boolean;
            productConflict: boolean;
        }>;
    };
};

export type FillTerritoryFromFiltersMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    criteria?: InputMaybe<TerritoryFillCriteriaInput>;
    expectedCount: Scalars['Int']['input'];
}>;

export type FillTerritoryFromFiltersMutation = { fillTerritoryFromFilters: number };

export type SetTerritoryHeadMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    administratorId: Scalars['ID']['input'];
}>;

export type SetTerritoryHeadMutation = { setTerritoryHead: { id: string } };

export type RenameTerritoryMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    name: Scalars['String']['input'];
}>;

export type RenameTerritoryMutation = { renameTerritory: { id: string; name: string } };

export type CloseTerritoryMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
}>;

export type CloseTerritoryMutation = { closeTerritory: { id: string; status: string } };

export type DeleteTerritoryMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
}>;

export type DeleteTerritoryMutation = { deleteTerritory: boolean };

export type TerritoryAssigneeCandidatesQueryVariables = Exact<{ [key: string]: never }>;

export type TerritoryAssigneeCandidatesQuery = {
    territoryAssigneeCandidates: Array<{ id: string; name: string }>;
};

export type TerritoryHeadCandidatesQueryVariables = Exact<{ [key: string]: never }>;

export type TerritoryHeadCandidatesQuery = {
    territoryHeadCandidates: Array<{ id: string; name: string }>;
};

export type TerritoryControlsQueryVariables = Exact<{ [key: string]: never }>;

export type TerritoryControlsQuery = {
    territoryControls: Array<{
        groupErpId: string;
        groupName: string;
        channelId: string;
        channelName: string;
    }>;
};

export type CounterpartyGroupsQueryVariables = Exact<{ [key: string]: never }>;

export type CounterpartyGroupsQuery = {
    counterpartyGroups: Array<{
        erpId: string;
        name: string;
        path: string;
        counterparties: number;
    }>;
};

export type SetTerritoryControlMutationVariables = Exact<{
    groupErpId: Scalars['String']['input'];
    channelId: Scalars['ID']['input'];
    controlled: Scalars['Boolean']['input'];
}>;

export type SetTerritoryControlMutation = { setTerritoryControl: boolean };

export type TerritoryCoverageQueryVariables = Exact<{ [key: string]: never }>;

export type TerritoryCoverageQuery = {
    territoryCoverage: Array<{
        groupErpId: string;
        groupName: string;
        channelId: string;
        channelName: string;
        total: number;
        withTerritory: number;
        withoutTerritory: number;
    }>;
};

export type CounterpartiesWithoutTerritoryQueryVariables = Exact<{
    channelId: Scalars['ID']['input'];
    options?: InputMaybe<UnassignedCounterpartyListOptions>;
}>;

export type CounterpartiesWithoutTerritoryQuery = {
    counterpartiesWithoutTerritory: {
        totalItems: number;
        items: Array<{
            id: string;
            erpId: string;
            name: string;
            groupErpId: string | null;
            groupName: string | null;
            daysWithout: number;
        }>;
    };
};

export type TerritoryProductRuleFieldsFragment = {
    id: string;
    exclude: boolean;
    validFrom: string;
    validTo: string | null;
    filter: {
        collectionIds: Array<string> | null;
        manufacturerIds: Array<string> | null;
        properties: Array<Array<string>> | null;
        namePart: string | null;
        productIds: Array<string> | null;
        characteristics: Array<{
            key: string;
            kind: string;
            contains: string | null;
            min: number | null;
            max: number | null;
            value: boolean | null;
        }> | null;
    };
};

export type TerritoryProductConflictFieldsFragment = {
    counterpartyId: string;
    counterpartyErpId: string;
    otherTerritoryId: string;
    otherTerritoryName: string;
    products: number;
    from: string;
    to: string | null;
};

export type TerritoryProductRulesQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    includeClosed?: InputMaybe<Scalars['Boolean']['input']>;
}>;

export type TerritoryProductRulesQuery = {
    territoryProductRules: Array<{
        id: string;
        exclude: boolean;
        validFrom: string;
        validTo: string | null;
        filter: {
            collectionIds: Array<string> | null;
            manufacturerIds: Array<string> | null;
            properties: Array<Array<string>> | null;
            namePart: string | null;
            productIds: Array<string> | null;
            characteristics: Array<{
                key: string;
                kind: string;
                contains: string | null;
                min: number | null;
                max: number | null;
                value: boolean | null;
            }> | null;
        };
    }>;
};

export type PreviewTerritoryProductRulesQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
}>;

export type PreviewTerritoryProductRulesQuery = {
    previewTerritoryProductRules: {
        effectiveProducts: number;
        pairs: number;
        productsLimit: number;
        pairsLimit: number;
        overProductsLimit: boolean;
        overPairsLimit: boolean;
        conflictCount: number;
        conflicts: Array<{
            counterpartyId: string;
            counterpartyErpId: string;
            otherTerritoryId: string;
            otherTerritoryName: string;
            products: number;
            from: string;
            to: string | null;
        }>;
    };
};

export type SetTerritoryProductRulesMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
}>;

export type SetTerritoryProductRulesMutation = {
    setTerritoryProductRules: Array<{
        id: string;
        exclude: boolean;
        validFrom: string;
        validTo: string | null;
        filter: {
            collectionIds: Array<string> | null;
            manufacturerIds: Array<string> | null;
            properties: Array<Array<string>> | null;
            namePart: string | null;
            productIds: Array<string> | null;
            characteristics: Array<{
                key: string;
                kind: string;
                contains: string | null;
                min: number | null;
                max: number | null;
                value: boolean | null;
            }> | null;
        };
    }>;
};

export type TerritoryRangeCollectionsQueryVariables = Exact<{
    options?: InputMaybe<CollectionListOptions>;
}>;

export type TerritoryRangeCollectionsQuery = {
    collections: {
        totalItems: number;
        items: Array<{
            id: string;
            name: string;
            breadcrumbs: Array<{ id: string; name: string }>;
        }>;
    };
};

export type TerritoryRangeFacetNamesQueryVariables = Exact<{
    options?: InputMaybe<FacetListOptions>;
}>;

export type TerritoryRangeFacetNamesQuery = {
    facets: { items: Array<{ id: string; name: string }> };
};

export type TerritoryRangeFacetValuesQueryVariables = Exact<{
    options?: InputMaybe<FacetValueListOptions>;
}>;

export type TerritoryRangeFacetValuesQuery = {
    facetValues: {
        items: Array<{ id: string; name: string; facet: { id: string; name: string } }>;
    };
};

export type TerritoryRangeProductsQueryVariables = Exact<{
    options?: InputMaybe<ProductListOptions>;
}>;

export type TerritoryRangeProductsQuery = {
    products: {
        items: Array<{
            id: string;
            name: string;
            customFields: { externalId: string | null } | null;
        }>;
    };
};

export type TerritoryRangeBrandsQueryVariables = Exact<{
    search?: InputMaybe<Scalars['String']['input']>;
    ids?: InputMaybe<Array<Scalars['ID']['input']> | Scalars['ID']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type TerritoryRangeBrandsQuery = { manufacturers: Array<{ id: string; name: string }> };

export type PreviewTerritoryProductListQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type PreviewTerritoryProductListQuery = {
    previewTerritoryProductList: {
        totalItems: number;
        items: Array<{ id: string; name: string; code: string | null; brandName: string | null }>;
    };
};

export type CharacteristicFilterKeysQueryVariables = Exact<{ [key: string]: never }>;

export type CharacteristicFilterKeysQuery = {
    characteristicFilterKeys: Array<{
        key: string;
        kind: string;
        count: number;
        min: number | null;
        max: number | null;
        sampleValues: Array<string>;
    }>;
};

export type ProductControlRuleFieldsFragment = {
    id: string;
    exclude: boolean;
    validFrom: string;
    validTo: string | null;
    filter: {
        collectionIds: Array<string> | null;
        manufacturerIds: Array<string> | null;
        properties: Array<Array<string>> | null;
        namePart: string | null;
        productIds: Array<string> | null;
        characteristics: Array<{
            key: string;
            kind: string;
            contains: string | null;
            min: number | null;
            max: number | null;
            value: boolean | null;
        }> | null;
    };
};

export type ProductControlRulesQueryVariables = Exact<{
    channelId: Scalars['ID']['input'];
    includeClosed?: InputMaybe<Scalars['Boolean']['input']>;
}>;

export type ProductControlRulesQuery = {
    productControlRules: Array<{
        id: string;
        exclude: boolean;
        validFrom: string;
        validTo: string | null;
        filter: {
            collectionIds: Array<string> | null;
            manufacturerIds: Array<string> | null;
            properties: Array<Array<string>> | null;
            namePart: string | null;
            productIds: Array<string> | null;
            characteristics: Array<{
                key: string;
                kind: string;
                contains: string | null;
                min: number | null;
                max: number | null;
                value: boolean | null;
            }> | null;
        };
    }>;
};

export type PreviewProductControlRulesQueryVariables = Exact<{
    channelId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
    validFrom?: InputMaybe<Scalars['String']['input']>;
}>;

export type PreviewProductControlRulesQuery = {
    previewProductControlRules: {
        effectiveProducts: number;
        productsLimit: number;
        overProductsLimit: boolean;
        uncoveredPairs: number | null;
    };
};

export type SetProductControlRulesMutationVariables = Exact<{
    channelId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
    validFrom?: InputMaybe<Scalars['String']['input']>;
}>;

export type SetProductControlRulesMutation = {
    setProductControlRules: Array<{
        id: string;
        exclude: boolean;
        validFrom: string;
        validTo: string | null;
        filter: {
            collectionIds: Array<string> | null;
            manufacturerIds: Array<string> | null;
            properties: Array<Array<string>> | null;
            namePart: string | null;
            productIds: Array<string> | null;
            characteristics: Array<{
                key: string;
                kind: string;
                contains: string | null;
                min: number | null;
                max: number | null;
                value: boolean | null;
            }> | null;
        };
    }>;
};

export type PreviewProductControlListQueryVariables = Exact<{
    channelId: Scalars['ID']['input'];
    rules: Array<TerritoryProductRuleInput> | TerritoryProductRuleInput;
    validFrom?: InputMaybe<Scalars['String']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type PreviewProductControlListQuery = {
    previewProductControlList: {
        totalItems: number;
        items: Array<{ id: string; name: string; code: string | null; brandName: string | null }>;
    };
};

export type ProductControlSummaryQueryVariables = Exact<{ [key: string]: never }>;

export type ProductControlSummaryQuery = {
    productControlSummary: {
        controlledProducts: number;
        controlledCustomers: number;
        uncoveredPairs: number;
        customersWithUncovered: number;
    };
};

export type ProductUncoveredCustomersQueryVariables = Exact<{
    options?: InputMaybe<ProductUncoveredListOptions>;
}>;

export type ProductUncoveredCustomersQuery = {
    productUncoveredCustomers: {
        totalItems: number;
        items: Array<{
            counterpartyId: string;
            counterpartyName: string;
            channelId: string;
            channelName: string;
            uncoveredProducts: number;
        }>;
    };
};

export type ProductUncoveredProductsQueryVariables = Exact<{
    counterpartyId: Scalars['ID']['input'];
    channelId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type ProductUncoveredProductsQuery = {
    productUncoveredProducts: {
        totalItems: number;
        items: Array<{ id: string; name: string; code: string | null; brandName: string | null }>;
    };
};

export type TerritoryProductCoverageQueryVariables = Exact<{ [key: string]: never }>;

export type TerritoryProductCoverageQuery = {
    territoryProductCoverage: {
        productTerritories: number;
        openOverlap: number;
        openLost: number;
        openOverLimit: number;
        openGain: number;
        controlledCounterparties: number;
        activeProducts: number;
        pairs: number;
        pairsWithOneTerritory: number;
        pairsWithoutTerritory: number;
        coverageShare: number | null;
    };
};

export type TerritoryProductViolationsQueryVariables = Exact<{
    options?: InputMaybe<TerritoryProductViolationListOptions>;
}>;

export type TerritoryProductViolationsQuery = {
    territoryProductViolations: {
        totalItems: number;
        items: Array<{
            id: string;
            type: string;
            status: string;
            territoryId: string;
            territoryName: string;
            otherTerritoryId: string | null;
            otherTerritoryName: string | null;
            counterpartyId: string | null;
            counterpartyErpId: string | null;
            counterpartyName: string | null;
            productCount: number;
            detectedAt: string;
            resolvedAt: string | null;
        }>;
    };
};

export type RecheckTerritoryProductCoverageMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
}>;

export type RecheckTerritoryProductCoverageMutation = {
    recheckTerritoryProductCoverage: Array<{ id: string }>;
};

export type ProductControlRefreshStatesQueryVariables = Exact<{ [key: string]: never }>;

export type ProductControlRefreshStatesQuery = {
    productControlRefreshStates: Array<{
        channelId: string;
        channelName: string;
        status: string;
        checkedAt: any;
        changedAt: any | null;
        changedProducts: number;
    }>;
};

export type TerritoryProductSizeQueryVariables = Exact<{ [key: string]: never }>;

export type TerritoryProductSizeQuery = {
    territoryProductSize: {
        totalRows: number;
        countedPairs: number;
        largestPairs: number;
        pairsLimit: number;
        largestTerritoryId: string | null;
        largestTerritoryName: string | null;
        measuredAt: any;
    } | null;
};

export type TerritoryRangeGainQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type TerritoryRangeGainQuery = {
    territoryRangeGain: {
        effectiveDate: string;
        productCount: number;
        confirmation: string;
        conflictCount: number;
        overProductsLimit: boolean;
        overPairsLimit: boolean;
        totalItems: number;
        conflicts: Array<{
            counterpartyId: string;
            counterpartyErpId: string;
            otherTerritoryId: string;
            otherTerritoryName: string;
            products: number;
            from: string;
            to: string | null;
        }>;
        items: Array<{ id: string; name: string; code: string | null; brandName: string | null }>;
    };
};

export type ApplyTerritoryRangeGainMutationVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    effectiveDate: Scalars['String']['input'];
    confirmation: Scalars['String']['input'];
}>;

export type ApplyTerritoryRangeGainMutation = {
    applyTerritoryRangeGain: { effectiveDate: string; productCount: number };
};

export type TerritoryTransferFieldsFragment = {
    id: string;
    number: string;
    kind: string;
    productCount: number;
    fromTerritoryId: string;
    fromTerritoryName: string;
    toTerritoryId: string;
    toTerritoryName: string;
    counterpartyCount: number;
    reason: string;
    effectiveDate: string;
    status: string;
    statusReason: string | null;
    approvalUrl: string | null;
    receivingHeadAdministratorId: string | null;
    createdAt: any;
};

export type TerritoryTransfersPageQueryVariables = Exact<{
    territoryId: Scalars['ID']['input'];
    options?: InputMaybe<TerritoryTransferListOptions>;
}>;

export type TerritoryTransfersPageQuery = {
    territoryTransferRequests: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            kind: string;
            productCount: number;
            fromTerritoryId: string;
            fromTerritoryName: string;
            toTerritoryId: string;
            toTerritoryName: string;
            counterpartyCount: number;
            reason: string;
            effectiveDate: string;
            status: string;
            statusReason: string | null;
            approvalUrl: string | null;
            receivingHeadAdministratorId: string | null;
            createdAt: any;
        }>;
    };
};

export type TerritoryTransferPreviewQueryVariables = Exact<{
    fromTerritoryId: Scalars['ID']['input'];
    toTerritoryId: Scalars['ID']['input'];
}>;

export type TerritoryTransferPreviewQuery = {
    territoryTransferPreview: {
        effectiveDate: string;
        receivingHeadAdministratorId: string;
        receivingHeadName: string | null;
    };
};

export type CreateTerritoryTransferRequestMutationVariables = Exact<{
    input: CreateTerritoryTransferInput;
}>;

export type CreateTerritoryTransferRequestMutation = {
    createTerritoryTransferRequest: { id: string };
};

export type SubmitTerritoryTransferRequestMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type SubmitTerritoryTransferRequestMutation = {
    submitTerritoryTransferRequest: {
        id: string;
        number: string;
        kind: string;
        productCount: number;
        fromTerritoryId: string;
        fromTerritoryName: string;
        toTerritoryId: string;
        toTerritoryName: string;
        counterpartyCount: number;
        reason: string;
        effectiveDate: string;
        status: string;
        statusReason: string | null;
        approvalUrl: string | null;
        receivingHeadAdministratorId: string | null;
        createdAt: any;
    };
};

export type CancelTerritoryTransferRequestMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type CancelTerritoryTransferRequestMutation = {
    cancelTerritoryTransferRequest: { id: string; status: string };
};

export type TerritoryTransferTargetsQueryVariables = Exact<{
    channelId: Scalars['ID']['input'];
    options?: InputMaybe<TerritoryTransferTargetOptions>;
}>;

export type TerritoryTransferTargetsQuery = {
    territoryTransferTargets: {
        totalItems: number;
        items: Array<{
            id: string;
            name: string;
            departmentName: string | null;
            headAdministratorId: string;
        }>;
    };
};

export type TerritoryProductTransferPreviewQueryVariables = Exact<{
    input: TerritoryProductTransferInput;
}>;

export type TerritoryProductTransferPreviewQuery = {
    territoryProductTransferPreview: {
        effectiveDate: string;
        receivingHeadAdministratorId: string;
        receivingHeadName: string | null;
        productCount: number;
        products: Array<{ id: string; name: string }>;
        customers: {
            fallbackCount: number;
            fallbackWithoutPrimary: number;
            movingCount: number;
            gainingCount: number;
            fallback: Array<{ counterpartyId: string; name: string; hasPrimary: boolean }>;
        };
        blockers: Array<{ code: string; count: number }>;
        conflicts: Array<{
            counterpartyId: string;
            counterpartyErpId: string;
            otherTerritoryId: string;
            otherTerritoryName: string;
            products: number;
            from: string;
            to: string | null;
        }>;
    };
};

export type CreateTerritoryProductTransferRequestMutationVariables = Exact<{
    input: CreateTerritoryProductTransferInput;
}>;

export type CreateTerritoryProductTransferRequestMutation = {
    createTerritoryProductTransferRequest: { id: string };
};

export type TwoFactorStatusQueryVariables = Exact<{ [key: string]: never }>;

export type TwoFactorStatusQuery = {
    twoFactorStatus: {
        required: boolean;
        enrolled: boolean;
        activatedAt: any | null;
        pendingEnrolment: boolean;
    };
};

export type StartTwoFactorSignInMutationVariables = Exact<{
    username: Scalars['String']['input'];
    password: Scalars['String']['input'];
}>;

export type StartTwoFactorSignInMutation = {
    startTwoFactorSignIn:
        | { __typename: 'TwoFactorChallenge'; stage: TwoFactorStage; challenge: string | null }
        | { __typename: 'TwoFactorError'; failure: TwoFactorFailure };
};

export type AuthenticateTwoFactorMutationVariables = Exact<{
    challenge: Scalars['String']['input'];
    code: Scalars['String']['input'];
    rememberMe?: InputMaybe<Scalars['Boolean']['input']>;
}>;

export type AuthenticateTwoFactorMutation = {
    authenticate:
        | { __typename: 'CurrentUser' }
        | { __typename: 'InvalidCredentialsError'; authenticationError: string };
};

export type StartTwoFactorEnrolmentMutationVariables = Exact<{
    challenge?: InputMaybe<Scalars['String']['input']>;
    password?: InputMaybe<Scalars['String']['input']>;
    currentCode?: InputMaybe<Scalars['String']['input']>;
}>;

export type StartTwoFactorEnrolmentMutation = {
    startTwoFactorEnrolment:
        | { __typename: 'TwoFactorEnrolment'; otpauthUri: string; secret: string; expiresAt: any }
        | { __typename: 'TwoFactorError'; failure: TwoFactorFailure };
};

export type ConfirmTwoFactorEnrolmentMutationVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type ConfirmTwoFactorEnrolmentMutation = {
    confirmTwoFactorEnrolment:
        | { __typename: 'TwoFactorError'; failure: TwoFactorFailure }
        | {
              __typename: 'TwoFactorStatus';
              required: boolean;
              enrolled: boolean;
              activatedAt: any | null;
              pendingEnrolment: boolean;
          };
};

export type RequestTwoFactorRecoveryMutationVariables = Exact<{
    challenge: Scalars['String']['input'];
}>;

export type RequestTwoFactorRecoveryMutation = {
    requestTwoFactorRecovery:
        | { __typename: 'TwoFactorError'; failure: TwoFactorFailure }
        | { __typename: 'TwoFactorRecoveryRequested'; maskedEmailAddress: string };
};

export type CompleteTwoFactorRecoveryMutationVariables = Exact<{
    token: Scalars['String']['input'];
    password: Scalars['String']['input'];
}>;

export type CompleteTwoFactorRecoveryMutation = {
    completeTwoFactorRecovery:
        | { __typename: 'TwoFactorChallenge' }
        | { __typename: 'TwoFactorError'; failure: TwoFactorFailure };
};

export type PortalUsersQueryVariables = Exact<{
    options?: InputMaybe<AdministratorListOptions>;
    statuses?: InputMaybe<Array<PortalUserStatus> | PortalUserStatus>;
    excludeStatuses?: InputMaybe<Array<PortalUserStatus> | PortalUserStatus>;
    departmentIds?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
    excludeDepartmentIds?: InputMaybe<
        Array<Scalars['String']['input']> | Scalars['String']['input']
    >;
    branchIds?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
    excludeBranchIds?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
}>;

export type PortalUsersQuery = {
    portalUsers: {
        totalItems: number;
        items: Array<{
            id: string;
            firstName: string;
            lastName: string;
            emailAddress: string;
            isActive: boolean;
            roleCodes: Array<string>;
            positionName: string | null;
            customFields: { departmentId: string | null } | null;
            roleSuggestion: {
                status: string;
                roleCode: string | null;
                positionName: string | null;
                rules: Array<{
                    id: string;
                    kind: string;
                    positionErpId: string | null;
                    keyword: string | null;
                    roleCode: string;
                    priority: number;
                }>;
            } | null;
        }>;
    };
};

export type SetAdministratorActiveMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    isActive: Scalars['Boolean']['input'];
}>;

export type SetAdministratorActiveMutation = { setAdministratorActive: boolean };

export type AssignableAdministratorRolesQueryVariables = Exact<{ [key: string]: never }>;

export type AssignableAdministratorRolesQuery = {
    assignableAdministratorRoles: Array<{ id: string; code: string; description: string }>;
};

export type SetAdministratorRolesMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    roleIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type SetAdministratorRolesMutation = { setAdministratorRoles: { id: string } };

export type ResendAdministratorPasswordResetMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type ResendAdministratorPasswordResetMutation = {
    resendAdministratorPasswordReset: boolean;
};

export type PendingErpUsersPageQueryVariables = Exact<{
    options?: InputMaybe<ErpUserListOptions>;
    departmentIds?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
    excludeDepartmentIds?: InputMaybe<
        Array<Scalars['String']['input']> | Scalars['String']['input']
    >;
}>;

export type PendingErpUsersPageQuery = {
    pendingErpUsers: {
        totalItems: number;
        items: Array<{
            id: string;
            erpId: string;
            fullName: string | null;
            email: string | null;
            departmentId: string | null;
            positionErpId: string | null;
            position: string | null;
            roleSuggestion: {
                status: string;
                roleCode: string | null;
                positionName: string | null;
                rules: Array<{
                    id: string;
                    kind: string;
                    positionErpId: string | null;
                    keyword: string | null;
                    roleCode: string;
                    priority: number;
                }>;
            } | null;
        }>;
    };
};

export type CreateAdministratorFromErpUserMutationVariables = Exact<{
    erpId: Scalars['String']['input'];
}>;

export type CreateAdministratorFromErpUserMutation = {
    createAdministratorFromErpUser: { id: string };
};

export type PortalUserCountsQueryVariables = Exact<{ [key: string]: never }>;

export type PortalUserCountsQuery = {
    users: { totalItems: number };
    pending: { totalItems: number };
};

export type ResetAdministratorPasswordMutationVariables = Exact<{
    token: Scalars['String']['input'];
    password: Scalars['String']['input'];
}>;

export type ResetAdministratorPasswordMutation = {
    resetAdministratorPassword: { success: boolean; reason: string | null };
};

export type AdministratorForPasswordResetTokenQueryVariables = Exact<{
    token: Scalars['String']['input'];
}>;

export type AdministratorForPasswordResetTokenQuery = {
    administratorForPasswordResetToken: {
        firstName: string;
        lastName: string;
        emailAddress: string;
    } | null;
};

export type VisibilityGrantFieldsFragment = {
    id: string;
    granteeAdministratorId: string;
    granteeName: string;
    managerAdministratorId: string;
    managerName: string;
    validFrom: any | null;
    validTo: any | null;
    reason: string;
    grantedByName: string | null;
    revokedAt: any | null;
    createdAt: any;
    status: string;
};

export type VisibilityGrantsQueryVariables = Exact<{
    statuses?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
    excludeStatuses?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
    granteeIds?: InputMaybe<Array<Scalars['ID']['input']> | Scalars['ID']['input']>;
    excludeGranteeIds?: InputMaybe<Array<Scalars['ID']['input']> | Scalars['ID']['input']>;
    managerIds?: InputMaybe<Array<Scalars['ID']['input']> | Scalars['ID']['input']>;
    excludeManagerIds?: InputMaybe<Array<Scalars['ID']['input']> | Scalars['ID']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
}>;

export type VisibilityGrantsQuery = {
    visibilityGrants: {
        totalItems: number;
        items: Array<{
            id: string;
            granteeAdministratorId: string;
            granteeName: string;
            managerAdministratorId: string;
            managerName: string;
            validFrom: any | null;
            validTo: any | null;
            reason: string;
            grantedByName: string | null;
            revokedAt: any | null;
            createdAt: any;
            status: string;
        }>;
    };
};

export type VisibilityGrantPickersQueryVariables = Exact<{ [key: string]: never }>;

export type VisibilityGrantPickersQuery = {
    visibilityGrantCandidates: Array<{ id: string; firstName: string; lastName: string }>;
};

export type GrantManagerVisibilityMutationVariables = Exact<{
    granteeAdministratorId: Scalars['ID']['input'];
    managerAdministratorId: Scalars['ID']['input'];
    validFrom?: InputMaybe<Scalars['DateTime']['input']>;
    validTo?: InputMaybe<Scalars['DateTime']['input']>;
    reason: Scalars['String']['input'];
}>;

export type GrantManagerVisibilityMutation = {
    grantManagerVisibility: {
        id: string;
        granteeAdministratorId: string;
        granteeName: string;
        managerAdministratorId: string;
        managerName: string;
        validFrom: any | null;
        validTo: any | null;
        reason: string;
        grantedByName: string | null;
        revokedAt: any | null;
        createdAt: any;
        status: string;
    };
};

export type RevokeVisibilityGrantMutationVariables = Exact<{
    id: Scalars['ID']['input'];
    reason?: InputMaybe<Scalars['String']['input']>;
}>;

export type RevokeVisibilityGrantMutation = {
    revokeVisibilityGrant: {
        id: string;
        granteeAdministratorId: string;
        granteeName: string;
        managerAdministratorId: string;
        managerName: string;
        validFrom: any | null;
        validTo: any | null;
        reason: string;
        grantedByName: string | null;
        revokedAt: any | null;
        createdAt: any;
        status: string;
    };
};

export type UnsortedCounterpartiesQueryVariables = Exact<{
    take?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
}>;

export type UnsortedCounterpartiesQuery = {
    unsortedCounterparties: {
        totalItems: number;
        items: Array<{
            id: string;
            shortName: string;
            legalName: string;
            inn: string | null;
            assignedManagerId: string | null;
            departmentId: string | null;
        }>;
    };
};

export type UnsortedAdministratorsQueryVariables = Exact<{
    take?: InputMaybe<Scalars['Int']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
}>;

export type UnsortedAdministratorsQuery = {
    unsortedAdministrators: {
        totalItems: number;
        items: Array<{
            id: string;
            firstName: string;
            lastName: string;
            emailAddress: string;
            departmentId: string | null;
            roleCodes: Array<string>;
        }>;
    };
};

export class TypedDocumentString<TResult, TVariables>
    extends String
    implements DocumentTypeDecoration<TResult, TVariables>
{
    __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
    private value: string;
    public __meta__?: Record<string, any> | undefined;

    constructor(value: string, __meta__?: Record<string, any> | undefined) {
        super(value);
        this.value = value;
        this.__meta__ = __meta__;
    }

    override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
        return this.value;
    }
}
export const ActiveAdministratorFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ActiveAdministratorFields on Administrator {
  id
  firstName
  lastName
  emailAddress
  customFields {
    departmentId
    branchId
  }
  user {
    identifier
    customFields {
      passwordChangeRequired
    }
    roles {
      code
      description
      permissions
    }
  }
}
    `,
    { fragmentName: 'ActiveAdministratorFields' },
) as unknown as TypedDocumentString<ActiveAdministratorFieldsFragment, unknown>;
export const WarehouseFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment WarehouseFields on Warehouse {
  id
  erpId
  name
  branchId
  isActive
  includedInBranchAtp
}
    `,
    { fragmentName: 'WarehouseFields' },
) as unknown as TypedDocumentString<WarehouseFieldsFragment, unknown>;
export const BranchSettingsFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment BranchSettingsFields on BranchSettings {
  id
  branchId
  defaultPriceTypeId
  visiblePriceTypeIds
  defaultWarehouseId
  visibleWarehouseIds
  packagesOnly
  prepaymentReserveDays
  prepaymentMaxReservationDays
  deferredMaxReservationDays
  proformaPaymentTermDays
}
    `,
    { fragmentName: 'BranchSettingsFields' },
) as unknown as TypedDocumentString<BranchSettingsFieldsFragment, unknown>;
export const BulkBatchFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment BulkBatchFields on BulkBatch {
  uuid
  number
  operationType
  parameters
  status
  createdById
  createdByName
  undoOfUuid
  totalCount
  appliedCount
  skippedCount
  failedCount
  startedAt
  finishedAt
  createdAt
  errorMessage
  undoable
}
    `,
    { fragmentName: 'BulkBatchFields' },
) as unknown as TypedDocumentString<BulkBatchFieldsFragment, unknown>;
export const BulkBatchItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment BulkBatchItemFields on BulkBatchItem {
  targetId
  label
  previewOutcome
  previewReasonCode
  outcome
  reasonCode
  message
}
    `,
    { fragmentName: 'BulkBatchItemFields' },
) as unknown as TypedDocumentString<BulkBatchItemFieldsFragment, unknown>;
export const CategoryCollectionFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment CategoryCollectionFields on Collection {
  id
  name
  slug
  isPrivate
  breadcrumbs {
    id
    name
  }
  customFields {
    visibilityOverride
  }
}
    `,
    { fragmentName: 'CategoryCollectionFields' },
) as unknown as TypedDocumentString<CategoryCollectionFieldsFragment, unknown>;
export const ChangeJournalEntryFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ChangeJournalEntryFields on ChangeJournalEntry {
  id
  occurredAt
  actorType
  userId
  administratorId
  source
  entityType
  entityId
  action
  changes
}
    `,
    { fragmentName: 'ChangeJournalEntryFields' },
) as unknown as TypedDocumentString<ChangeJournalEntryFieldsFragment, unknown>;
export const ContractFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ContractFields on Contract {
  id
  uuid
  number
  version
  erpId
  awaitingErp
  counterpartyId
  name
  organizationId
  priceTypeId
  currency
  contractKind
  contractType
  paymentKind
  paymentDelayDays
  brandManufacturerId
  isActive
  contractDate
  settlementMode
  validFrom
  validTo
  status
  creditLimit
  effectiveCreditLimit
  debtDaysLimit
  controlledIndividually
  isCustomerContract
}
    `,
    { fragmentName: 'ContractFields' },
) as unknown as TypedDocumentString<ContractFieldsFragment, unknown>;
export const ContractCommitmentFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ContractCommitmentFields on ContractCommitment {
  id
  number
  contractId
  kind
  scope
  brandManufacturerId
  productCategoryId
  target
  mode
  validFrom
  validTo
  effectiveFrom
  effectiveTo
  currency
  isActive
  consumption {
    state
    consumed
    remaining
    percent
  }
}
    `,
    { fragmentName: 'ContractCommitmentFields' },
) as unknown as TypedDocumentString<ContractCommitmentFieldsFragment, unknown>;
export const CounterpartyTeamMemberFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment CounterpartyTeamMemberFields on CounterpartyTeamMember {
  id
  administratorId
  role
  phone
  createdAt
}
    `,
    { fragmentName: 'CounterpartyTeamMemberFields' },
) as unknown as TypedDocumentString<CounterpartyTeamMemberFieldsFragment, unknown>;
export const CreditTermRequestRowFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment CreditTermRequestRowFields on CreditTermExtensionRequest {
  id
  number
  status
  counterpartyErpId
  counterpartyName
  currentTermDays
  requestedExtraDays
  requestedAmount
  justification
  statusReason
  createdAt
  decidedAt
}
    `,
    { fragmentName: 'CreditTermRequestRowFields' },
) as unknown as TypedDocumentString<CreditTermRequestRowFieldsFragment, unknown>;
export const CustomerPlanTotalSumsFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment CustomerPlanTotalSumsFields on CustomerPlanTotalSums {
  customers
  total
  primaryAmount
  productAmount
  missingPrimary
  missingProduct
  draftOnly
  notAdded
  otherTerritory
}
    `,
    { fragmentName: 'CustomerPlanTotalSumsFields' },
) as unknown as TypedDocumentString<CustomerPlanTotalSumsFieldsFragment, unknown>;
export const CustomerPlanTotalFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment CustomerPlanTotalFields on CustomerPlanTotal {
  counterpartyId
  counterpartyName
  total
  primaryAmount
  productAmount
  missingPrimary
  missingProduct
  draftOnly
  notAdded
  otherTerritory
  uncoveredMonths
  parts {
    territoryId
    territoryName
    territoryType
    channelName
    amount
    uncoveredMonths
    plans {
      planId
      number
      periodStart
      periodEnd
      amount
      state
    }
  }
}
    `,
    { fragmentName: 'CustomerPlanTotalFields' },
) as unknown as TypedDocumentString<CustomerPlanTotalFieldsFragment, unknown>;
export const CustomerListItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment CustomerListItemFields on Counterparty {
  id
  shortName
  legalName
  inn
  innStatus
  isActive
  priceType
  assignedManagerId
  managerErpId
  branchId
  erpGroupLabel
  tradingPoints {
    id
    name
    address
    latitude
    longitude
    workingHours
    deliveryComment
    isActive
    defects
    customerUsable
    contacts {
      name
      phone
      email
      isPrimary
    }
  }
}
    `,
    { fragmentName: 'CustomerListItemFields' },
) as unknown as TypedDocumentString<CustomerListItemFieldsFragment, unknown>;
export const PendingTradingPointChangeFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment PendingTradingPointChangeFields on TradingPointChange {
  id
  tradingPointId
  name
  address
  latitude
  longitude
  workingHours
  contactName
  contactPhone
}
    `,
    { fragmentName: 'PendingTradingPointChangeFields' },
) as unknown as TypedDocumentString<PendingTradingPointChangeFieldsFragment, unknown>;
export const CustomerOrderItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment CustomerOrderItemFields on Order {
  id
  code
  state
  totalWithTax
  currencyCode
  orderPlacedAt
  createdAt
  totalQuantity
  customer {
    firstName
    lastName
  }
  customFields {
    latestFulfillmentState
    placedByAdministratorId
    reservationState
  }
}
    `,
    { fragmentName: 'CustomerOrderItemFields' },
) as unknown as TypedDocumentString<CustomerOrderItemFieldsFragment, unknown>;
export const DepartmentBranchNodeFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment DepartmentBranchNodeFields on DepartmentBranchNode {
  departmentErpId
  name
  parentErpId
  isActive
  ownBranchId
  effectiveBranchId
  inheritedFromErpId
  userCount
  counterpartyCount
}
    `,
    { fragmentName: 'DepartmentBranchNodeFields' },
) as unknown as TypedDocumentString<DepartmentBranchNodeFieldsFragment, unknown>;
export const DiscountSetupRowFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment DiscountSetupRowFields on DiscountSetupRow {
  id
  documentNumber
  percent
  validFrom
  validTo
  status
  inactiveReason
  priceTypeCode
  allProducts
  productMode
  productCount
  recipientCount
  counterparties {
    id
    name
    contractErpId
  }
}
    `,
    { fragmentName: 'DiscountSetupRowFields' },
) as unknown as TypedDocumentString<DiscountSetupRowFieldsFragment, unknown>;
export const DiscountRegistryItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment DiscountRegistryItemFields on DiscountRegistryEntry {
  id
  uuid
  number
  createdAt
  ruleErpId
  discountRuleId
  status
  priceTypeCode
  facetCode
  facetValueCode
  percent
  validFrom
  validTo
  justification
  counterpartyIds
}
    `,
    { fragmentName: 'DiscountRegistryItemFields' },
) as unknown as TypedDocumentString<DiscountRegistryItemFieldsFragment, unknown>;
export const ErpDocumentRowFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ErpDocumentRowFields on ErpDocumentListItem {
  id
  number
  date
  counterpartyId
  counterpartyName
  orderId
  orderCode
  organizationName
  contractName
  currency
  amount
  comment
  lineCount
  productNames
}
    `,
    { fragmentName: 'ErpDocumentRowFields' },
) as unknown as TypedDocumentString<ErpDocumentRowFieldsFragment, unknown>;
export const EntityVersionRowFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment EntityVersionRowFields on EntityVersion {
  id
  entityName
  entityId
  action
  changedFields
  administratorId
  comment
  createdAt
}
    `,
    { fragmentName: 'EntityVersionRowFields' },
) as unknown as TypedDocumentString<EntityVersionRowFieldsFragment, unknown>;
export const NotificationTypeSettingFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment NotificationTypeSettingFields on NotificationTypeSetting {
  id
  code
  enabledFrom
}
    `,
    { fragmentName: 'NotificationTypeSettingFields' },
) as unknown as TypedDocumentString<NotificationTypeSettingFieldsFragment, unknown>;
export const NotificationFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment NotificationFields on Notification {
  id
  kind
  sourceType
  sourceId
  title
  message
  status
  readAt
  resolvedAt
  resolution
  createdAt
}
    `,
    { fragmentName: 'NotificationFields' },
) as unknown as TypedDocumentString<NotificationFieldsFragment, unknown>;
export const OrderCheckResultFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment OrderCheckResultFields on CheckResult {
  id
  checkCode
  stage
  lineRef
  severity
  messageKey
  facts
  computedAt
  stale
}
    `,
    { fragmentName: 'OrderCheckResultFields' },
) as unknown as TypedDocumentString<OrderCheckResultFieldsFragment, unknown>;
export const OrderLineAvailabilityFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment OrderLineAvailabilityFields on OrderLineAvailability {
  orderLineId
  needed
  available
  fitting
  limitedBy
  warehouseShort
  step
  warehouses {
    warehouseErpId
    name
    free
  }
  organizations {
    id
    name
    stock
    hasContract
    selling
  }
}
    `,
    { fragmentName: 'OrderLineAvailabilityFields' },
) as unknown as TypedDocumentString<OrderLineAvailabilityFieldsFragment, unknown>;
export const OrderListItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment OrderListItemFields on Order {
  id
  code
  state
  totalWithTax
  currencyCode
  orderPlacedAt
  createdAt
  creditLimitExceeded
  creditOverdue
  customFields {
    reservationState
    reservationFailureReason
    erpStatus
    hasCheckFindings
    placedByAdministratorId
  }
  customer {
    firstName
    lastName
  }
  counterparty {
    shortName
    inn
    priceType
    assignedManagerId
    branchId
  }
}
    `,
    { fragmentName: 'OrderListItemFields' },
) as unknown as TypedDocumentString<OrderListItemFieldsFragment, unknown>;
export const OrganizationRequisitesFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment OrganizationRequisitesFields on OrganizationRequisites {
  id
  erpId
  legalName
  isActive
  createdAt
  hasCompleteRequisites
}
    `,
    { fragmentName: 'OrganizationRequisitesFields' },
) as unknown as TypedDocumentString<OrganizationRequisitesFieldsFragment, unknown>;
export const PartnerFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment PartnerFields on Partner {
  id
  uuid
  number
  name
  responsibleAdministratorId
  responsibleName
  status
  reviewReason
  reviewedAt
  counterpartyCount
  createdAt
}
    `,
    { fragmentName: 'PartnerFields' },
) as unknown as TypedDocumentString<PartnerFieldsFragment, unknown>;
export const PaymentListItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment PaymentListItemFields on PaymentAttempt {
  id
  number
  createdAt
  providerPaymentId
  channel
  paymentStatus
  amount
  currencyCode
  proformaInvoiceId
  counterpartyId
  counterpartyShortName
  proformaInvoiceNumber
  orderCode
}
    `,
    { fragmentName: 'PaymentListItemFields' },
) as unknown as TypedDocumentString<PaymentListItemFieldsFragment, unknown>;
export const PositionRoleSuggestionFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment PositionRoleSuggestionFields on PositionRoleSuggestion {
  status
  roleCode
  positionName
  rules {
    id
    kind
    positionErpId
    keyword
    roleCode
    priority
  }
}
    `,
    { fragmentName: 'PositionRoleSuggestionFields' },
) as unknown as TypedDocumentString<PositionRoleSuggestionFieldsFragment, unknown>;
export const PowerOfAttorneyRowFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment PowerOfAttorneyRowFields on PowerOfAttorneyListItem {
  id
  number
  holderName
  validFrom
  validUntil
  status
  scanId
  hasScan
  contractId
  contractName
  counterpartyId
  counterpartyName
  contractDeleted
}
    `,
    { fragmentName: 'PowerOfAttorneyRowFields' },
) as unknown as TypedDocumentString<PowerOfAttorneyRowFieldsFragment, unknown>;
export const ProformaInvoiceListItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ProformaInvoiceListItemFields on ProformaInvoice {
  id
  number
  version
  supersededBy {
    number
    version
  }
  createdAt
  orderId
  counterpartyId
  counterpartyShortName
  amount
  currencyCode
  displayStatus
  issuedAt
  dueDate
  branchId
  order {
    code
  }
}
    `,
    { fragmentName: 'ProformaInvoiceListItemFields' },
) as unknown as TypedDocumentString<ProformaInvoiceListItemFieldsFragment, unknown>;
export const ProformaCardVersionFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ProformaCardVersionFields on ProformaInvoice {
  id
  number
  version
  kind
  displayStatus
  amount
  issuedAt
  lines {
    quantity
    linePriceWithTax
    discountAmount
    productVariant {
      name
      sku
    }
  }
}
    `,
    { fragmentName: 'ProformaCardVersionFields' },
) as unknown as TypedDocumentString<ProformaCardVersionFieldsFragment, unknown>;
export const OrderReservationFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment OrderReservationFields on Reservation {
  id
  orderLineId
  productVariantId
  quantity
  status
  reservedAt
  expiresAt
  releasedAt
}
    `,
    { fragmentName: 'OrderReservationFields' },
) as unknown as TypedDocumentString<OrderReservationFieldsFragment, unknown>;
export const ReservationTermRequestFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ReservationTermRequestFields on ReservationTermRequest {
  id
  number
  kind
  status
  requestedDays
  totalDays
  currentExpiresAt
  targetExpiresAt
  justification
  statusReason
  failureCode
  applyOutcome
  createdAt
  approvalUrl
}
    `,
    { fragmentName: 'ReservationTermRequestFields' },
) as unknown as TypedDocumentString<ReservationTermRequestFieldsFragment, unknown>;
export const OrderContractOptionFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment OrderContractOptionFields on OrderContractOption {
  erpId
  name
  organizationId
  organizationName
  paymentKind
  isMain
  isSelected
}
    `,
    { fragmentName: 'OrderContractOptionFields' },
) as unknown as TypedDocumentString<OrderContractOptionFieldsFragment, unknown>;
export const SalesAmountFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesAmountFields on SalesAnalyticsAmount {
  amount
  amountExcludingVatBasis
  documentCount
  documentsWithoutAmount
}
    `,
    { fragmentName: 'SalesAmountFields' },
) as unknown as TypedDocumentString<SalesAmountFieldsFragment, unknown>;
export const SalesChannelFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesChannelFields on SalesChannel {
  id
  uuid
  name
  active
  territoryCount
}
    `,
    { fragmentName: 'SalesChannelFields' },
) as unknown as TypedDocumentString<SalesChannelFieldsFragment, unknown>;
export const SalesPlanKpiFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesPlanKpiFields on SalesPlanKpi {
  code
  name
  unit
  additive
  factSource
  factAvailable
  validFrom
  validTo
  active
  definitionVersion
  count {
    countingUnit
    thresholdAmount
  }
  filters {
    dimension
    setCode
    setName
  }
}
    `,
    { fragmentName: 'SalesPlanKpiFields' },
) as unknown as TypedDocumentString<SalesPlanKpiFieldsFragment, unknown>;
export const SalesPlanListFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesPlanListFields on SalesPlan {
  id
  number
  periodStart
  periodEnd
  departmentErpId
  departmentName
  territoryId
  warnings
  ownerName
  effectiveVersionId
  canEdit
  canEditLines
  canRevise
  createdAt
  latestVersion {
    id
    versionNumber
    number
    status
    basis
  }
}
    `,
    { fragmentName: 'SalesPlanListFields' },
) as unknown as TypedDocumentString<SalesPlanListFieldsFragment, unknown>;
export const SalesPlanVersionFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}
    `,
    { fragmentName: 'SalesPlanVersionFields' },
) as unknown as TypedDocumentString<SalesPlanVersionFieldsFragment, unknown>;
export const SalesPlanLineFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesPlanLineFields on SalesPlanLine {
  id
  parentLineId
  kind
  subjectId
  subjectName
  metric
  targetAmount
  proposalAmount
  amount
  allocated
  remainder
  editable
  proposable
  canAddChildren
  totalBase
}
    `,
    { fragmentName: 'SalesPlanLineFields' },
) as unknown as TypedDocumentString<SalesPlanLineFieldsFragment, unknown>;
export const SalesPlanCancellationFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesPlanCancellationFields on SalesPlanCancellation {
  id
  number
  versionId
  status
  reason
  comment
  auto
  createdAt
  decidedAt
}
    `,
    { fragmentName: 'SalesPlanCancellationFields' },
) as unknown as TypedDocumentString<SalesPlanCancellationFieldsFragment, unknown>;
export const SalesSliceSetFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesSliceSetFields on SalesSliceSet {
  id
  code
  name
  dimension
  activeMemberCount
  activeRuleCount
  createdAt
  status
  approval {
    number
    status
    comment
    decidedAt
  }
}
    `,
    { fragmentName: 'SalesSliceSetFields' },
) as unknown as TypedDocumentString<SalesSliceSetFieldsFragment, unknown>;
export const SalesSliceMemberFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesSliceMemberFields on SalesSliceMember {
  id
  setId
  subjectId
  subjectName
  validFrom
  validTo
}
    `,
    { fragmentName: 'SalesSliceMemberFields' },
) as unknown as TypedDocumentString<SalesSliceMemberFieldsFragment, unknown>;
export const SettlementListItemFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SettlementListItemFields on SettlementListItem {
  id
  documentType
  documentTypeLabel
  category
  number
  date
  counterpartyId
  counterpartyShortName
  organizationName
  contractName
  currencyCode
  amount
  orderCodes
  proformaInvoiceNumber
}
    `,
    { fragmentName: 'SettlementListItemFields' },
) as unknown as TypedDocumentString<SettlementListItemFieldsFragment, unknown>;
export const SalesSliceRuleFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SalesSliceRuleFields on SalesSliceRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}
    `,
    { fragmentName: 'SalesSliceRuleFields' },
) as unknown as TypedDocumentString<SalesSliceRuleFieldsFragment, unknown>;
export const SavedTableViewFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment SavedTableViewFields on SavedTableView {
  id
  name
  filters
  visibleColumns
  scope
  isDefault
}
    `,
    { fragmentName: 'SavedTableViewFields' },
) as unknown as TypedDocumentString<SavedTableViewFieldsFragment, unknown>;
export const TerritoryFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment TerritoryFields on Territory {
  id
  uuid
  name
  type
  departmentErpId
  channelId
  channelName
  status
  headAdministratorId
  headName
  currentAssigneeId
  currentAssigneeName
  currentMemberCount
  canEdit
}
    `,
    { fragmentName: 'TerritoryFields' },
) as unknown as TypedDocumentString<TerritoryFieldsFragment, unknown>;
export const TerritoryProductRuleFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment TerritoryProductRuleFields on TerritoryProductRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}
    `,
    { fragmentName: 'TerritoryProductRuleFields' },
) as unknown as TypedDocumentString<TerritoryProductRuleFieldsFragment, unknown>;
export const TerritoryProductConflictFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment TerritoryProductConflictFields on TerritoryProductConflict {
  counterpartyId
  counterpartyErpId
  otherTerritoryId
  otherTerritoryName
  products
  from
  to
}
    `,
    { fragmentName: 'TerritoryProductConflictFields' },
) as unknown as TypedDocumentString<TerritoryProductConflictFieldsFragment, unknown>;
export const ProductControlRuleFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ProductControlRuleFields on ProductControlRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}
    `,
    { fragmentName: 'ProductControlRuleFields' },
) as unknown as TypedDocumentString<ProductControlRuleFieldsFragment, unknown>;
export const TerritoryTransferFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment TerritoryTransferFields on TerritoryTransferRequest {
  id
  number
  kind
  productCount
  fromTerritoryId
  fromTerritoryName
  toTerritoryId
  toTerritoryName
  counterpartyCount
  reason
  effectiveDate
  status
  statusReason
  approvalUrl
  receivingHeadAdministratorId
  createdAt
}
    `,
    { fragmentName: 'TerritoryTransferFields' },
) as unknown as TypedDocumentString<TerritoryTransferFieldsFragment, unknown>;
export const VisibilityGrantFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment VisibilityGrantFields on VisibilityGrant {
  id
  granteeAdministratorId
  granteeName
  managerAdministratorId
  managerName
  validFrom
  validTo
  reason
  grantedByName
  revokedAt
  createdAt
  status
}
    `,
    { fragmentName: 'VisibilityGrantFields' },
) as unknown as TypedDocumentString<VisibilityGrantFieldsFragment, unknown>;
export const ChangeOwnPasswordDocument = new TypedDocumentString(`
    mutation ChangeOwnPassword($password: String!) {
  updateActiveAdministrator(input: {password: $password}) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    ChangeOwnPasswordMutation,
    ChangeOwnPasswordMutationVariables
>;
export const StartActingSessionDocument = new TypedDocumentString(`
    mutation StartActingSession($counterpartyId: ID!, $tradingPointId: ID) {
  startActingSession(
    counterpartyId: $counterpartyId
    tradingPointId: $tradingPointId
  ) {
    ticket
    storefrontUrl
    expiresAt
  }
}
    `) as unknown as TypedDocumentString<
    StartActingSessionMutation,
    StartActingSessionMutationVariables
>;
export const AnalyticsReportsDocument = new TypedDocumentString(`
    query AnalyticsReports {
  analyticsReports {
    key
    title
    description
    area
    status
    note
  }
}
    `) as unknown as TypedDocumentString<AnalyticsReportsQuery, AnalyticsReportsQueryVariables>;
export const ActiveAdministratorDocument = new TypedDocumentString(`
    query ActiveAdministrator {
  activeAdministrator {
    ...ActiveAdministratorFields
  }
}
    fragment ActiveAdministratorFields on Administrator {
  id
  firstName
  lastName
  emailAddress
  customFields {
    departmentId
    branchId
  }
  user {
    identifier
    customFields {
      passwordChangeRequired
    }
    roles {
      code
      description
      permissions
    }
  }
}`) as unknown as TypedDocumentString<ActiveAdministratorQuery, ActiveAdministratorQueryVariables>;
export const LoginDocument = new TypedDocumentString(`
    mutation Login($username: String!, $password: String!, $rememberMe: Boolean) {
  login(username: $username, password: $password, rememberMe: $rememberMe) {
    __typename
    ... on CurrentUser {
      id
    }
    ... on InvalidCredentialsError {
      errorCode
    }
  }
}
    `) as unknown as TypedDocumentString<LoginMutation, LoginMutationVariables>;
export const LogoutDocument = new TypedDocumentString(`
    mutation Logout {
  logout {
    success
  }
}
    `) as unknown as TypedDocumentString<LogoutMutation, LogoutMutationVariables>;
export const WarehousesDocument = new TypedDocumentString(`
    query Warehouses {
  warehouses {
    ...WarehouseFields
  }
}
    fragment WarehouseFields on Warehouse {
  id
  erpId
  name
  branchId
  isActive
  includedInBranchAtp
}`) as unknown as TypedDocumentString<WarehousesQuery, WarehousesQueryVariables>;
export const BranchOptionsDocument = new TypedDocumentString(`
    query BranchOptions {
  branches {
    id
    erpId
    name
  }
}
    `) as unknown as TypedDocumentString<BranchOptionsQuery, BranchOptionsQueryVariables>;
export const PriceTypeOptionsDocument = new TypedDocumentString(`
    query PriceTypeOptions {
  priceTypes {
    id
    code
    name
  }
}
    `) as unknown as TypedDocumentString<PriceTypeOptionsQuery, PriceTypeOptionsQueryVariables>;
export const UpdateWarehouseBranchAssignmentDocument = new TypedDocumentString(`
    mutation UpdateWarehouseBranchAssignment($warehouseId: ID!, $branchId: String!, $includedInBranchAtp: Boolean!) {
  updateWarehouseBranchAssignment(
    warehouseId: $warehouseId
    branchId: $branchId
    includedInBranchAtp: $includedInBranchAtp
  ) {
    ...WarehouseFields
  }
}
    fragment WarehouseFields on Warehouse {
  id
  erpId
  name
  branchId
  isActive
  includedInBranchAtp
}`) as unknown as TypedDocumentString<
    UpdateWarehouseBranchAssignmentMutation,
    UpdateWarehouseBranchAssignmentMutationVariables
>;
export const BranchSettingsForBranchDocument = new TypedDocumentString(`
    query BranchSettingsForBranch($branchId: String!) {
  branchSettings(branchId: $branchId) {
    ...BranchSettingsFields
  }
}
    fragment BranchSettingsFields on BranchSettings {
  id
  branchId
  defaultPriceTypeId
  visiblePriceTypeIds
  defaultWarehouseId
  visibleWarehouseIds
  packagesOnly
  prepaymentReserveDays
  prepaymentMaxReservationDays
  deferredMaxReservationDays
  proformaPaymentTermDays
}`) as unknown as TypedDocumentString<
    BranchSettingsForBranchQuery,
    BranchSettingsForBranchQueryVariables
>;
export const SetBranchSettingsDocument = new TypedDocumentString(`
    mutation SetBranchSettings($branchId: String!, $defaultPriceTypeId: String!, $visiblePriceTypeIds: [String!], $defaultWarehouseId: String!, $visibleWarehouseIds: [String!], $packagesOnly: Boolean!, $prepaymentReserveDays: Int!, $prepaymentMaxReservationDays: Int!, $deferredMaxReservationDays: Int!, $proformaPaymentTermDays: Int!) {
  setBranchSettings(
    branchId: $branchId
    defaultPriceTypeId: $defaultPriceTypeId
    visiblePriceTypeIds: $visiblePriceTypeIds
    defaultWarehouseId: $defaultWarehouseId
    visibleWarehouseIds: $visibleWarehouseIds
    packagesOnly: $packagesOnly
    prepaymentReserveDays: $prepaymentReserveDays
    prepaymentMaxReservationDays: $prepaymentMaxReservationDays
    deferredMaxReservationDays: $deferredMaxReservationDays
    proformaPaymentTermDays: $proformaPaymentTermDays
  ) {
    ...BranchSettingsFields
  }
}
    fragment BranchSettingsFields on BranchSettings {
  id
  branchId
  defaultPriceTypeId
  visiblePriceTypeIds
  defaultWarehouseId
  visibleWarehouseIds
  packagesOnly
  prepaymentReserveDays
  prepaymentMaxReservationDays
  deferredMaxReservationDays
  proformaPaymentTermDays
}`) as unknown as TypedDocumentString<
    SetBranchSettingsMutation,
    SetBranchSettingsMutationVariables
>;
export const BulkOperationCatalogDocument = new TypedDocumentString(`
    query BulkOperationCatalog {
  bulkOperationCatalog {
    type
    title
    description
    area
    undoable
    supportsMatching
    maxRecords
  }
}
    `) as unknown as TypedDocumentString<
    BulkOperationCatalogQuery,
    BulkOperationCatalogQueryVariables
>;
export const BulkBatchesDocument = new TypedDocumentString(`
    query BulkBatches($options: BulkBatchListOptions) {
  bulkBatches(options: $options) {
    totalItems
    items {
      ...BulkBatchFields
    }
  }
}
    fragment BulkBatchFields on BulkBatch {
  uuid
  number
  operationType
  parameters
  status
  createdById
  createdByName
  undoOfUuid
  totalCount
  appliedCount
  skippedCount
  failedCount
  startedAt
  finishedAt
  createdAt
  errorMessage
  undoable
}`) as unknown as TypedDocumentString<BulkBatchesQuery, BulkBatchesQueryVariables>;
export const BulkBatchDocument = new TypedDocumentString(`
    query BulkBatch($uuid: String!) {
  bulkBatch(uuid: $uuid) {
    ...BulkBatchFields
  }
}
    fragment BulkBatchFields on BulkBatch {
  uuid
  number
  operationType
  parameters
  status
  createdById
  createdByName
  undoOfUuid
  totalCount
  appliedCount
  skippedCount
  failedCount
  startedAt
  finishedAt
  createdAt
  errorMessage
  undoable
}`) as unknown as TypedDocumentString<BulkBatchQuery, BulkBatchQueryVariables>;
export const BulkBatchItemsDocument = new TypedDocumentString(`
    query BulkBatchItems($uuid: String!, $options: BulkBatchItemListOptions) {
  bulkBatchItems(uuid: $uuid, options: $options) {
    totalItems
    items {
      ...BulkBatchItemFields
    }
  }
}
    fragment BulkBatchItemFields on BulkBatchItem {
  targetId
  label
  previewOutcome
  previewReasonCode
  outcome
  reasonCode
  message
}`) as unknown as TypedDocumentString<BulkBatchItemsQuery, BulkBatchItemsQueryVariables>;
export const PreviewBulkBatchDocument = new TypedDocumentString(`
    mutation PreviewBulkBatch($type: String!, $parameters: JSON, $selection: BulkSelectionInput!) {
  previewBulkBatch(type: $type, parameters: $parameters, selection: $selection) {
    ...BulkBatchFields
  }
}
    fragment BulkBatchFields on BulkBatch {
  uuid
  number
  operationType
  parameters
  status
  createdById
  createdByName
  undoOfUuid
  totalCount
  appliedCount
  skippedCount
  failedCount
  startedAt
  finishedAt
  createdAt
  errorMessage
  undoable
}`) as unknown as TypedDocumentString<PreviewBulkBatchMutation, PreviewBulkBatchMutationVariables>;
export const RunBulkBatchDocument = new TypedDocumentString(`
    mutation RunBulkBatch($uuid: String!) {
  runBulkBatch(uuid: $uuid) {
    ...BulkBatchFields
  }
}
    fragment BulkBatchFields on BulkBatch {
  uuid
  number
  operationType
  parameters
  status
  createdById
  createdByName
  undoOfUuid
  totalCount
  appliedCount
  skippedCount
  failedCount
  startedAt
  finishedAt
  createdAt
  errorMessage
  undoable
}`) as unknown as TypedDocumentString<RunBulkBatchMutation, RunBulkBatchMutationVariables>;
export const UndoBulkBatchDocument = new TypedDocumentString(`
    mutation UndoBulkBatch($uuid: String!) {
  undoBulkBatch(uuid: $uuid) {
    ...BulkBatchFields
  }
}
    fragment BulkBatchFields on BulkBatch {
  uuid
  number
  operationType
  parameters
  status
  createdById
  createdByName
  undoOfUuid
  totalCount
  appliedCount
  skippedCount
  failedCount
  startedAt
  finishedAt
  createdAt
  errorMessage
  undoable
}`) as unknown as TypedDocumentString<UndoBulkBatchMutation, UndoBulkBatchMutationVariables>;
export const CategoryVisibilityCollectionsDocument = new TypedDocumentString(`
    query CategoryVisibilityCollections($skip: Int!, $take: Int!) {
  collections(
    options: {filter: {slug: {contains: "cat-"}}, skip: $skip, take: $take}
  ) {
    items {
      ...CategoryCollectionFields
    }
    totalItems
  }
}
    fragment CategoryCollectionFields on Collection {
  id
  name
  slug
  isPrivate
  breadcrumbs {
    id
    name
  }
  customFields {
    visibilityOverride
  }
}`) as unknown as TypedDocumentString<
    CategoryVisibilityCollectionsQuery,
    CategoryVisibilityCollectionsQueryVariables
>;
export const SetCategoryVisibilityOverrideDocument = new TypedDocumentString(`
    mutation SetCategoryVisibilityOverride($id: ID!, $visibilityOverride: String, $isPrivate: Boolean) {
  updateCollection(
    input: {id: $id, isPrivate: $isPrivate, customFields: {visibilityOverride: $visibilityOverride}}
  ) {
    ...CategoryCollectionFields
  }
}
    fragment CategoryCollectionFields on Collection {
  id
  name
  slug
  isPrivate
  breadcrumbs {
    id
    name
  }
  customFields {
    visibilityOverride
  }
}`) as unknown as TypedDocumentString<
    SetCategoryVisibilityOverrideMutation,
    SetCategoryVisibilityOverrideMutationVariables
>;
export const ChangeJournalForEntityDocument = new TypedDocumentString(`
    query ChangeJournalForEntity($entityType: String!, $entityId: ID!, $filter: ChangeJournalFilter, $skip: Int, $take: Int) {
  changeJournalForEntity(
    entityType: $entityType
    entityId: $entityId
    filter: $filter
    skip: $skip
    take: $take
  ) {
    items {
      ...ChangeJournalEntryFields
    }
    totalItems
  }
}
    fragment ChangeJournalEntryFields on ChangeJournalEntry {
  id
  occurredAt
  actorType
  userId
  administratorId
  source
  entityType
  entityId
  action
  changes
}`) as unknown as TypedDocumentString<
    ChangeJournalForEntityQuery,
    ChangeJournalForEntityQueryVariables
>;
export const ChangeJournalDocument = new TypedDocumentString(`
    query ChangeJournal($filter: ChangeJournalFilter, $skip: Int, $take: Int) {
  changeJournal(filter: $filter, skip: $skip, take: $take) {
    items {
      ...ChangeJournalEntryFields
    }
    totalItems
  }
}
    fragment ChangeJournalEntryFields on ChangeJournalEntry {
  id
  occurredAt
  actorType
  userId
  administratorId
  source
  entityType
  entityId
  action
  changes
}`) as unknown as TypedDocumentString<ChangeJournalQuery, ChangeJournalQueryVariables>;
export const ChangeJournalUserSuggestionsDocument = new TypedDocumentString(`
    query ChangeJournalUserSuggestions($prefix: String!) {
  changeJournalUserSuggestions(prefix: $prefix, limit: 10)
}
    `) as unknown as TypedDocumentString<
    ChangeJournalUserSuggestionsQuery,
    ChangeJournalUserSuggestionsQueryVariables
>;
export const DefaultCurrencyDocument = new TypedDocumentString(`
    query DefaultCurrency {
  activeChannel {
    defaultCurrencyCode
  }
}
    `) as unknown as TypedDocumentString<DefaultCurrencyQuery, DefaultCurrencyQueryVariables>;
export const CheckDefinitionsDocument = new TypedDocumentString(`
    query CheckDefinitions {
  checkDefinitions {
    code
    subjectType
    stages
    description
    defaultConsequence
    allowedConsequences
    stageConsequences
    stageDefaults
    defaultEnabled
  }
}
    `) as unknown as TypedDocumentString<CheckDefinitionsQuery, CheckDefinitionsQueryVariables>;
export const CheckPoliciesDocument = new TypedDocumentString(`
    query CheckPolicies {
  checkPolicies {
    id
    checkCode
    stage
    branchId
    consequence
    recipient
    enabled
  }
}
    `) as unknown as TypedDocumentString<CheckPoliciesQuery, CheckPoliciesQueryVariables>;
export const UpdateCheckPolicyDocument = new TypedDocumentString(`
    mutation UpdateCheckPolicy($input: UpdateCheckPolicyInput!) {
  updateCheckPolicy(input: $input) {
    id
    checkCode
    stage
    branchId
    consequence
    recipient
    enabled
  }
}
    `) as unknown as TypedDocumentString<
    UpdateCheckPolicyMutation,
    UpdateCheckPolicyMutationVariables
>;
export const ResetCheckPolicyOverrideDocument = new TypedDocumentString(`
    mutation ResetCheckPolicyOverride($checkCode: String!, $stage: String!, $branchId: String!) {
  resetCheckPolicyOverride(
    checkCode: $checkCode
    stage: $stage
    branchId: $branchId
  )
}
    `) as unknown as TypedDocumentString<
    ResetCheckPolicyOverrideMutation,
    ResetCheckPolicyOverrideMutationVariables
>;
export const CounterpartyContractsDocument = new TypedDocumentString(`
    query CounterpartyContracts($counterpartyId: ID!, $search: String, $withoutScan: Boolean, $skip: Int, $take: Int) {
  counterpartyContracts(
    counterpartyId: $counterpartyId
    search: $search
    withoutScan: $withoutScan
    skip: $skip
    take: $take
  ) {
    items {
      id
      erpId
      name
      isActive
      currency
      hasScan
      files {
        id
        uuid
        kind
        fileName
        uploadedBy
        createdAt
        downloadUrl
      }
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyContractsQuery,
    CounterpartyContractsQueryVariables
>;
export const UploadContractFileDocument = new TypedDocumentString(`
    mutation UploadContractFile($contractId: ID!, $kind: String!, $file: Upload!) {
  uploadContractFile(contractId: $contractId, kind: $kind, file: $file) {
    id
    uuid
  }
}
    `) as unknown as TypedDocumentString<
    UploadContractFileMutation,
    UploadContractFileMutationVariables
>;
export const DeleteContractFileDocument = new TypedDocumentString(`
    mutation DeleteContractFile($uuid: String!) {
  deleteContractFile(uuid: $uuid)
}
    `) as unknown as TypedDocumentString<
    DeleteContractFileMutation,
    DeleteContractFileMutationVariables
>;
export const CounterpartyContractTermsDocument = new TypedDocumentString(`
    query CounterpartyContractTerms($counterpartyId: ID!) {
  contracts(counterpartyId: $counterpartyId) {
    ...ContractFields
  }
}
    fragment ContractFields on Contract {
  id
  uuid
  number
  version
  erpId
  awaitingErp
  counterpartyId
  name
  organizationId
  priceTypeId
  currency
  contractKind
  contractType
  paymentKind
  paymentDelayDays
  brandManufacturerId
  isActive
  contractDate
  settlementMode
  validFrom
  validTo
  status
  creditLimit
  effectiveCreditLimit
  debtDaysLimit
  controlledIndividually
  isCustomerContract
}`) as unknown as TypedDocumentString<
    CounterpartyContractTermsQuery,
    CounterpartyContractTermsQueryVariables
>;
export const ContractCardDocument = new TypedDocumentString(`
    query ContractCard($id: ID!) {
  contract(id: $id) {
    ...ContractFields
  }
}
    fragment ContractFields on Contract {
  id
  uuid
  number
  version
  erpId
  awaitingErp
  counterpartyId
  name
  organizationId
  priceTypeId
  currency
  contractKind
  contractType
  paymentKind
  paymentDelayDays
  brandManufacturerId
  isActive
  contractDate
  settlementMode
  validFrom
  validTo
  status
  creditLimit
  effectiveCreditLimit
  debtDaysLimit
  controlledIndividually
  isCustomerContract
}`) as unknown as TypedDocumentString<ContractCardQuery, ContractCardQueryVariables>;
export const ContractSettingsDocument = new TypedDocumentString(`
    query ContractSettings {
  globalSettings {
    customFields {
      contractMaxTermMonths
      contractExpiringDays
    }
  }
}
    `) as unknown as TypedDocumentString<ContractSettingsQuery, ContractSettingsQueryVariables>;
export const CreateContractDocument = new TypedDocumentString(`
    mutation CreateContract($input: CreateContractInput!) {
  createContract(input: $input) {
    ...ContractFields
  }
}
    fragment ContractFields on Contract {
  id
  uuid
  number
  version
  erpId
  awaitingErp
  counterpartyId
  name
  organizationId
  priceTypeId
  currency
  contractKind
  contractType
  paymentKind
  paymentDelayDays
  brandManufacturerId
  isActive
  contractDate
  settlementMode
  validFrom
  validTo
  status
  creditLimit
  effectiveCreditLimit
  debtDaysLimit
  controlledIndividually
  isCustomerContract
}`) as unknown as TypedDocumentString<CreateContractMutation, CreateContractMutationVariables>;
export const UpdateContractDocument = new TypedDocumentString(`
    mutation UpdateContract($input: UpdateContractInput!) {
  updateContract(input: $input) {
    ...ContractFields
  }
}
    fragment ContractFields on Contract {
  id
  uuid
  number
  version
  erpId
  awaitingErp
  counterpartyId
  name
  organizationId
  priceTypeId
  currency
  contractKind
  contractType
  paymentKind
  paymentDelayDays
  brandManufacturerId
  isActive
  contractDate
  settlementMode
  validFrom
  validTo
  status
  creditLimit
  effectiveCreditLimit
  debtDaysLimit
  controlledIndividually
  isCustomerContract
}`) as unknown as TypedDocumentString<UpdateContractMutation, UpdateContractMutationVariables>;
export const RenewContractDocument = new TypedDocumentString(`
    mutation RenewContract($id: ID!, $termMonths: Int, $validTo: String) {
  renewContract(id: $id, termMonths: $termMonths, validTo: $validTo) {
    ...ContractFields
  }
}
    fragment ContractFields on Contract {
  id
  uuid
  number
  version
  erpId
  awaitingErp
  counterpartyId
  name
  organizationId
  priceTypeId
  currency
  contractKind
  contractType
  paymentKind
  paymentDelayDays
  brandManufacturerId
  isActive
  contractDate
  settlementMode
  validFrom
  validTo
  status
  creditLimit
  effectiveCreditLimit
  debtDaysLimit
  controlledIndividually
  isCustomerContract
}`) as unknown as TypedDocumentString<RenewContractMutation, RenewContractMutationVariables>;
export const ContractAmendmentsDocument = new TypedDocumentString(`
    query ContractAmendments($contractId: ID!) {
  contractAmendments(contractId: $contractId) {
    id
    number
    effectiveFrom
    type
    beforeValues
    afterValues
    reason
    createdByAdministratorId
    createdAt
  }
}
    `) as unknown as TypedDocumentString<ContractAmendmentsQuery, ContractAmendmentsQueryVariables>;
export const ExpiringContractsDocument = new TypedDocumentString(`
    query ExpiringContracts($withinDays: Int, $options: ExpiringContractListOptions) {
  contractsExpiring(withinDays: $withinDays, options: $options) {
    items {
      id
      number
      name
      counterpartyId
      counterpartyName
      organizationId
      validFrom
      validTo
      status
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<ExpiringContractsQuery, ExpiringContractsQueryVariables>;
export const ContractCommitmentsDocument = new TypedDocumentString(`
    query ContractCommitments($contractId: ID!) {
  contractCommitments(contractId: $contractId) {
    ...ContractCommitmentFields
  }
}
    fragment ContractCommitmentFields on ContractCommitment {
  id
  number
  contractId
  kind
  scope
  brandManufacturerId
  productCategoryId
  target
  mode
  validFrom
  validTo
  effectiveFrom
  effectiveTo
  currency
  isActive
  consumption {
    state
    consumed
    remaining
    percent
  }
}`) as unknown as TypedDocumentString<ContractCommitmentsQuery, ContractCommitmentsQueryVariables>;
export const CreateContractCommitmentDocument = new TypedDocumentString(`
    mutation CreateContractCommitment($input: CreateContractCommitmentInput!) {
  createContractCommitment(input: $input) {
    ...ContractCommitmentFields
  }
}
    fragment ContractCommitmentFields on ContractCommitment {
  id
  number
  contractId
  kind
  scope
  brandManufacturerId
  productCategoryId
  target
  mode
  validFrom
  validTo
  effectiveFrom
  effectiveTo
  currency
  isActive
  consumption {
    state
    consumed
    remaining
    percent
  }
}`) as unknown as TypedDocumentString<
    CreateContractCommitmentMutation,
    CreateContractCommitmentMutationVariables
>;
export const UpdateContractCommitmentDocument = new TypedDocumentString(`
    mutation UpdateContractCommitment($input: UpdateContractCommitmentInput!) {
  updateContractCommitment(input: $input) {
    ...ContractCommitmentFields
  }
}
    fragment ContractCommitmentFields on ContractCommitment {
  id
  number
  contractId
  kind
  scope
  brandManufacturerId
  productCategoryId
  target
  mode
  validFrom
  validTo
  effectiveFrom
  effectiveTo
  currency
  isActive
  consumption {
    state
    consumed
    remaining
    percent
  }
}`) as unknown as TypedDocumentString<
    UpdateContractCommitmentMutation,
    UpdateContractCommitmentMutationVariables
>;
export const DeactivateContractCommitmentDocument = new TypedDocumentString(`
    mutation DeactivateContractCommitment($id: ID!, $reason: String) {
  deactivateContractCommitment(id: $id, reason: $reason) {
    ...ContractCommitmentFields
  }
}
    fragment ContractCommitmentFields on ContractCommitment {
  id
  number
  contractId
  kind
  scope
  brandManufacturerId
  productCategoryId
  target
  mode
  validFrom
  validTo
  effectiveFrom
  effectiveTo
  currency
  isActive
  consumption {
    state
    consumed
    remaining
    percent
  }
}`) as unknown as TypedDocumentString<
    DeactivateContractCommitmentMutation,
    DeactivateContractCommitmentMutationVariables
>;
export const ContractReferenceListsDocument = new TypedDocumentString(`
    query ContractReferenceLists {
  priceTypes {
    code
    externalId
    name
    isActive
  }
  activeChannel {
    defaultCurrencyCode
    availableCurrencyCodes
  }
}
    `) as unknown as TypedDocumentString<
    ContractReferenceListsQuery,
    ContractReferenceListsQueryVariables
>;
export const CounterpartyActivationCandidatesDocument = new TypedDocumentString(`
    query CounterpartyActivationCandidates($options: CounterpartyListOptions) {
  counterparties(options: $options) {
    items {
      id
      shortName
      inn
      isActive
      managerErpId
      branchId
      erpGroupLabel
      phone
      officialEmail
      linkedCustomerId
      portalReadiness
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyActivationCandidatesQuery,
    CounterpartyActivationCandidatesQueryVariables
>;
export const CounterpartyActivationCountsDocument = new TypedDocumentString(`
    query CounterpartyActivationCounts($all: CounterpartyListOptions, $ready: CounterpartyListOptions, $missing: CounterpartyListOptions, $duplicate: CounterpartyListOptions, $inactive: CounterpartyListOptions, $activated: CounterpartyListOptions) {
  all: counterparties(options: $all) {
    totalItems
  }
  ready: counterparties(options: $ready) {
    totalItems
  }
  missing: counterparties(options: $missing) {
    totalItems
  }
  duplicate: counterparties(options: $duplicate) {
    totalItems
  }
  inactive: counterparties(options: $inactive) {
    totalItems
  }
  activated: counterparties(options: $activated) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyActivationCountsQuery,
    CounterpartyActivationCountsQueryVariables
>;
export const CounterpartyManagerOptionsDocument = new TypedDocumentString(`
    query CounterpartyManagerOptions {
  counterpartyManagerOptions {
    erpId
    name
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyManagerOptionsQuery,
    CounterpartyManagerOptionsQueryVariables
>;
export const CounterpartyMetricsDocument = new TypedDocumentString(`
    query CounterpartyMetrics($counterpartyId: ID!) {
  counterpartyMetrics(counterpartyId: $counterpartyId) {
    currency
    balanceMinor
    balances {
      currency
      amountMinor
    }
    contractBalances {
      contractId
      contractErpId
      contractName
      organizationName
      currency
      closingBalanceMinor
      openingDate
    }
    salesLast30DaysMinor
    salesPrev30DaysMinor
    salesLast12MonthsMinor
    saleDocumentsLast12Months
    averageCheckMinor
    openOrdersCount
    computedAt
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyMetricsQuery,
    CounterpartyMetricsQueryVariables
>;
export const CounterpartyOverdueDocument = new TypedDocumentString(`
    query CounterpartyOverdue($counterpartyId: ID!) {
  counterpartyOverdue(counterpartyId: $counterpartyId) {
    amount
    currency
    oldestDays
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyOverdueQuery,
    CounterpartyOverdueQueryVariables
>;
export const CounterpartyPortalUsersDocument = new TypedDocumentString(`
    query CounterpartyPortalUsers($counterpartyId: ID!) {
  counterparty(id: $counterpartyId) {
    id
    portalUsers {
      id
      firstName
      lastName
      emailAddress
      active
      createdAt
      emailConfirmationPending
      emailConfirmationSentAt
      customFields {
        portalRole
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyPortalUsersQuery,
    CounterpartyPortalUsersQueryVariables
>;
export const ResendEmailConfirmationDocument = new TypedDocumentString(`
    mutation ResendEmailConfirmation($customerId: ID!) {
  resendEmailConfirmation(customerId: $customerId)
}
    `) as unknown as TypedDocumentString<
    ResendEmailConfirmationMutation,
    ResendEmailConfirmationMutationVariables
>;
export const CounterpartyTeamDocument = new TypedDocumentString(`
    query CounterpartyTeam($id: ID!) {
  counterparty(id: $id) {
    teamMembers {
      ...CounterpartyTeamMemberFields
    }
  }
}
    fragment CounterpartyTeamMemberFields on CounterpartyTeamMember {
  id
  administratorId
  role
  phone
  createdAt
}`) as unknown as TypedDocumentString<CounterpartyTeamQuery, CounterpartyTeamQueryVariables>;
export const AddCounterpartyTeamMemberDocument = new TypedDocumentString(`
    mutation AddCounterpartyTeamMember($counterpartyId: ID!, $administratorId: ID!, $role: String!, $phone: String) {
  addCounterpartyTeamMember(
    counterpartyId: $counterpartyId
    administratorId: $administratorId
    role: $role
    phone: $phone
  ) {
    ...CounterpartyTeamMemberFields
  }
}
    fragment CounterpartyTeamMemberFields on CounterpartyTeamMember {
  id
  administratorId
  role
  phone
  createdAt
}`) as unknown as TypedDocumentString<
    AddCounterpartyTeamMemberMutation,
    AddCounterpartyTeamMemberMutationVariables
>;
export const RemoveCounterpartyTeamMemberDocument = new TypedDocumentString(`
    mutation RemoveCounterpartyTeamMember($counterpartyId: ID!, $administratorId: ID!) {
  removeCounterpartyTeamMember(
    counterpartyId: $counterpartyId
    administratorId: $administratorId
  )
}
    `) as unknown as TypedDocumentString<
    RemoveCounterpartyTeamMemberMutation,
    RemoveCounterpartyTeamMemberMutationVariables
>;
export const CreditTermRequestsPageDocument = new TypedDocumentString(`
    query CreditTermRequestsPage($options: CreditTermExtensionListOptions) {
  page: creditTermExtensionRequestList(options: $options) {
    totalItems
    items {
      ...CreditTermRequestRowFields
    }
  }
}
    fragment CreditTermRequestRowFields on CreditTermExtensionRequest {
  id
  number
  status
  counterpartyErpId
  counterpartyName
  currentTermDays
  requestedExtraDays
  requestedAmount
  justification
  statusReason
  createdAt
  decidedAt
}`) as unknown as TypedDocumentString<
    CreditTermRequestsPageQuery,
    CreditTermRequestsPageQueryVariables
>;
export const CreditTermRequestViewCountsDocument = new TypedDocumentString(`
    query CreditTermRequestViewCounts($all: CreditTermExtensionFilterParameter, $submitted: CreditTermExtensionFilterParameter, $approved: CreditTermExtensionFilterParameter, $rejected: CreditTermExtensionFilterParameter) {
  all: creditTermExtensionRequestList(options: {take: 0, filter: $all}) {
    totalItems
  }
  submitted: creditTermExtensionRequestList(
    options: {take: 0, filter: $submitted}
  ) {
    totalItems
  }
  approved: creditTermExtensionRequestList(options: {take: 0, filter: $approved}) {
    totalItems
  }
  rejected: creditTermExtensionRequestList(options: {take: 0, filter: $rejected}) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    CreditTermRequestViewCountsQuery,
    CreditTermRequestViewCountsQueryVariables
>;
export const CreditWarningPercentDocument = new TypedDocumentString(`
    query CreditWarningPercent {
  creditWarningPercent
}
    `) as unknown as TypedDocumentString<
    CreditWarningPercentQuery,
    CreditWarningPercentQueryVariables
>;
export const SetCreditWarningPercentDocument = new TypedDocumentString(`
    mutation SetCreditWarningPercent($percent: Int!) {
  setCreditWarningPercent(percent: $percent)
}
    `) as unknown as TypedDocumentString<
    SetCreditWarningPercentMutation,
    SetCreditWarningPercentMutationVariables
>;
export const CustomerPlanTotalMetricsDocument = new TypedDocumentString(`
    query CustomerPlanTotalMetrics {
  salesPlanMetrics {
    code
    name
    additive
  }
}
    `) as unknown as TypedDocumentString<
    CustomerPlanTotalMetricsQuery,
    CustomerPlanTotalMetricsQueryVariables
>;
export const CustomerPlanTotalLevelDocument = new TypedDocumentString(`
    query CustomerPlanTotalLevel($period: CustomerPlanTotalPeriod!, $person: String, $skip: Int, $take: Int) {
  customerPlanTotalLevel(
    period: $period
    person: $person
    skip: $skip
    take: $take
  ) {
    path {
      personErpId
      name
    }
    node {
      personErpId
      name
      totals {
        ...CustomerPlanTotalSumsFields
      }
    }
    children {
      personErpId
      name
      totals {
        ...CustomerPlanTotalSumsFields
      }
    }
    childCount
    directCustomers
  }
}
    fragment CustomerPlanTotalSumsFields on CustomerPlanTotalSums {
  customers
  total
  primaryAmount
  productAmount
  missingPrimary
  missingProduct
  draftOnly
  notAdded
  otherTerritory
}`) as unknown as TypedDocumentString<
    CustomerPlanTotalLevelQuery,
    CustomerPlanTotalLevelQueryVariables
>;
export const CustomerPlanTotalsDocument = new TypedDocumentString(`
    query CustomerPlanTotals($period: CustomerPlanTotalPeriod!, $person: String, $options: CustomerPlanTotalListOptions) {
  customerPlanTotals(period: $period, person: $person, options: $options) {
    items {
      ...CustomerPlanTotalFields
    }
    totalItems
  }
}
    fragment CustomerPlanTotalFields on CustomerPlanTotal {
  counterpartyId
  counterpartyName
  total
  primaryAmount
  productAmount
  missingPrimary
  missingProduct
  draftOnly
  notAdded
  otherTerritory
  uncoveredMonths
  parts {
    territoryId
    territoryName
    territoryType
    channelName
    amount
    uncoveredMonths
    plans {
      planId
      number
      periodStart
      periodEnd
      amount
      state
    }
  }
}`) as unknown as TypedDocumentString<CustomerPlanTotalsQuery, CustomerPlanTotalsQueryVariables>;
export const CustomerPlanTotalsForDocument = new TypedDocumentString(`
    query CustomerPlanTotalsFor($period: CustomerPlanTotalPeriod!, $counterpartyIds: [ID!]!) {
  customerPlanTotalsFor(period: $period, counterpartyIds: $counterpartyIds) {
    ...CustomerPlanTotalFields
  }
}
    fragment CustomerPlanTotalFields on CustomerPlanTotal {
  counterpartyId
  counterpartyName
  total
  primaryAmount
  productAmount
  missingPrimary
  missingProduct
  draftOnly
  notAdded
  otherTerritory
  uncoveredMonths
  parts {
    territoryId
    territoryName
    territoryType
    channelName
    amount
    uncoveredMonths
    plans {
      planId
      number
      periodStart
      periodEnd
      amount
      state
    }
  }
}`) as unknown as TypedDocumentString<
    CustomerPlanTotalsForQuery,
    CustomerPlanTotalsForQueryVariables
>;
export const CustomersPageDocument = new TypedDocumentString(`
    query CustomersPage($options: CounterpartyListOptions) {
  counterparties(options: $options) {
    items {
      ...CustomerListItemFields
      portalState
      lastOrderAt
      hasUnscannedActiveContract
    }
    totalItems
  }
}
    fragment CustomerListItemFields on Counterparty {
  id
  shortName
  legalName
  inn
  innStatus
  isActive
  priceType
  assignedManagerId
  managerErpId
  branchId
  erpGroupLabel
  tradingPoints {
    id
    name
    address
    latitude
    longitude
    workingHours
    deliveryComment
    isActive
    defects
    customerUsable
    contacts {
      name
      phone
      email
      isPrimary
    }
  }
}`) as unknown as TypedDocumentString<CustomersPageQuery, CustomersPageQueryVariables>;
export const CustomerFilterSuggestionsDocument = new TypedDocumentString(`
    query CustomerFilterSuggestions($field: String!, $prefix: String!, $group: Boolean) {
  counterpartyFilterSuggestions(
    field: $field
    prefix: $prefix
    limit: 10
    group: $group
  )
}
    `) as unknown as TypedDocumentString<
    CustomerFilterSuggestionsQuery,
    CustomerFilterSuggestionsQueryVariables
>;
export const CustomersViewCountsDocument = new TypedDocumentString(`
    query CustomersViewCounts($all: CounterpartyListOptions, $none: CounterpartyListOptions, $invited: CounterpartyListOptions, $verified: CounterpartyListOptions, $active: CounterpartyListOptions) {
  all: counterparties(options: $all) {
    totalItems
  }
  none: counterparties(options: $none) {
    totalItems
  }
  invited: counterparties(options: $invited) {
    totalItems
  }
  verified: counterparties(options: $verified) {
    totalItems
  }
  active: counterparties(options: $active) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    CustomersViewCountsQuery,
    CustomersViewCountsQueryVariables
>;
export const UnassignedCounterpartyCountDocument = new TypedDocumentString(`
    query UnassignedCounterpartyCount {
  unassignedCounterpartyCount
}
    `) as unknown as TypedDocumentString<
    UnassignedCounterpartyCountQuery,
    UnassignedCounterpartyCountQueryVariables
>;
export const CustomersSummaryDocument = new TypedDocumentString(`
    query CustomersSummary {
  counterpartySummary {
    totalCount
    activeCount
    totalCreditBalance
    highUsageCount
  }
}
    `) as unknown as TypedDocumentString<CustomersSummaryQuery, CustomersSummaryQueryVariables>;
export const CreditLimitExceededCounterpartyIdsDocument = new TypedDocumentString(`
    query CreditLimitExceededCounterpartyIds {
  creditLimitExceededCounterpartyIds
}
    `) as unknown as TypedDocumentString<
    CreditLimitExceededCounterpartyIdsQuery,
    CreditLimitExceededCounterpartyIdsQueryVariables
>;
export const HighUsageCustomersDocument = new TypedDocumentString(`
    query HighUsageCustomers($limit: Int!) {
  highUsageCounterparties(limit: $limit) {
    ...CustomerListItemFields
    creditLimit
    creditBalance
  }
}
    fragment CustomerListItemFields on Counterparty {
  id
  shortName
  legalName
  inn
  innStatus
  isActive
  priceType
  assignedManagerId
  managerErpId
  branchId
  erpGroupLabel
  tradingPoints {
    id
    name
    address
    latitude
    longitude
    workingHours
    deliveryComment
    isActive
    defects
    customerUsable
    contacts {
      name
      phone
      email
      isPrimary
    }
  }
}`) as unknown as TypedDocumentString<HighUsageCustomersQuery, HighUsageCustomersQueryVariables>;
export const CustomerByIdDocument = new TypedDocumentString(`
    query CustomerById($id: ID!) {
  counterparty(id: $id) {
    ...CustomerListItemFields
  }
}
    fragment CustomerListItemFields on Counterparty {
  id
  shortName
  legalName
  inn
  innStatus
  isActive
  priceType
  assignedManagerId
  managerErpId
  branchId
  erpGroupLabel
  tradingPoints {
    id
    name
    address
    latitude
    longitude
    workingHours
    deliveryComment
    isActive
    defects
    customerUsable
    contacts {
      name
      phone
      email
      isPrimary
    }
  }
}`) as unknown as TypedDocumentString<CustomerByIdQuery, CustomerByIdQueryVariables>;
export const CounterpartyShortNameDocument = new TypedDocumentString(`
    query CounterpartyShortName($id: ID!) {
  counterparty(id: $id) {
    shortName
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartyShortNameQuery,
    CounterpartyShortNameQueryVariables
>;
export const ReassignCounterpartyManagerDocument = new TypedDocumentString(`
    mutation ReassignCounterpartyManager($counterpartyId: ID!, $administratorId: ID!) {
  reassignCounterpartyManager(
    counterpartyId: $counterpartyId
    administratorId: $administratorId
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    ReassignCounterpartyManagerMutation,
    ReassignCounterpartyManagerMutationVariables
>;
export const UpdateTradingPointDetailsDocument = new TypedDocumentString(`
    mutation UpdateTradingPointDetails($id: ID!, $input: TradingPointDetailsInput!) {
  updateTradingPointDetails(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    UpdateTradingPointDetailsMutation,
    UpdateTradingPointDetailsMutationVariables
>;
export const SetTradingPointActiveDocument = new TypedDocumentString(`
    mutation SetTradingPointActive($id: ID!, $isActive: Boolean!) {
  setTradingPointActive(id: $id, isActive: $isActive) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    SetTradingPointActiveMutation,
    SetTradingPointActiveMutationVariables
>;
export const PendingTradingPointChangesDocument = new TypedDocumentString(`
    query PendingTradingPointChanges {
  pendingTradingPointChanges {
    ...PendingTradingPointChangeFields
  }
}
    fragment PendingTradingPointChangeFields on TradingPointChange {
  id
  tradingPointId
  name
  address
  latitude
  longitude
  workingHours
  contactName
  contactPhone
}`) as unknown as TypedDocumentString<
    PendingTradingPointChangesQuery,
    PendingTradingPointChangesQueryVariables
>;
export const AcceptTradingPointChangeDocument = new TypedDocumentString(`
    mutation AcceptTradingPointChange($id: ID!) {
  acceptTradingPointChange(id: $id) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    AcceptTradingPointChangeMutation,
    AcceptTradingPointChangeMutationVariables
>;
export const RejectTradingPointChangeDocument = new TypedDocumentString(`
    mutation RejectTradingPointChange($id: ID!, $comment: String) {
  rejectTradingPointChange(id: $id, comment: $comment) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    RejectTradingPointChangeMutation,
    RejectTradingPointChangeMutationVariables
>;
export const CustomerIdForCounterpartyDocument = new TypedDocumentString(`
    query CustomerIdForCounterparty($counterpartyId: String!) {
  customers(options: {take: 1, filter: {counterpartyId: {eq: $counterpartyId}}}) {
    items {
      id
    }
  }
}
    `) as unknown as TypedDocumentString<
    CustomerIdForCounterpartyQuery,
    CustomerIdForCounterpartyQueryVariables
>;
export const CustomerOrdersDocument = new TypedDocumentString(`
    query CustomerOrders($customerId: ID!, $take: Int!) {
  visibleOrders(
    options: {take: $take, sort: {orderPlacedAt: DESC}}
    customerId: $customerId
  ) {
    items {
      ...CustomerOrderItemFields
    }
  }
}
    fragment CustomerOrderItemFields on Order {
  id
  code
  state
  totalWithTax
  currencyCode
  orderPlacedAt
  createdAt
  totalQuantity
  customer {
    firstName
    lastName
  }
  customFields {
    latestFulfillmentState
    placedByAdministratorId
    reservationState
  }
}`) as unknown as TypedDocumentString<CustomerOrdersQuery, CustomerOrdersQueryVariables>;
export const CustomerDocumentsPageDocument = new TypedDocumentString(`
    query CustomerDocumentsPage($counterpartyId: ID!, $options: DocumentListOptions) {
  documents(options: $options, counterpartyId: $counterpartyId) {
    totalItems
    items {
      id
      type
      number
      status
      issueDate
    }
  }
}
    `) as unknown as TypedDocumentString<
    CustomerDocumentsPageQuery,
    CustomerDocumentsPageQueryVariables
>;
export const CustomerDocumentTypesDocument = new TypedDocumentString(`
    query CustomerDocumentTypes($counterpartyId: ID!) {
  documentTypes(counterpartyId: $counterpartyId)
}
    `) as unknown as TypedDocumentString<
    CustomerDocumentTypesQuery,
    CustomerDocumentTypesQueryVariables
>;
export const CreditByCounterpartyIdDocument = new TypedDocumentString(`
    query CreditByCounterpartyId($options: CounterpartyListOptions) {
  counterparties(options: $options) {
    items {
      id
      creditLimit
      creditBalance
      paymentDelayDays
    }
  }
}
    `) as unknown as TypedDocumentString<
    CreditByCounterpartyIdQuery,
    CreditByCounterpartyIdQueryVariables
>;
export const CreditForCounterpartyDocument = new TypedDocumentString(`
    query CreditForCounterparty($id: ID!) {
  counterparty(id: $id) {
    creditLimit
    creditBalance
    paymentDelayDays
  }
}
    `) as unknown as TypedDocumentString<
    CreditForCounterpartyQuery,
    CreditForCounterpartyQueryVariables
>;
export const ActiveDiscountCountsDocument = new TypedDocumentString(`
    query ActiveDiscountCounts($counterpartyIds: [ID!]!) {
  activeDiscountCounts(counterpartyIds: $counterpartyIds) {
    counterpartyId
    count
  }
}
    `) as unknown as TypedDocumentString<
    ActiveDiscountCountsQuery,
    ActiveDiscountCountsQueryVariables
>;
export const TradingPointFilterSuggestionsDocument = new TypedDocumentString(`
    query TradingPointFilterSuggestions($prefix: String!) {
  tradingPointFilterSuggestions(prefix: $prefix, limit: 10) {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<
    TradingPointFilterSuggestionsQuery,
    TradingPointFilterSuggestionsQueryVariables
>;
export const DashboardOrdersDocument = new TypedDocumentString(`
    query DashboardOrders($excludedStates: [String!]!, $since24h: DateTime!, $overdueBefore: DateTime!) {
  activeOrders: visibleOrders(
    options: {take: 0, filter: {state: {notIn: $excludedStates}}}
  ) {
    totalItems
  }
  activeOrdersLast24h: visibleOrders(
    options: {take: 0, filter: {state: {notIn: $excludedStates}, orderPlacedAt: {after: $since24h}}}
  ) {
    totalItems
  }
  awaitingShipment: visibleOrders(
    options: {take: 0, filter: {state: {eq: "PaymentSettled"}}}
  ) {
    totalItems
  }
  overdue: visibleOrders(
    options: {take: 0, filter: {state: {eq: "PaymentSettled"}, orderPlacedAt: {before: $overdueBefore}}}
  ) {
    totalItems
  }
  recentOrdersList: visibleOrders(
    options: {take: 20, sort: {orderPlacedAt: DESC}, filter: {state: {notIn: ["AddingItems", "Draft", "Cancelled"]}}}
  ) {
    items {
      code
      state
      totalWithTax
      currencyCode
      orderPlacedAt
      createdAt
      customer {
        firstName
        lastName
      }
    }
  }
}
    `) as unknown as TypedDocumentString<DashboardOrdersQuery, DashboardOrdersQueryVariables>;
export const DashboardClientsDocument = new TypedDocumentString(`
    query DashboardClients {
  counterpartySummary {
    totalCount
  }
  unassignedCounterpartyCount
}
    `) as unknown as TypedDocumentString<DashboardClientsQuery, DashboardClientsQueryVariables>;
export const WorkAccessDocument = new TypedDocumentString(`
    query WorkAccess {
  workAccess {
    accessToken
    expiresAt
    apiBaseUrl
    source
    hubBaseUrl
  }
}
    `) as unknown as TypedDocumentString<WorkAccessQuery, WorkAccessQueryVariables>;
export const DepartmentBranchOverviewDocument = new TypedDocumentString(`
    query DepartmentBranchOverview {
  departmentBranchOverview {
    ...DepartmentBranchNodeFields
  }
}
    fragment DepartmentBranchNodeFields on DepartmentBranchNode {
  departmentErpId
  name
  parentErpId
  isActive
  ownBranchId
  effectiveBranchId
  inheritedFromErpId
  userCount
  counterpartyCount
}`) as unknown as TypedDocumentString<
    DepartmentBranchOverviewQuery,
    DepartmentBranchOverviewQueryVariables
>;
export const SetDepartmentBranchDocument = new TypedDocumentString(`
    mutation SetDepartmentBranch($departmentErpId: String!, $branchId: String!) {
  setDepartmentBranch(departmentErpId: $departmentErpId, branchId: $branchId)
}
    `) as unknown as TypedDocumentString<
    SetDepartmentBranchMutation,
    SetDepartmentBranchMutationVariables
>;
export const ClearDepartmentBranchDocument = new TypedDocumentString(`
    mutation ClearDepartmentBranch($departmentErpId: String!) {
  clearDepartmentBranch(departmentErpId: $departmentErpId)
}
    `) as unknown as TypedDocumentString<
    ClearDepartmentBranchMutation,
    ClearDepartmentBranchMutationVariables
>;
export const DiscountSetupsPageDocument = new TypedDocumentString(`
    query DiscountSetupsPage($options: DiscountSetupListOptions) {
  discountSetups(options: $options) {
    totalItems
    items {
      ...DiscountSetupRowFields
    }
  }
}
    fragment DiscountSetupRowFields on DiscountSetupRow {
  id
  documentNumber
  percent
  validFrom
  validTo
  status
  inactiveReason
  priceTypeCode
  allProducts
  productMode
  productCount
  recipientCount
  counterparties {
    id
    name
    contractErpId
  }
}`) as unknown as TypedDocumentString<DiscountSetupsPageQuery, DiscountSetupsPageQueryVariables>;
export const DiscountSetupCountsDocument = new TypedDocumentString(`
    query DiscountSetupCounts($counterpartyId: ID) {
  discountSetupCounts(counterpartyId: $counterpartyId) {
    all
    running
    expiringSoon
    upcoming
    expired
    inactive
  }
}
    `) as unknown as TypedDocumentString<
    DiscountSetupCountsQuery,
    DiscountSetupCountsQueryVariables
>;
export const DiscountRegistryPageDocument = new TypedDocumentString(`
    query DiscountRegistryPage($options: DiscountRegistryListOptions) {
  discountRegistryPage(options: $options) {
    items {
      ...DiscountRegistryItemFields
    }
    totalItems
  }
}
    fragment DiscountRegistryItemFields on DiscountRegistryEntry {
  id
  uuid
  number
  createdAt
  ruleErpId
  discountRuleId
  status
  priceTypeCode
  facetCode
  facetValueCode
  percent
  validFrom
  validTo
  justification
  counterpartyIds
}`) as unknown as TypedDocumentString<
    DiscountRegistryPageQuery,
    DiscountRegistryPageQueryVariables
>;
export const DiscountViewCountsDocument = new TypedDocumentString(`
    query DiscountViewCounts($search: String, $filter: DiscountRegistryFilterParameter, $counterpartyId: ID) {
  all: discountRegistryPage(
    options: {take: 0, search: $search, filter: $filter, counterpartyId: $counterpartyId}
  ) {
    totalItems
  }
  active: discountRegistryPage(
    options: {take: 0, status: "active", search: $search, filter: $filter, counterpartyId: $counterpartyId}
  ) {
    totalItems
  }
  expiringSoon: discountRegistryPage(
    options: {take: 0, status: "expiring-soon", search: $search, filter: $filter, counterpartyId: $counterpartyId}
  ) {
    totalItems
  }
  pending: discountRegistryPage(
    options: {take: 0, status: "pending", search: $search, filter: $filter, counterpartyId: $counterpartyId}
  ) {
    totalItems
  }
  rejected: discountRegistryPage(
    options: {take: 0, status: "rejected", search: $search, filter: $filter, counterpartyId: $counterpartyId}
  ) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<DiscountViewCountsQuery, DiscountViewCountsQueryVariables>;
export const PriceTypeCodesDocument = new TypedDocumentString(`
    query PriceTypeCodes {
  priceTypeCodes
}
    `) as unknown as TypedDocumentString<PriceTypeCodesQuery, PriceTypeCodesQueryVariables>;
export const DiscountFacetsDocument = new TypedDocumentString(`
    query DiscountFacets {
  discountFacetOptions {
    code
    name
    values {
      code
      name
    }
  }
}
    `) as unknown as TypedDocumentString<DiscountFacetsQuery, DiscountFacetsQueryVariables>;
export const RequestDiscountGrantDocument = new TypedDocumentString(`
    mutation RequestDiscountGrant($input: DiscountGrantInput!) {
  requestDiscountGrant(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    RequestDiscountGrantMutation,
    RequestDiscountGrantMutationVariables
>;
export const ExpiringDiscountGrantsDocument = new TypedDocumentString(`
    query ExpiringDiscountGrants($withinDays: Int!) {
  expiringDiscountGrants(withinDays: $withinDays) {
    totalItems
    items {
      id
      validTo
      counterparties {
        id
        legalName
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    ExpiringDiscountGrantsQuery,
    ExpiringDiscountGrantsQueryVariables
>;
export const DiscountCounterpartySearchDocument = new TypedDocumentString(`
    query DiscountCounterpartySearch($search: String!) {
  counterparties(options: {search: $search, take: 20}) {
    items {
      id
      legalName
    }
  }
}
    `) as unknown as TypedDocumentString<
    DiscountCounterpartySearchQuery,
    DiscountCounterpartySearchQueryVariables
>;
export const CustomerClaimsPageDocument = new TypedDocumentString(`
    query CustomerClaimsPage($list: ErpDocumentListInput) {
  page: visibleCustomerClaims(list: $list) {
    totalItems
    items {
      ...ErpDocumentRowFields
    }
  }
}
    fragment ErpDocumentRowFields on ErpDocumentListItem {
  id
  number
  date
  counterpartyId
  counterpartyName
  orderId
  orderCode
  organizationName
  contractName
  currency
  amount
  comment
  lineCount
  productNames
}`) as unknown as TypedDocumentString<CustomerClaimsPageQuery, CustomerClaimsPageQueryVariables>;
export const SalesCorrectionsPageDocument = new TypedDocumentString(`
    query SalesCorrectionsPage($list: ErpDocumentListInput) {
  page: visibleSalesCorrections(list: $list) {
    totalItems
    items {
      ...ErpDocumentRowFields
    }
  }
}
    fragment ErpDocumentRowFields on ErpDocumentListItem {
  id
  number
  date
  counterpartyId
  counterpartyName
  orderId
  orderCode
  organizationName
  contractName
  currency
  amount
  comment
  lineCount
  productNames
}`) as unknown as TypedDocumentString<
    SalesCorrectionsPageQuery,
    SalesCorrectionsPageQueryVariables
>;
export const OrderCorrectionsPageDocument = new TypedDocumentString(`
    query OrderCorrectionsPage($list: ErpDocumentListInput) {
  page: visibleOrderCorrections(list: $list) {
    totalItems
    items {
      ...ErpDocumentRowFields
    }
  }
}
    fragment ErpDocumentRowFields on ErpDocumentListItem {
  id
  number
  date
  counterpartyId
  counterpartyName
  orderId
  orderCode
  organizationName
  contractName
  currency
  amount
  comment
  lineCount
  productNames
}`) as unknown as TypedDocumentString<
    OrderCorrectionsPageQuery,
    OrderCorrectionsPageQueryVariables
>;
export const RelatedErpDocumentCountsDocument = new TypedDocumentString(`
    query RelatedErpDocumentCounts($orderId: ID, $counterpartyId: ID) {
  counts: relatedErpDocumentCounts(
    orderId: $orderId
    counterpartyId: $counterpartyId
  ) {
    customerClaims
    salesCorrections
    orderCorrections
    powersOfAttorney
  }
}
    `) as unknown as TypedDocumentString<
    RelatedErpDocumentCountsQuery,
    RelatedErpDocumentCountsQueryVariables
>;
export const ErpDocumentFilterSuggestionsDocument = new TypedDocumentString(`
    query ErpDocumentFilterSuggestions($field: String!, $prefix: String!) {
  erpDocumentFilterSuggestions(field: $field, prefix: $prefix, limit: 10)
}
    `) as unknown as TypedDocumentString<
    ErpDocumentFilterSuggestionsQuery,
    ErpDocumentFilterSuggestionsQueryVariables
>;
export const ExchangeConsistencyReportsDocument = new TypedDocumentString(`
    query ExchangeConsistencyReports($options: ConsistencyReportListOptions) {
  consistencyReports(options: $options) {
    items {
      id
      number
      source
      type
      severity
      entityType
      entityId
      expected
      actual
      details
      occurrences
      lastDetectedAt
      resolvedAt
      status
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeConsistencyReportsQuery,
    ExchangeConsistencyReportsQueryVariables
>;
export const ExchangeConsistencySourcesDocument = new TypedDocumentString(`
    query ExchangeConsistencySources {
  consistencySources {
    source
    health
    healthDetail
    summary
    lastFinishedAt
    lastSuccessAt
    localOpenByType
    localOpenBySeverity
    ignoredEntityTypes {
      entityType
      reason
    }
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeConsistencySourcesQuery,
    ExchangeConsistencySourcesQueryVariables
>;
export const ExchangeReconciliationIssuesDocument = new TypedDocumentString(`
    query ExchangeReconciliationIssues($options: OpenErpReconciliationIssueListOptions) {
  openErpReconciliationIssues(options: $options) {
    items {
      id
      issueType
      aggregateType
      ourCount
      theirActiveCount
      detectedAt
      status
      triggeredBy
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeReconciliationIssuesQuery,
    ExchangeReconciliationIssuesQueryVariables
>;
export const ExchangeReconciliationStatesDocument = new TypedDocumentString(`
    query ExchangeReconciliationStates {
  erpReconciliationStates {
    aggregateType
    state
    reason
    filter
    ourCount
    theirCount
    gap
    explainedGap
    seedingSince
    seedingAlarm
    lastRunAt
    healAttempts
    healOutcome
    healDetail
    healRealRun
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeReconciliationStatesQuery,
    ExchangeReconciliationStatesQueryVariables
>;
export const ExchangeInboxIssuesDocument = new TypedDocumentString(`
    query ExchangeInboxIssues($options: IntegrationInboxIssueListOptions) {
  integrationInboxIssues(options: $options) {
    items {
      id
      source
      stream
      entityId
      status
      attempts
      firstFailedAt
      lastError
      updatedAt
      outcome
      outcomeReason
    }
    totalItems
    totalItemsCapped
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeInboxIssuesQuery,
    ExchangeInboxIssuesQueryVariables
>;
export const ExchangeOutboxProblemsDocument = new TypedDocumentString(`
    query ExchangeOutboxProblems($options: IntegrationOutboxProblemListOptions) {
  integrationOutboxProblems(options: $options) {
    items {
      id
      eventId
      eventType
      status
      retryCount
      lastError
      lastErrorAt
      createdAt
      subjectId
    }
    totalItems
    totalItemsCapped
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeOutboxProblemsQuery,
    ExchangeOutboxProblemsQueryVariables
>;
export const ExchangeStreamHealthDocument = new TypedDocumentString(`
    query ExchangeStreamHealth {
  integrationStreamHealth {
    contractVersion
    versionDrift {
      installed
      latest
      status
    }
    streams {
      stream
      topic
      inContract
      consumed
      ignoredReason
      drift
      pending
      processing
      failed
      dependencyMissing
      replayPending
      oldestPendingAt
      noop24h
      lag {
        totalLag
        polledAt
      }
    }
  }
  variantUnitHealth {
    total
    unitMissing
  }
  variantOrganizationHealth {
    total
    withoutOrganization
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeStreamHealthQuery,
    ExchangeStreamHealthQueryVariables
>;
export const ExchangeOutboxHealthDocument = new TypedDocumentString(`
    query ExchangeOutboxHealth {
  integrationOutboxHealth {
    eventType
    pending
    failed
    skipped
    held
    oldestPendingAt
    lastPublishedAt
    lastError
    lastSkipReason
    schemaSource
  }
  rejectedOrderCount
}
    `) as unknown as TypedDocumentString<
    ExchangeOutboxHealthQuery,
    ExchangeOutboxHealthQueryVariables
>;
export const ExchangeHealthSnapshotDocument = new TypedDocumentString(`
    query ExchangeHealthSnapshot {
  exchangeHealth {
    state
    reason
    polledAt
    health {
      scopes {
        scope
        status
        summary
      }
      degradedBy {
        scope
        entity
        status
        reasonCode
      }
      channels {
        channel
        status
        lastActivityAt
        streams {
          stream
          status
          lastActivityAt
          pending
          oldestAgeSeconds
          failedLast24h
        }
      }
      publish {
        status
        aggregates {
          aggregateType
          status
          mappingErrorsLast24h
          mappingErrorCodes
          deadLetteredLast24h
          pending
          oldestPendingAgeSeconds
          lastPublishedAt
        }
      }
      mappingErrors {
        kind
        code
        message
        occurrences
      }
      failures {
        inboxFailedLast24h
        outboxFailedLast24h
        outboundRejectedLast24h
      }
      resync {
        pending
        delivered
        acknowledgedLast24h
        rejectedLast24h
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeHealthSnapshotQuery,
    ExchangeHealthSnapshotQueryVariables
>;
export const IntegrationEventFilterSuggestionsDocument = new TypedDocumentString(`
    query IntegrationEventFilterSuggestions($list: String!, $prefix: String!) {
  integrationEventFilterSuggestions(list: $list, prefix: $prefix, limit: 10)
}
    `) as unknown as TypedDocumentString<
    IntegrationEventFilterSuggestionsQuery,
    IntegrationEventFilterSuggestionsQueryVariables
>;
export const ExchangeConsistencyReportSuggestionsDocument = new TypedDocumentString(`
    query ExchangeConsistencyReportSuggestions($field: String!, $prefix: String!) {
  consistencyReportFilterSuggestions(field: $field, prefix: $prefix, limit: 10)
}
    `) as unknown as TypedDocumentString<
    ExchangeConsistencyReportSuggestionsQuery,
    ExchangeConsistencyReportSuggestionsQueryVariables
>;
export const ExternalApprovalHealthDocument = new TypedDocumentString(`
    query ExternalApprovalHealth {
  externalApprovalHealth {
    requests {
      queued
      sent
      accepted
      notRequired
      waiting
      approved
      rejected
      returned
      cancelled
      failed
    }
    results {
      applied
      stale
      rejected
      foreign
      errors
    }
    oldestWaitingSeconds
    problems {
      kind
      orderId
      orderCode
      requestNumber
      httpStatus
      reasonCode
      detail
      since
    }
    problemsTruncated
  }
}
    `) as unknown as TypedDocumentString<
    ExternalApprovalHealthQuery,
    ExternalApprovalHealthQueryVariables
>;
export const ExternalApprovalsDocument = new TypedDocumentString(`
    query ExternalApprovals($options: ExternalApprovalListOptions) {
  externalApprovals(options: $options) {
    totalItems
    items {
      id
      type
      documentId
      documentNumber
      subject
      requestNumber
      createdAt
      state
      httpStatus
      approvalUrl
      failureKind
      creditTriggers
    }
  }
}
    `) as unknown as TypedDocumentString<ExternalApprovalsQuery, ExternalApprovalsQueryVariables>;
export const WaitingApprovalsCountDocument = new TypedDocumentString(`
    query WaitingApprovalsCount {
  externalApprovals(options: {take: 0, filter: {state: {eq: "waiting"}}}) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    WaitingApprovalsCountQuery,
    WaitingApprovalsCountQueryVariables
>;
export const FadingCustomersDocument = new TypedDocumentString(`
    query FadingCustomers($options: FadingCustomerListOptions) {
  fadingCustomers(options: $options) {
    outcome
    totalItems
    scopeCustomers
    stateCounts {
      state
      customers
    }
    items {
      counterpartyId
      counterpartyName
      territoryNames
      responsibleNames
      lastShipmentDate
      daysSinceLast
      medianGapDays
      cycleDays
      cycleBasis
      shipmentDays
      amount
      state
    }
  }
}
    `) as unknown as TypedDocumentString<FadingCustomersQuery, FadingCustomersQueryVariables>;
export const GeoConfigDocument = new TypedDocumentString(`
    query GeoConfig {
  geoConfig {
    providers {
      key
      publicKey
      params
    }
    defaultProvider
    defaultLatitude
    defaultLongitude
    defaultZoom
  }
}
    `) as unknown as TypedDocumentString<GeoConfigQuery, GeoConfigQueryVariables>;
export const SearchAddressDocument = new TypedDocumentString(`
    query SearchAddress($query: String!, $biasLatitude: Float, $biasLongitude: Float, $provider: String) {
  searchAddress(
    query: $query
    biasLatitude: $biasLatitude
    biasLongitude: $biasLongitude
    provider: $provider
  ) {
    address
    latitude
    longitude
  }
}
    `) as unknown as TypedDocumentString<SearchAddressQuery, SearchAddressQueryVariables>;
export const ReverseGeocodeDocument = new TypedDocumentString(`
    query ReverseGeocode($latitude: Float!, $longitude: Float!, $provider: String) {
  reverseGeocode(latitude: $latitude, longitude: $longitude, provider: $provider)
}
    `) as unknown as TypedDocumentString<ReverseGeocodeQuery, ReverseGeocodeQueryVariables>;
export const SuggestAddressDocument = new TypedDocumentString(`
    query SuggestAddress($query: String!) {
  suggestAddress(query: $query)
}
    `) as unknown as TypedDocumentString<SuggestAddressQuery, SuggestAddressQueryVariables>;
export const GlobalSearchDocument = new TypedDocumentString(`
    query GlobalSearch($term: String!, $limitPerKind: Int) {
  globalSearch(term: $term, limitPerKind: $limitPerKind) {
    kind
    items {
      id
      number
      title
      subtitle
      status
      counterpartyId
    }
  }
}
    `) as unknown as TypedDocumentString<GlobalSearchQuery, GlobalSearchQueryVariables>;
export const EntityVersionsDocument = new TypedDocumentString(`
    query EntityVersions($entityName: String!, $entityId: ID!) {
  entityVersions(entityName: $entityName, entityId: $entityId) {
    ...EntityVersionRowFields
  }
}
    fragment EntityVersionRowFields on EntityVersion {
  id
  entityName
  entityId
  action
  changedFields
  administratorId
  comment
  createdAt
}`) as unknown as TypedDocumentString<EntityVersionsQuery, EntityVersionsQueryVariables>;
export const EntityVersionsForEntitiesDocument = new TypedDocumentString(`
    query EntityVersionsForEntities($refs: [EntityRefInput!]!, $options: EntityVersionListOptions) {
  entityVersionsForEntities(refs: $refs, options: $options) {
    items {
      ...EntityVersionRowFields
    }
    totalItems
  }
}
    fragment EntityVersionRowFields on EntityVersion {
  id
  entityName
  entityId
  action
  changedFields
  administratorId
  comment
  createdAt
}`) as unknown as TypedDocumentString<
    EntityVersionsForEntitiesQuery,
    EntityVersionsForEntitiesQueryVariables
>;
export const FailedIntegrationInboxEventsDocument = new TypedDocumentString(`
    query FailedIntegrationInboxEvents($options: FailedIntegrationInboxEventListOptions) {
  failedIntegrationInboxEvents(options: $options) {
    items {
      id
      stream
      entityId
      lastError
      attempts
      updatedAt
    }
  }
}
    `) as unknown as TypedDocumentString<
    FailedIntegrationInboxEventsQuery,
    FailedIntegrationInboxEventsQueryVariables
>;
export const RunErpReconciliationDocument = new TypedDocumentString(`
    mutation RunErpReconciliation {
  runErpReconciliation {
    checked
    issuesFound
    skipped
  }
}
    `) as unknown as TypedDocumentString<
    RunErpReconciliationMutation,
    RunErpReconciliationMutationVariables
>;
export const OrderCheckHealthDocument = new TypedDocumentString(`
    query OrderCheckHealth {
  orderCheckHealth {
    checkCode
    reason
    orderCount
    staleOrderCount
  }
}
    `) as unknown as TypedDocumentString<OrderCheckHealthQuery, OrderCheckHealthQueryVariables>;
export const ManagerCardDocument = new TypedDocumentString(`
    query ManagerCard($administratorId: ID!, $lostAfterDays: Int) {
  managerCard(administratorId: $administratorId, lostAfterDays: $lostAfterDays) {
    administratorId
    administratorName
    currency
    customersTotal
    customersVisible
    openOrders
    sales {
      last30 {
        currentMinor
        previousMinor
      }
      monthToDayVsPrevMonth {
        currentMinor
        previousMinor
      }
      monthToDayVsPrevYear {
        currentMinor
        previousMinor
      }
      yearToDay {
        currentMinor
        previousMinor
      }
      averageCheckMinor
      saleDocuments12m
    }
    receivables {
      debtMinor
      overdueMinor
      aging {
        notDueMinor
        overdue1to30Minor
        overdue31to60Minor
        overdueOver60Minor
      }
      topDebtors {
        counterpartyId
        name
        debtMinor
        overdueMinor
      }
    }
    lost {
      thresholdDays
      count60
      count90
      count180
      rows {
        counterpartyId
        name
        lastSaleDay
        idleDays
        turnover12mMinor
      }
    }
    dynamics {
      current {
        active
        newCustomers
        returned
        lost
      }
      previous {
        active
        newCustomers
        returned
        lost
      }
      previousYear {
        active
        newCustomers
        returned
        lost
      }
      historyStartsAt
    }
    computedAt
  }
}
    `) as unknown as TypedDocumentString<ManagerCardQuery, ManagerCardQueryVariables>;
export const NotificationTypeSettingsDocument = new TypedDocumentString(`
    query NotificationTypeSettings {
  notificationTypeSettings {
    ...NotificationTypeSettingFields
  }
}
    fragment NotificationTypeSettingFields on NotificationTypeSetting {
  id
  code
  enabledFrom
}`) as unknown as TypedDocumentString<
    NotificationTypeSettingsQuery,
    NotificationTypeSettingsQueryVariables
>;
export const SetNotificationTypeEnabledFromDocument = new TypedDocumentString(`
    mutation SetNotificationTypeEnabledFrom($code: String!, $enabledFrom: String) {
  setNotificationTypeEnabledFrom(code: $code, enabledFrom: $enabledFrom) {
    ...NotificationTypeSettingFields
  }
}
    fragment NotificationTypeSettingFields on NotificationTypeSetting {
  id
  code
  enabledFrom
}`) as unknown as TypedDocumentString<
    SetNotificationTypeEnabledFromMutation,
    SetNotificationTypeEnabledFromMutationVariables
>;
export const NotificationsDocument = new TypedDocumentString(`
    query Notifications($options: NotificationListOptions) {
  notifications(options: $options) {
    items {
      ...NotificationFields
    }
    totalItems
  }
}
    fragment NotificationFields on Notification {
  id
  kind
  sourceType
  sourceId
  title
  message
  status
  readAt
  resolvedAt
  resolution
  createdAt
}`) as unknown as TypedDocumentString<NotificationsQuery, NotificationsQueryVariables>;
export const NotificationReceivedDocument = new TypedDocumentString(`
    subscription NotificationReceived {
  notificationReceived {
    ...NotificationFields
  }
}
    fragment NotificationFields on Notification {
  id
  kind
  sourceType
  sourceId
  title
  message
  status
  readAt
  resolvedAt
  resolution
  createdAt
}`) as unknown as TypedDocumentString<
    NotificationReceivedSubscription,
    NotificationReceivedSubscriptionVariables
>;
export const MarkNotificationReadDocument = new TypedDocumentString(`
    mutation MarkNotificationRead($id: ID!) {
  markNotificationRead(id: $id) {
    ...NotificationFields
  }
}
    fragment NotificationFields on Notification {
  id
  kind
  sourceType
  sourceId
  title
  message
  status
  readAt
  resolvedAt
  resolution
  createdAt
}`) as unknown as TypedDocumentString<
    MarkNotificationReadMutation,
    MarkNotificationReadMutationVariables
>;
export const ResolveNotificationDocument = new TypedDocumentString(`
    mutation ResolveNotification($id: ID!, $resolution: String!) {
  resolveNotification(id: $id, resolution: $resolution) {
    ...NotificationFields
  }
}
    fragment NotificationFields on Notification {
  id
  kind
  sourceType
  sourceId
  title
  message
  status
  readAt
  resolvedAt
  resolution
  createdAt
}`) as unknown as TypedDocumentString<
    ResolveNotificationMutation,
    ResolveNotificationMutationVariables
>;
export const CreateClientNotificationDocument = new TypedDocumentString(`
    mutation CreateClientNotification($input: ClientNotificationInput!) {
  createClientNotification(input: $input) {
    ...NotificationFields
  }
}
    fragment NotificationFields on Notification {
  id
  kind
  sourceType
  sourceId
  title
  message
  status
  readAt
  resolvedAt
  resolution
  createdAt
}`) as unknown as TypedDocumentString<
    CreateClientNotificationMutation,
    CreateClientNotificationMutationVariables
>;
export const OidcSignInDocument = new TypedDocumentString(`
    query OidcSignIn {
  oidcSignIn {
    host
    iconUrl
  }
}
    `) as unknown as TypedDocumentString<OidcSignInQuery, OidcSignInQueryVariables>;
export const StartOidcSignInDocument = new TypedDocumentString(`
    mutation StartOidcSignIn {
  startOidcSignIn {
    authorizationUrl
  }
}
    `) as unknown as TypedDocumentString<StartOidcSignInMutation, StartOidcSignInMutationVariables>;
export const CompleteOidcSignInDocument = new TypedDocumentString(`
    mutation CompleteOidcSignIn($code: String!, $state: String!) {
  completeOidcSignIn(code: $code, state: $state)
}
    `) as unknown as TypedDocumentString<
    CompleteOidcSignInMutation,
    CompleteOidcSignInMutationVariables
>;
export const AuthenticateOidcDocument = new TypedDocumentString(`
    mutation AuthenticateOidc($state: String!) {
  authenticate(input: {oidc: {state: $state}}) {
    __typename
    ... on InvalidCredentialsError {
      authenticationError
    }
  }
}
    `) as unknown as TypedDocumentString<
    AuthenticateOidcMutation,
    AuthenticateOidcMutationVariables
>;
export const PrepareOidcSignOutDocument = new TypedDocumentString(`
    mutation PrepareOidcSignOut {
  prepareOidcSignOut
}
    `) as unknown as TypedDocumentString<
    PrepareOidcSignOutMutation,
    PrepareOidcSignOutMutationVariables
>;
export const OrderAnalyticsDocument = new TypedDocumentString(`
    query OrderAnalytics($input: OrderAnalyticsInput!) {
  orderAnalytics(input: $input) {
    state
    limitedToVisibleCustomers
    rows {
      periodStart
      dimensionId
      label
      currency
      turnover
      turnoverExcludingVat
      vatTotal
      orderCount
      ordersWithoutAmount
      productQuantity
      productAmount
      productLinesWithoutAmount
    }
  }
}
    `) as unknown as TypedDocumentString<OrderAnalyticsQuery, OrderAnalyticsQueryVariables>;
export const OrderAnalyticsSuggestDocument = new TypedDocumentString(`
    query OrderAnalyticsSuggest($kind: OrderAnalyticsFilterKind!, $prefix: String!) {
  orderAnalyticsSuggest(kind: $kind, prefix: $prefix)
}
    `) as unknown as TypedDocumentString<
    OrderAnalyticsSuggestQuery,
    OrderAnalyticsSuggestQueryVariables
>;
export const OrderAnalyticsGroupSuggestDocument = new TypedDocumentString(`
    query OrderAnalyticsGroupSuggest($kind: OrderAnalyticsGroupKind!, $prefix: String!) {
  orderAnalyticsGroupSuggest(kind: $kind, prefix: $prefix) {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<
    OrderAnalyticsGroupSuggestQuery,
    OrderAnalyticsGroupSuggestQueryVariables
>;
export const AnalyticsFilterCapabilitiesDocument = new TypedDocumentString(`
    query AnalyticsFilterCapabilities {
  analyticsFilterCapabilities {
    groupKinds
  }
}
    `) as unknown as TypedDocumentString<
    AnalyticsFilterCapabilitiesQuery,
    AnalyticsFilterCapabilitiesQueryVariables
>;
export const OrderAnalyticsFilterValuesDocument = new TypedDocumentString(`
    query OrderAnalyticsFilterValues($kind: OrderAnalyticsValueKind!) {
  orderAnalyticsFilterValues(kind: $kind) {
    state
    values {
      value
      orderCount
    }
  }
}
    `) as unknown as TypedDocumentString<
    OrderAnalyticsFilterValuesQuery,
    OrderAnalyticsFilterValuesQueryVariables
>;
export const ResendOrderApprovalRequestDocument = new TypedDocumentString(`
    mutation ResendOrderApprovalRequest($orderId: ID!) {
  resendOrderApprovalRequest(orderId: $orderId)
}
    `) as unknown as TypedDocumentString<
    ResendOrderApprovalRequestMutation,
    ResendOrderApprovalRequestMutationVariables
>;
export const CancelOrderAsStaffDocument = new TypedDocumentString(`
    mutation CancelOrderAsStaff($orderId: ID!) {
  cancelOrderAsStaff(orderId: $orderId) {
    ... on OrderCancelSuccess {
      outcome
    }
    ... on OrderCancelRefused {
      reason
      message
    }
  }
}
    `) as unknown as TypedDocumentString<
    CancelOrderAsStaffMutation,
    CancelOrderAsStaffMutationVariables
>;
export const OrderCheckDefinitionsDocument = new TypedDocumentString(`
    query OrderCheckDefinitions {
  checkDefinitions(subjectType: "order") {
    code
    subjectType
    stages
    description
    defaultConsequence
    allowedConsequences
    stageConsequences
    stageDefaults
    defaultEnabled
  }
}
    `) as unknown as TypedDocumentString<
    OrderCheckDefinitionsQuery,
    OrderCheckDefinitionsQueryVariables
>;
export const OrderCheckPoliciesDocument = new TypedDocumentString(`
    query OrderCheckPolicies {
  checkPolicies(subjectType: "order") {
    id
    checkCode
    stage
    branchId
    consequence
    recipient
    enabled
  }
}
    `) as unknown as TypedDocumentString<OrderCheckPoliciesQuery, OrderCheckPoliciesQueryVariables>;
export const OrderCheckResultsDocument = new TypedDocumentString(`
    query OrderCheckResults($orderId: String!) {
  checkResults(subjectType: "order", subjectId: $orderId) {
    ...OrderCheckResultFields
  }
}
    fragment OrderCheckResultFields on CheckResult {
  id
  checkCode
  stage
  lineRef
  severity
  messageKey
  facts
  computedAt
  stale
}`) as unknown as TypedDocumentString<OrderCheckResultsQuery, OrderCheckResultsQueryVariables>;
export const RecomputeOrderChecksDocument = new TypedDocumentString(`
    mutation RecomputeOrderChecks($orderId: ID!) {
  recomputeOrderChecks(orderId: $orderId) {
    ...OrderCheckResultFields
  }
}
    fragment OrderCheckResultFields on CheckResult {
  id
  checkCode
  stage
  lineRef
  severity
  messageKey
  facts
  computedAt
  stale
}`) as unknown as TypedDocumentString<
    RecomputeOrderChecksMutation,
    RecomputeOrderChecksMutationVariables
>;
export const SetOrderDeliveryDocument = new TypedDocumentString(`
    mutation SetOrderDelivery($orderId: ID!, $method: OrderDeliveryMethod!, $tradingPointId: ID) {
  setOrderDelivery(
    orderId: $orderId
    method: $method
    tradingPointId: $tradingPointId
  )
}
    `) as unknown as TypedDocumentString<
    SetOrderDeliveryMutation,
    SetOrderDeliveryMutationVariables
>;
export const OrderDetailDocument = new TypedDocumentString(`
    query OrderDetail($code: String!) {
  visibleOrders(options: {take: 1, filter: {code: {eq: $code}}}) {
    items {
      id
      code
      state
      cancellable
      orderPlacedAt
      createdAt
      creditLimitExceeded
      creditOverdue
      shippableAmount
      payments {
        id
        method
        state
        metadata
      }
      currencyCode
      packagesOnlySales
      subTotalWithTax
      shippingWithTax
      totalWithTax
      customFields {
        reservationState
        branchId
        isExternal
        reservationFailureReason
        reservationFailureDetail
        reservationFailedAt
        approvalState
        approvalReason
        approvalDetail
        erpStatus
        erpOrderId
        erpPaidAmount
        erpRegistrationStatus
        erpRegistrationDocumentNumber
        erpRejectionReasonCode
        erpRejectionReasonText
        tradingPointId
        deliveryAddress
      }
      shippingLines {
        shippingMethod {
          code
        }
      }
      soldTotalWithTax
      lineChanges {
        orderLineId
        ordered
        actual
        events {
          kind
          titleKey
          subtitleKey
          quantity
          remainder
          documentNumber
        }
      }
      statusHistory {
        uuid
        status
        occurredAt
        reference {
          name
          description
        }
      }
      lines {
        id
        quantity
        featuredAsset {
          preview
        }
        unitPriceWithTax
        discountedUnitPriceWithTax
        discountedLinePriceWithTax
        productVariant {
          id
          name
          sku
          customFields {
            unitName
            unitRatioToBase
            unitWeightKg
            unitVolumeM3
          }
        }
        customFields {
          manualUnitPrice
          manualPriceReason
        }
      }
      customer {
        firstName
        lastName
      }
      counterparty {
        id
        shortName
        inn
        assignedManagerId
        priceType
        tradingPoints {
          id
          name
          address
          isActive
          customerStatus
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<OrderDetailQuery, OrderDetailQueryVariables>;
export const RelatedDocumentsDocument = new TypedDocumentString(`
    query RelatedDocuments($orderId: ID!) {
  documents(options: {take: 100}, orderId: $orderId) {
    items {
      id
      type
      number
      status
      issueDate
      orderId
    }
  }
}
    `) as unknown as TypedDocumentString<RelatedDocumentsQuery, RelatedDocumentsQueryVariables>;
export const OrderLineDiscountsDocument = new TypedDocumentString(`
    query OrderLineDiscounts($orderId: ID!) {
  orderLineDiscounts(orderId: $orderId) {
    orderLineId
    discountPercent
  }
}
    `) as unknown as TypedDocumentString<OrderLineDiscountsQuery, OrderLineDiscountsQueryVariables>;
export const OrderLineAvailabilityDocument = new TypedDocumentString(`
    query OrderLineAvailability($orderId: ID!) {
  orderLineAvailability(orderId: $orderId) {
    ...OrderLineAvailabilityFields
  }
}
    fragment OrderLineAvailabilityFields on OrderLineAvailability {
  orderLineId
  needed
  available
  fitting
  limitedBy
  warehouseShort
  step
  warehouses {
    warehouseErpId
    name
    free
  }
  organizations {
    id
    name
    stock
    hasContract
    selling
  }
}`) as unknown as TypedDocumentString<
    OrderLineAvailabilityQuery,
    OrderLineAvailabilityQueryVariables
>;
export const ChangeOrderLineQuantityDocument = new TypedDocumentString(`
    mutation ChangeOrderLineQuantity($orderId: ID!, $orderLineId: ID!, $quantity: Int!) {
  changeOrderLineQuantity(
    orderId: $orderId
    orderLineId: $orderLineId
    quantity: $quantity
  )
}
    `) as unknown as TypedDocumentString<
    ChangeOrderLineQuantityMutation,
    ChangeOrderLineQuantityMutationVariables
>;
export const RemoveOrderLineDocument = new TypedDocumentString(`
    mutation RemoveOrderLine($orderId: ID!, $orderLineId: ID!) {
  removeOrderLine(orderId: $orderId, orderLineId: $orderLineId)
}
    `) as unknown as TypedDocumentString<RemoveOrderLineMutation, RemoveOrderLineMutationVariables>;
export const AddOrderLineBySkuDocument = new TypedDocumentString(`
    mutation AddOrderLineBySku($orderId: ID!, $sku: String!, $quantity: Int!) {
  addOrderLineBySku(orderId: $orderId, sku: $sku, quantity: $quantity)
}
    `) as unknown as TypedDocumentString<
    AddOrderLineBySkuMutation,
    AddOrderLineBySkuMutationVariables
>;
export const ProductVariantsBySkuDocument = new TypedDocumentString(`
    query ProductVariantsBySku($term: String!) {
  productVariants(
    options: {take: 8, filter: {_or: [{sku: {contains: $term}}, {name: {contains: $term}}]}}
  ) {
    items {
      id
      sku
      name
    }
  }
}
    `) as unknown as TypedDocumentString<
    ProductVariantsBySkuQuery,
    ProductVariantsBySkuQueryVariables
>;
export const OrderLineIdsBySkuDocument = new TypedDocumentString(`
    query OrderLineIdsBySku($orderId: String!) {
  visibleOrders(options: {take: 1, filter: {id: {eq: $orderId}}}) {
    items {
      lines {
        id
        unitPriceWithTax
        discountedUnitPriceWithTax
        productVariant {
          sku
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<OrderLineIdsBySkuQuery, OrderLineIdsBySkuQueryVariables>;
export const SplitOrderLinesByStockDocument = new TypedDocumentString(`
    mutation SplitOrderLinesByStock($orderId: ID!) {
  splitOrderLinesByStock(orderId: $orderId) {
    orderLineId
    requested
    kept
    shortfall
  }
}
    `) as unknown as TypedDocumentString<
    SplitOrderLinesByStockMutation,
    SplitOrderLinesByStockMutationVariables
>;
export const OrderLineShortfallsDocument = new TypedDocumentString(`
    query OrderLineShortfalls($orderId: ID!) {
  orderLineShortfalls(orderId: $orderId) {
    id
    orderLineId
    sku
    name
    requestedQuantity
    keptQuantity
    shortfallQuantity
    limitedBy
    createdAt
  }
}
    `) as unknown as TypedDocumentString<
    OrderLineShortfallsQuery,
    OrderLineShortfallsQueryVariables
>;
export const OrderLineQuoteDocument = new TypedDocumentString(`
    query OrderLineQuote($orderId: ID!, $sku: String!, $quantity: Int) {
  orderLineQuote(orderId: $orderId, sku: $sku, quantity: $quantity) {
    variantId
    sku
    name
    customerPrice
    referencePrice
    unitName
    multiple
    available
  }
}
    `) as unknown as TypedDocumentString<OrderLineQuoteQuery, OrderLineQuoteQueryVariables>;
export const OrderPrepaymentApprovalDocument = new TypedDocumentString(`
    query OrderPrepaymentApproval($orderId: ID!) {
  orderPrepaymentApproval(orderId: $orderId) {
    canRequest
    state
  }
}
    `) as unknown as TypedDocumentString<
    OrderPrepaymentApprovalQuery,
    OrderPrepaymentApprovalQueryVariables
>;
export const RequestOrderPrepaymentApprovalDocument = new TypedDocumentString(`
    mutation RequestOrderPrepaymentApproval($orderId: ID!) {
  requestOrderPrepaymentApproval(orderId: $orderId) {
    canRequest
    state
  }
}
    `) as unknown as TypedDocumentString<
    RequestOrderPrepaymentApprovalMutation,
    RequestOrderPrepaymentApprovalMutationVariables
>;
export const OrderProformaInvoicesDocument = new TypedDocumentString(`
    query OrderProformaInvoices($orderId: ID!) {
  proformaInvoicesForOrder(orderId: $orderId) {
    id
    number
    version
    displayStatus
    issuedAt
    dueDate
    kind
    salesInvoiceNumber
    amount
    currencyCode
    organizationId
    orderChangedDifference
    seller {
      legalName
    }
    supersedes {
      id
      number
      version
    }
    supersededBy {
      id
      number
      version
    }
    document {
      status
      pdfUrl
    }
  }
}
    `) as unknown as TypedDocumentString<
    OrderProformaInvoicesQuery,
    OrderProformaInvoicesQueryVariables
>;
export const RequestProformaInvoicesForOrderDocument = new TypedDocumentString(`
    mutation RequestProformaInvoicesForOrder($orderId: ID!) {
  requestProformaInvoicesForOrder(orderId: $orderId) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    RequestProformaInvoicesForOrderMutation,
    RequestProformaInvoicesForOrderMutationVariables
>;
export const WithdrawProformaInvoiceDocument = new TypedDocumentString(`
    mutation WithdrawProformaInvoice($id: ID!) {
  withdrawProformaInvoice(id: $id) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    WithdrawProformaInvoiceMutation,
    WithdrawProformaInvoiceMutationVariables
>;
export const OrderRetroBonusDocument = new TypedDocumentString(`
    query OrderRetroBonus($orderId: ID!) {
  orderRetroBonus(orderId: $orderId) {
    hasRules
    lines {
      orderLineId
      percent
      amount
    }
  }
}
    `) as unknown as TypedDocumentString<OrderRetroBonusQuery, OrderRetroBonusQueryVariables>;
export const OrderStatusesDocument = new TypedDocumentString(`
    query OrderStatuses {
  orderStatuses {
    code
    name
    rank
    customerGroup
    terminal
    warehouseStarted
    shipped
    delivered
    cancelled
    rejected
  }
}
    `) as unknown as TypedDocumentString<OrderStatusesQuery, OrderStatusesQueryVariables>;
export const OrdersPageDocument = new TypedDocumentString(`
    query OrdersPage($list: OrderListInput, $managerId: ID, $customerId: ID, $search: String) {
  visibleOrders(
    list: $list
    managerId: $managerId
    customerId: $customerId
    search: $search
  ) {
    totalItems
    items {
      ...OrderListItemFields
    }
  }
}
    fragment OrderListItemFields on Order {
  id
  code
  state
  totalWithTax
  currencyCode
  orderPlacedAt
  createdAt
  creditLimitExceeded
  creditOverdue
  customFields {
    reservationState
    reservationFailureReason
    erpStatus
    hasCheckFindings
    placedByAdministratorId
  }
  customer {
    firstName
    lastName
  }
  counterparty {
    shortName
    inn
    priceType
    assignedManagerId
    branchId
  }
}`) as unknown as TypedDocumentString<OrdersPageQuery, OrdersPageQueryVariables>;
export const OrdersViewCountsDocument = new TypedDocumentString(`
    query OrdersViewCounts($customerId: ID, $managerId: ID, $search: String, $all: OrderListFilter, $awaitingConfirmation: OrderListFilter, $processing: OrderListFilter, $awaitingShipment: OrderListFilter, $rejectedByErp: OrderListFilter, $reservationFailed: OrderListFilter, $erpRequirements: OrderListFilter, $overdue: OrderListFilter) {
  all: visibleOrders(
    list: {take: 0, filter: $all}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
  awaitingConfirmation: visibleOrders(
    list: {take: 0, filter: $awaitingConfirmation}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
  processing: visibleOrders(
    list: {take: 0, filter: $processing}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
  awaitingShipment: visibleOrders(
    list: {take: 0, filter: $awaitingShipment}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
  rejectedByErp: visibleOrders(
    list: {take: 0, filter: $rejectedByErp}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
  reservationFailed: visibleOrders(
    list: {take: 0, filter: $reservationFailed}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
  erpRequirements: visibleOrders(
    list: {take: 0, filter: $erpRequirements}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
  overdue: visibleOrders(
    list: {take: 0, filter: $overdue}
    customerId: $customerId
    managerId: $managerId
    search: $search
  ) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<OrdersViewCountsQuery, OrdersViewCountsQueryVariables>;
export const TeamMembersDocument = new TypedDocumentString(`
    query TeamMembers {
  teamMembers {
    id
    firstName
    lastName
    emailAddress
    roleCodes
  }
}
    `) as unknown as TypedDocumentString<TeamMembersQuery, TeamMembersQueryVariables>;
export const BranchesDocument = new TypedDocumentString(`
    query Branches {
  branches {
    id
    erpId
    name
  }
}
    `) as unknown as TypedDocumentString<BranchesQuery, BranchesQueryVariables>;
export const OrganizationsDocument = new TypedDocumentString(`
    query Organizations {
  organizationRequisites {
    ...OrganizationRequisitesFields
  }
}
    fragment OrganizationRequisitesFields on OrganizationRequisites {
  id
  erpId
  legalName
  isActive
  createdAt
  hasCompleteRequisites
}`) as unknown as TypedDocumentString<OrganizationsQuery, OrganizationsQueryVariables>;
export const PartnerStructureLogDocument = new TypedDocumentString(`
    query PartnerStructureLog($partnerId: ID!, $take: Int, $skip: Int) {
  partnerStructureLog(partnerId: $partnerId, take: $take, skip: $skip) {
    items {
      id
      uuid
      operation
      reason
      actorAdministratorId
      effectiveDate
      partnerIds
      counterpartyIds
      createdAt
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    PartnerStructureLogQuery,
    PartnerStructureLogQueryVariables
>;
export const MovePartnerCounterpartyDocument = new TypedDocumentString(`
    mutation MovePartnerCounterparty($counterpartyId: ID!, $toPartnerId: ID!, $reason: String!) {
  movePartnerCounterparty(
    counterpartyId: $counterpartyId
    toPartnerId: $toPartnerId
    reason: $reason
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    MovePartnerCounterpartyMutation,
    MovePartnerCounterpartyMutationVariables
>;
export const SplitPartnerDocument = new TypedDocumentString(`
    mutation SplitPartner($partnerId: ID!, $counterpartyIds: [ID!]!, $newName: String!, $reason: String!) {
  splitPartner(
    partnerId: $partnerId
    counterpartyIds: $counterpartyIds
    newName: $newName
    reason: $reason
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<SplitPartnerMutation, SplitPartnerMutationVariables>;
export const MergePartnersDocument = new TypedDocumentString(`
    mutation MergePartners($sourcePartnerId: ID!, $targetPartnerId: ID!, $reason: String!) {
  mergePartners(
    sourcePartnerId: $sourcePartnerId
    targetPartnerId: $targetPartnerId
    reason: $reason
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<MergePartnersMutation, MergePartnersMutationVariables>;
export const ResolvePartnerReviewDocument = new TypedDocumentString(`
    mutation ResolvePartnerReview($partnerId: ID!, $reason: String!) {
  resolvePartnerReview(partnerId: $partnerId, reason: $reason) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    ResolvePartnerReviewMutation,
    ResolvePartnerReviewMutationVariables
>;
export const PartnerLogActorsDocument = new TypedDocumentString(`
    query PartnerLogActors($ids: [String!]) {
  administrators(options: {filter: {id: {in: $ids}}, take: 50}) {
    items {
      id
      firstName
      lastName
    }
  }
}
    `) as unknown as TypedDocumentString<PartnerLogActorsQuery, PartnerLogActorsQueryVariables>;
export const PartnersPageDocument = new TypedDocumentString(`
    query PartnersPage($options: PartnerListOptions) {
  partners(options: $options) {
    items {
      ...PartnerFields
    }
    totalItems
  }
}
    fragment PartnerFields on Partner {
  id
  uuid
  number
  name
  responsibleAdministratorId
  responsibleName
  status
  reviewReason
  reviewedAt
  counterpartyCount
  createdAt
}`) as unknown as TypedDocumentString<PartnersPageQuery, PartnersPageQueryVariables>;
export const PartnerCardDocument = new TypedDocumentString(`
    query PartnerCard($id: ID!) {
  partner(id: $id) {
    ...PartnerFields
  }
}
    fragment PartnerFields on Partner {
  id
  uuid
  number
  name
  responsibleAdministratorId
  responsibleName
  status
  reviewReason
  reviewedAt
  counterpartyCount
  createdAt
}`) as unknown as TypedDocumentString<PartnerCardQuery, PartnerCardQueryVariables>;
export const PartnerCounterpartiesPageDocument = new TypedDocumentString(`
    query PartnerCounterpartiesPage($partnerId: ID!, $take: Int, $skip: Int) {
  partnerCounterparties(partnerId: $partnerId, take: $take, skip: $skip) {
    items {
      counterpartyId
      erpId
      name
      inn
      kpp
      validFrom
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    PartnerCounterpartiesPageQuery,
    PartnerCounterpartiesPageQueryVariables
>;
export const PartnerResponsibleCandidatesDocument = new TypedDocumentString(`
    query PartnerResponsibleCandidates {
  partnerResponsibleCandidates {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<
    PartnerResponsibleCandidatesQuery,
    PartnerResponsibleCandidatesQueryVariables
>;
export const CreatePartnerDocument = new TypedDocumentString(`
    mutation CreatePartner($input: PartnerCreateInput!) {
  createPartner(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreatePartnerMutation, CreatePartnerMutationVariables>;
export const UpdatePartnerDocument = new TypedDocumentString(`
    mutation UpdatePartner($id: ID!, $input: PartnerInput!) {
  updatePartner(id: $id, input: $input) {
    ...PartnerFields
  }
}
    fragment PartnerFields on Partner {
  id
  uuid
  number
  name
  responsibleAdministratorId
  responsibleName
  status
  reviewReason
  reviewedAt
  counterpartyCount
  createdAt
}`) as unknown as TypedDocumentString<UpdatePartnerMutation, UpdatePartnerMutationVariables>;
export const LinkPartnerCounterpartyDocument = new TypedDocumentString(`
    mutation LinkPartnerCounterparty($partnerId: ID!, $counterpartyId: ID!) {
  linkPartnerCounterparty(partnerId: $partnerId, counterpartyId: $counterpartyId) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    LinkPartnerCounterpartyMutation,
    LinkPartnerCounterpartyMutationVariables
>;
export const UnlinkPartnerCounterpartyDocument = new TypedDocumentString(`
    mutation UnlinkPartnerCounterparty($partnerId: ID!, $counterpartyId: ID!) {
  unlinkPartnerCounterparty(
    partnerId: $partnerId
    counterpartyId: $counterpartyId
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    UnlinkPartnerCounterpartyMutation,
    UnlinkPartnerCounterpartyMutationVariables
>;
export const PaymentCardDocument = new TypedDocumentString(`
    query PaymentCard($id: ID!) {
  payment(id: $id) {
    id
    number
    createdAt
    channel
    paymentStatus
    amount
    currencyCode
    providerPaymentId
    customer {
      id
      shortName
      inn
    }
    proformaInvoice {
      id
      number
      version
      amount
      currencyCode
      displayStatus
      dueDate
    }
    order {
      code
      state
      orderTotal
      currencyCode
    }
    refunds {
      id
      number
      amount
      status
      reason
      createdAt
    }
  }
}
    `) as unknown as TypedDocumentString<PaymentCardQuery, PaymentCardQueryVariables>;
export const ConfirmPaymentReceivedDocument = new TypedDocumentString(`
    mutation ConfirmPaymentReceived($orderId: ID!) {
  confirmPaymentReceived(orderId: $orderId) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    ConfirmPaymentReceivedMutation,
    ConfirmPaymentReceivedMutationVariables
>;
export const PaymentViewCountsDocument = new TypedDocumentString(`
    query PaymentViewCounts($counterpartyId: ID, $search: String, $filter: PaymentFilterParameter) {
  all: visiblePayments(
    options: {take: 0, search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
  captured: visiblePayments(
    options: {take: 0, status: "captured", search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
  pending: visiblePayments(
    options: {take: 0, status: "pending", search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
  failed: visiblePayments(
    options: {take: 0, status: "failed", search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
  refunded: visiblePayments(
    options: {take: 0, status: "refunded", search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<PaymentViewCountsQuery, PaymentViewCountsQueryVariables>;
export const PaymentsPageDocument = new TypedDocumentString(`
    query PaymentsPage($options: PaymentListOptions, $counterpartyId: ID) {
  visiblePayments(options: $options, counterpartyId: $counterpartyId) {
    totalItems
    items {
      ...PaymentListItemFields
    }
  }
}
    fragment PaymentListItemFields on PaymentAttempt {
  id
  number
  createdAt
  providerPaymentId
  channel
  paymentStatus
  amount
  currencyCode
  proformaInvoiceId
  counterpartyId
  counterpartyShortName
  proformaInvoiceNumber
  orderCode
}`) as unknown as TypedDocumentString<PaymentsPageQuery, PaymentsPageQueryVariables>;
export const TerritoryPlanCoverageDocument = new TypedDocumentString(`
    query TerritoryPlanCoverage($type: String!) {
  territoryPlanCoverage(type: $type) {
    territories
    planned
    noPlan
    cancelled
    withoutAssignee
    territoriesOutside
    outsideCustomers
    outsidePairs
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryPlanCoverageQuery,
    TerritoryPlanCoverageQueryVariables
>;
export const TerritoryPlanStatesDocument = new TypedDocumentString(`
    query TerritoryPlanStates($type: String!, $options: TerritoryPlanStateListOptions) {
  territoryPlanStates(type: $type, options: $options) {
    items {
      territoryId
      territoryName
      channelId
      channelName
      planState
      members
      assignee
      outsideCustomers
      outsidePairs
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryPlanStatesQuery,
    TerritoryPlanStatesQueryVariables
>;
export const TerritoryOutsidePlanCustomersDocument = new TypedDocumentString(`
    query TerritoryOutsidePlanCustomers($type: String!, $options: TerritoryOutsidePlanCustomerListOptions) {
  territoryOutsidePlanCustomers(type: $type, options: $options) {
    items {
      territoryId
      territoryName
      channelId
      channelName
      counterpartyId
      counterpartyName
      since
      outsidePairs
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryOutsidePlanCustomersQuery,
    TerritoryOutsidePlanCustomersQueryVariables
>;
export const TerritoryOutsidePlanProductsDocument = new TypedDocumentString(`
    query TerritoryOutsidePlanProducts($territoryId: ID!, $counterpartyId: ID!, $search: String, $skip: Int, $take: Int) {
  territoryOutsidePlanProducts(
    territoryId: $territoryId
    counterpartyId: $counterpartyId
    search: $search
    skip: $skip
    take: $take
  ) {
    items {
      id
      name
      code
      brandName
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryOutsidePlanProductsQuery,
    TerritoryOutsidePlanProductsQueryVariables
>;
export const PositionRoleRulesDocument = new TypedDocumentString(`
    query PositionRoleRules {
  positionRoleRules {
    id
    kind
    positionErpId
    positionName
    keyword
    roleCode
    priority
    matchCount
    holderCount
  }
}
    `) as unknown as TypedDocumentString<PositionRoleRulesQuery, PositionRoleRulesQueryVariables>;
export const PositionRoleProposalDocument = new TypedDocumentString(`
    query PositionRoleProposal {
  positionRoleProposal {
    positions {
      positionErpId
      name
      roleCode
      holderCount
      agreeCount
      currentRoleCode
    }
    conflicts {
      positionErpId
      name
      holderCount
      votes {
        roleCode
        count
      }
    }
    keywords {
      keyword
      roleCode
      priority
      holderCount
      agreeCount
      matchCount
      ambiguousCount
    }
  }
}
    `) as unknown as TypedDocumentString<
    PositionRoleProposalQuery,
    PositionRoleProposalQueryVariables
>;
export const PositionRoleSuggestionForNameDocument = new TypedDocumentString(`
    query PositionRoleSuggestionForName($name: String!) {
  positionRoleSuggestionForName(name: $name) {
    ...PositionRoleSuggestionFields
  }
}
    fragment PositionRoleSuggestionFields on PositionRoleSuggestion {
  status
  roleCode
  positionName
  rules {
    id
    kind
    positionErpId
    keyword
    roleCode
    priority
  }
}`) as unknown as TypedDocumentString<
    PositionRoleSuggestionForNameQuery,
    PositionRoleSuggestionForNameQueryVariables
>;
export const SetPositionRoleRuleDocument = new TypedDocumentString(`
    mutation SetPositionRoleRule($input: PositionRoleRuleInput!) {
  setPositionRoleRule(input: $input)
}
    `) as unknown as TypedDocumentString<
    SetPositionRoleRuleMutation,
    SetPositionRoleRuleMutationVariables
>;
export const DeletePositionRoleRuleDocument = new TypedDocumentString(`
    mutation DeletePositionRoleRule($id: ID!) {
  deletePositionRoleRule(id: $id)
}
    `) as unknown as TypedDocumentString<
    DeletePositionRoleRuleMutation,
    DeletePositionRoleRuleMutationVariables
>;
export const PowersOfAttorneyPageDocument = new TypedDocumentString(`
    query PowersOfAttorneyPage($list: PowerOfAttorneyListInput) {
  page: visiblePowersOfAttorney(list: $list) {
    totalItems
    items {
      ...PowerOfAttorneyRowFields
    }
  }
}
    fragment PowerOfAttorneyRowFields on PowerOfAttorneyListItem {
  id
  number
  holderName
  validFrom
  validUntil
  status
  scanId
  hasScan
  contractId
  contractName
  counterpartyId
  counterpartyName
  contractDeleted
}`) as unknown as TypedDocumentString<
    PowersOfAttorneyPageQuery,
    PowersOfAttorneyPageQueryVariables
>;
export const PowerOfAttorneyFilterSuggestionsDocument = new TypedDocumentString(`
    query PowerOfAttorneyFilterSuggestions($field: String!, $prefix: String!) {
  powerOfAttorneyFilterSuggestions(field: $field, prefix: $prefix, limit: 10)
}
    `) as unknown as TypedDocumentString<
    PowerOfAttorneyFilterSuggestionsQuery,
    PowerOfAttorneyFilterSuggestionsQueryVariables
>;
export const RequestPriceAdjustmentDocument = new TypedDocumentString(`
    mutation RequestPriceAdjustment($orderId: ID!, $orderLineId: ID!, $requestedPrice: Int!, $justification: String) {
  requestPriceAdjustment(
    orderId: $orderId
    orderLineId: $orderLineId
    requestedPrice: $requestedPrice
    justification: $justification
  ) {
    decision
  }
}
    `) as unknown as TypedDocumentString<
    RequestPriceAdjustmentMutation,
    RequestPriceAdjustmentMutationVariables
>;
export const PriceTypeGapCounterpartiesDocument = new TypedDocumentString(`
    query PriceTypeGapCounterparties($take: Int, $skip: Int, $search: String) {
  priceTypeGapCounterparties(take: $take, skip: $skip, search: $search) {
    totalItems
    items {
      id
      shortName
      legalName
      inn
      mainContractId
      reason
    }
  }
}
    `) as unknown as TypedDocumentString<
    PriceTypeGapCounterpartiesQuery,
    PriceTypeGapCounterpartiesQueryVariables
>;
export const ProformaInvoicesPageDocument = new TypedDocumentString(`
    query ProformaInvoicesPage($options: ProformaInvoiceListOptions, $counterpartyId: ID) {
  visibleProformaInvoices(options: $options, counterpartyId: $counterpartyId) {
    totalItems
    items {
      ...ProformaInvoiceListItemFields
    }
  }
}
    fragment ProformaInvoiceListItemFields on ProformaInvoice {
  id
  number
  version
  supersededBy {
    number
    version
  }
  createdAt
  orderId
  counterpartyId
  counterpartyShortName
  amount
  currencyCode
  displayStatus
  issuedAt
  dueDate
  branchId
  order {
    code
  }
}`) as unknown as TypedDocumentString<
    ProformaInvoicesPageQuery,
    ProformaInvoicesPageQueryVariables
>;
export const ProformaInvoiceViewCountsDocument = new TypedDocumentString(`
    query ProformaInvoiceViewCounts($counterpartyId: ID, $search: String, $filter: ProformaInvoiceFilterParameter) {
  all: visibleProformaInvoices(
    options: {take: 0, search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
  current: visibleProformaInvoices(
    options: {take: 0, status: "current", search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
  superseded: visibleProformaInvoices(
    options: {take: 0, status: "superseded", search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
  cancelled: visibleProformaInvoices(
    options: {take: 0, status: "cancelled", search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    ProformaInvoiceViewCountsQuery,
    ProformaInvoiceViewCountsQueryVariables
>;
export const ProformaInvoiceOutstandingBalanceDocument = new TypedDocumentString(`
    query ProformaInvoiceOutstandingBalance($counterpartyId: ID!) {
  proformaInvoiceOutstandingBalance(counterpartyId: $counterpartyId) {
    amount
    currencyCode
  }
}
    `) as unknown as TypedDocumentString<
    ProformaInvoiceOutstandingBalanceQuery,
    ProformaInvoiceOutstandingBalanceQueryVariables
>;
export const ProformaInvoiceCardDocument = new TypedDocumentString(`
    query ProformaInvoiceCard($id: ID!) {
  proformaInvoice(id: $id) {
    ...ProformaCardVersionFields
    status
    orderId
    counterpartyId
    counterpartyShortName
    currencyCode
    dueDate
    salesInvoiceNumber
    contractName
    order {
      id
      code
    }
    seller {
      legalName
      inn
      kpp
    }
    document {
      status
      pdfUrl
    }
    lines {
      unitPriceWithTax
    }
    payments {
      id
      number
      createdAt
      channel
      paymentStatus
      amount
    }
    versions {
      ...ProformaCardVersionFields
    }
  }
}
    fragment ProformaCardVersionFields on ProformaInvoice {
  id
  number
  version
  kind
  displayStatus
  amount
  issuedAt
  lines {
    quantity
    linePriceWithTax
    discountAmount
    productVariant {
      name
      sku
    }
  }
}`) as unknown as TypedDocumentString<ProformaInvoiceCardQuery, ProformaInvoiceCardQueryVariables>;
export const OrderReservationsDocument = new TypedDocumentString(`
    query OrderReservations($orderId: ID!) {
  orderReservations(orderId: $orderId) {
    ...OrderReservationFields
  }
}
    fragment OrderReservationFields on Reservation {
  id
  orderLineId
  productVariantId
  quantity
  status
  reservedAt
  expiresAt
  releasedAt
}`) as unknown as TypedDocumentString<OrderReservationsQuery, OrderReservationsQueryVariables>;
export const ConfirmOrderDocument = new TypedDocumentString(`
    mutation ConfirmOrder($orderId: ID!, $reservationDays: Int!, $justification: String) {
  confirmOrder(
    orderId: $orderId
    reservationDays: $reservationDays
    justification: $justification
  ) {
    ...OrderReservationFields
  }
}
    fragment OrderReservationFields on Reservation {
  id
  orderLineId
  productVariantId
  quantity
  status
  reservedAt
  expiresAt
  releasedAt
}`) as unknown as TypedDocumentString<ConfirmOrderMutation, ConfirmOrderMutationVariables>;
export const ReleaseOrderReservationDocument = new TypedDocumentString(`
    mutation ReleaseOrderReservation($orderId: ID!) {
  releaseOrderReservation(orderId: $orderId)
}
    `) as unknown as TypedDocumentString<
    ReleaseOrderReservationMutation,
    ReleaseOrderReservationMutationVariables
>;
export const OrderReservationTermRequestsDocument = new TypedDocumentString(`
    query OrderReservationTermRequests($orderId: ID!) {
  orderReservationTermRequests(orderId: $orderId) {
    ...ReservationTermRequestFields
  }
}
    fragment ReservationTermRequestFields on ReservationTermRequest {
  id
  number
  kind
  status
  requestedDays
  totalDays
  currentExpiresAt
  targetExpiresAt
  justification
  statusReason
  failureCode
  applyOutcome
  createdAt
  approvalUrl
}`) as unknown as TypedDocumentString<
    OrderReservationTermRequestsQuery,
    OrderReservationTermRequestsQueryVariables
>;
export const OrderReservationEndsDocument = new TypedDocumentString(`
    query OrderReservationEnds($orderIds: [ID!]!) {
  orderReservationEnds(orderIds: $orderIds) {
    orderId
    endsAt
  }
}
    `) as unknown as TypedDocumentString<
    OrderReservationEndsQuery,
    OrderReservationEndsQueryVariables
>;
export const ExtendOrderReservationDocument = new TypedDocumentString(`
    mutation ExtendOrderReservation($orderId: ID!, $newEndDate: String!, $justification: String!) {
  extendOrderReservation(
    orderId: $orderId
    newEndDate: $newEndDate
    justification: $justification
  ) {
    ...ReservationTermRequestFields
  }
}
    fragment ReservationTermRequestFields on ReservationTermRequest {
  id
  number
  kind
  status
  requestedDays
  totalDays
  currentExpiresAt
  targetExpiresAt
  justification
  statusReason
  failureCode
  applyOutcome
  createdAt
  approvalUrl
}`) as unknown as TypedDocumentString<
    ExtendOrderReservationMutation,
    ExtendOrderReservationMutationVariables
>;
export const ResendReservationTermRequestDocument = new TypedDocumentString(`
    mutation ResendReservationTermRequest($requestId: ID!) {
  resendReservationTermRequest(requestId: $requestId) {
    ...ReservationTermRequestFields
  }
}
    fragment ReservationTermRequestFields on ReservationTermRequest {
  id
  number
  kind
  status
  requestedDays
  totalDays
  currentExpiresAt
  targetExpiresAt
  justification
  statusReason
  failureCode
  applyOutcome
  createdAt
  approvalUrl
}`) as unknown as TypedDocumentString<
    ResendReservationTermRequestMutation,
    ResendReservationTermRequestMutationVariables
>;
export const AvailableStockDocument = new TypedDocumentString(`
    query AvailableStock($productVariantId: ID!, $orderId: ID) {
  availableStock(productVariantId: $productVariantId, orderId: $orderId)
}
    `) as unknown as TypedDocumentString<AvailableStockQuery, AvailableStockQueryVariables>;
export const OrderContractsDocument = new TypedDocumentString(`
    query OrderContracts($orderId: ID!) {
  orderContracts(orderId: $orderId) {
    ...OrderContractOptionFields
  }
}
    fragment OrderContractOptionFields on OrderContractOption {
  erpId
  name
  organizationId
  organizationName
  paymentKind
  isMain
  isSelected
}`) as unknown as TypedDocumentString<OrderContractsQuery, OrderContractsQueryVariables>;
export const SetOrderContractDocument = new TypedDocumentString(`
    mutation SetOrderContract($orderId: ID!, $contractId: String!) {
  setOrderContract(orderId: $orderId, contractId: $contractId) {
    ...OrderContractOptionFields
  }
}
    fragment OrderContractOptionFields on OrderContractOption {
  erpId
  name
  organizationId
  organizationName
  paymentKind
  isMain
  isSelected
}`) as unknown as TypedDocumentString<SetOrderContractMutation, SetOrderContractMutationVariables>;
export const OrderReservationDetailsDocument = new TypedDocumentString(`
    query OrderReservationDetails($orderId: ID!) {
  orderReservationDetails(orderId: $orderId) {
    orderLineId
    productVariantId
    sku
    source
    quantity
    until
    status
  }
}
    `) as unknown as TypedDocumentString<
    OrderReservationDetailsQuery,
    OrderReservationDetailsQueryVariables
>;
export const OrderConfirmabilityDocument = new TypedDocumentString(`
    query OrderConfirmability($orderId: ID!) {
  orderConfirmability(orderId: $orderId) {
    allowed
    reasons
  }
}
    `) as unknown as TypedDocumentString<
    OrderConfirmabilityQuery,
    OrderConfirmabilityQueryVariables
>;
export const SalesAnalyticsDocument = new TypedDocumentString(`
    query SalesAnalytics($input: SalesAnalyticsInput!) {
  salesAnalytics(input: $input) {
    state
    limitedToVisibleCustomers
    correctionsWithoutEffect
    unresolvedCurrencies
    rows {
      periodStart
      dimensionId
      label
      currency
      sales {
        ...SalesAmountFields
      }
      returns {
        ...SalesAmountFields
      }
      corrections {
        ...SalesAmountFields
      }
      netSales {
        ...SalesAmountFields
      }
    }
  }
}
    fragment SalesAmountFields on SalesAnalyticsAmount {
  amount
  amountExcludingVatBasis
  documentCount
  documentsWithoutAmount
}`) as unknown as TypedDocumentString<SalesAnalyticsQuery, SalesAnalyticsQueryVariables>;
export const SalesChannelsDocument = new TypedDocumentString(`
    query SalesChannels($options: SalesChannelListOptions) {
  salesChannels(options: $options) {
    items {
      ...SalesChannelFields
    }
    totalItems
  }
}
    fragment SalesChannelFields on SalesChannel {
  id
  uuid
  name
  active
  territoryCount
}`) as unknown as TypedDocumentString<SalesChannelsQuery, SalesChannelsQueryVariables>;
export const CreateSalesChannelDocument = new TypedDocumentString(`
    mutation CreateSalesChannel($name: String!) {
  createSalesChannel(name: $name) {
    ...SalesChannelFields
  }
}
    fragment SalesChannelFields on SalesChannel {
  id
  uuid
  name
  active
  territoryCount
}`) as unknown as TypedDocumentString<
    CreateSalesChannelMutation,
    CreateSalesChannelMutationVariables
>;
export const RenameSalesChannelDocument = new TypedDocumentString(`
    mutation RenameSalesChannel($id: ID!, $name: String!) {
  renameSalesChannel(id: $id, name: $name) {
    ...SalesChannelFields
  }
}
    fragment SalesChannelFields on SalesChannel {
  id
  uuid
  name
  active
  territoryCount
}`) as unknown as TypedDocumentString<
    RenameSalesChannelMutation,
    RenameSalesChannelMutationVariables
>;
export const SetSalesChannelActiveDocument = new TypedDocumentString(`
    mutation SetSalesChannelActive($id: ID!, $active: Boolean!) {
  setSalesChannelActive(id: $id, active: $active) {
    ...SalesChannelFields
  }
}
    fragment SalesChannelFields on SalesChannel {
  id
  uuid
  name
  active
  territoryCount
}`) as unknown as TypedDocumentString<
    SetSalesChannelActiveMutation,
    SetSalesChannelActiveMutationVariables
>;
export const SalesPlanTransferChangesDocument = new TypedDocumentString(`
    query SalesPlanTransferChanges($planId: ID!) {
  salesPlanTransferChanges(planId: $planId) {
    id
    kind
    territoryName
    effectiveFrom
    customers
    products
    canDismiss
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanTransferChangesQuery,
    SalesPlanTransferChangesQueryVariables
>;
export const SalesPlanDismissedChangesDocument = new TypedDocumentString(`
    query SalesPlanDismissedChanges($planId: ID!) {
  salesPlanDismissedChanges(planId: $planId) {
    id
    kind
    territoryName
    effectiveFrom
    customers
    products
    comment
    dismissedByName
    dismissedAt
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanDismissedChangesQuery,
    SalesPlanDismissedChangesQueryVariables
>;
export const SalesPlanCountSplitDocument = new TypedDocumentString(`
    query SalesPlanCountSplit($planId: ID!, $lineId: ID!, $kpiCode: String!, $month: String!, $by: SalesPlanCountSplitBy!) {
  salesPlanCountSplit(
    planId: $planId
    lineId: $lineId
    kpiCode: $kpiCode
    month: $month
    by: $by
  ) {
    unavailableReason
    rows {
      valueId
      name
      activeUnits
    }
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanCountSplitQuery,
    SalesPlanCountSplitQueryVariables
>;
export const SalesPlanCreatableDepartmentsDocument = new TypedDocumentString(`
    query SalesPlanCreatableDepartments($periodStart: DateTime!, $periodEnd: DateTime!) {
  salesPlanCreatableDepartments(periodStart: $periodStart, periodEnd: $periodEnd) {
    erpId
    name
    planExists
    existingPlanId
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanCreatableDepartmentsQuery,
    SalesPlanCreatableDepartmentsQueryVariables
>;
export const CreateSalesPlanDocument = new TypedDocumentString(`
    mutation CreateSalesPlan($input: CreateSalesPlanInput!) {
  createSalesPlan(input: $input) {
    id
    number
  }
}
    `) as unknown as TypedDocumentString<CreateSalesPlanMutation, CreateSalesPlanMutationVariables>;
export const SalesPlanFrozenCustomersDocument = new TypedDocumentString(`
    query SalesPlanFrozenCustomers($versionId: ID!, $metric: String!, $options: SalesPlanFrozenCustomerListOptions) {
  salesPlanFrozenCustomers(
    versionId: $versionId
    metric: $metric
    options: $options
  ) {
    items {
      id
      customerId
      customerName
      member
      lineId
      amount
      proposalAmount
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanFrozenCustomersQuery,
    SalesPlanFrozenCustomersQueryVariables
>;
export const SalesPlanFrozenPairsDocument = new TypedDocumentString(`
    query SalesPlanFrozenPairs($versionId: ID!, $options: SalesPlanFrozenPairListOptions) {
  salesPlanFrozenPairs(versionId: $versionId, options: $options) {
    territoryType
    items {
      id
      customerErpId
      customerId
      customerName
      productErpId
      productName
      productCode
      productTerritoryId
      productTerritoryName
      validFrom
      validTo
    }
    totalItems
    productTerritories {
      id
      name
    }
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanFrozenPairsQuery,
    SalesPlanFrozenPairsQueryVariables
>;
export const SalesPlanLineFactsDocument = new TypedDocumentString(`
    query SalesPlanLineFacts($versionId: ID!, $lineIds: [ID!]!) {
  salesPlanLineFacts(versionId: $versionId, lineIds: $lineIds) {
    rows {
      lineId
      fact
      gap
      unavailableReason
      linesWithoutVat
      coverage {
        linesTotal
        linesWithCost
        linesEstimated
      }
    }
  }
}
    `) as unknown as TypedDocumentString<SalesPlanLineFactsQuery, SalesPlanLineFactsQueryVariables>;
export const SalesPlanKpisDocument = new TypedDocumentString(`
    query SalesPlanKpis($includeInactive: Boolean, $search: String) {
  salesPlanKpis(includeInactive: $includeInactive, search: $search) {
    ...SalesPlanKpiFields
  }
}
    fragment SalesPlanKpiFields on SalesPlanKpi {
  code
  name
  unit
  additive
  factSource
  factAvailable
  validFrom
  validTo
  active
  definitionVersion
  count {
    countingUnit
    thresholdAmount
  }
  filters {
    dimension
    setCode
    setName
  }
}`) as unknown as TypedDocumentString<SalesPlanKpisQuery, SalesPlanKpisQueryVariables>;
export const CreateSalesPlanKpiDocument = new TypedDocumentString(`
    mutation CreateSalesPlanKpi($input: SalesPlanKpiInput!) {
  createSalesPlanKpi(input: $input) {
    ...SalesPlanKpiFields
  }
}
    fragment SalesPlanKpiFields on SalesPlanKpi {
  code
  name
  unit
  additive
  factSource
  factAvailable
  validFrom
  validTo
  active
  definitionVersion
  count {
    countingUnit
    thresholdAmount
  }
  filters {
    dimension
    setCode
    setName
  }
}`) as unknown as TypedDocumentString<
    CreateSalesPlanKpiMutation,
    CreateSalesPlanKpiMutationVariables
>;
export const UpdateSalesPlanKpiDocument = new TypedDocumentString(`
    mutation UpdateSalesPlanKpi($code: String!, $input: SalesPlanKpiInput!) {
  updateSalesPlanKpi(code: $code, input: $input) {
    ...SalesPlanKpiFields
  }
}
    fragment SalesPlanKpiFields on SalesPlanKpi {
  code
  name
  unit
  additive
  factSource
  factAvailable
  validFrom
  validTo
  active
  definitionVersion
  count {
    countingUnit
    thresholdAmount
  }
  filters {
    dimension
    setCode
    setName
  }
}`) as unknown as TypedDocumentString<
    UpdateSalesPlanKpiMutation,
    UpdateSalesPlanKpiMutationVariables
>;
export const SetSalesPlanKpiActiveDocument = new TypedDocumentString(`
    mutation SetSalesPlanKpiActive($code: String!, $active: Boolean!) {
  setSalesPlanKpiActive(code: $code, active: $active) {
    ...SalesPlanKpiFields
  }
}
    fragment SalesPlanKpiFields on SalesPlanKpi {
  code
  name
  unit
  additive
  factSource
  factAvailable
  validFrom
  validTo
  active
  definitionVersion
  count {
    countingUnit
    thresholdAmount
  }
  filters {
    dimension
    setCode
    setName
  }
}`) as unknown as TypedDocumentString<
    SetSalesPlanKpiActiveMutation,
    SetSalesPlanKpiActiveMutationVariables
>;
export const SalesPlanVersionKpisDocument = new TypedDocumentString(`
    query SalesPlanVersionKpis($versionId: ID!) {
  salesPlanVersionKpis(versionId: $versionId) {
    code
    name
    unit
    additive
    factSource
    definitionVersion
    count {
      countingUnit
      thresholdAmount
    }
    filters {
      dimension
      setCode
      setName
      memberCount
      ruleCount
    }
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanVersionKpisQuery,
    SalesPlanVersionKpisQueryVariables
>;
export const SalesPlansPageDocument = new TypedDocumentString(`
    query SalesPlansPage($options: SalesPlanListOptions) {
  salesPlans(options: $options) {
    totalItems
    items {
      ...SalesPlanListFields
    }
  }
}
    fragment SalesPlanListFields on SalesPlan {
  id
  number
  periodStart
  periodEnd
  departmentErpId
  departmentName
  territoryId
  warnings
  ownerName
  effectiveVersionId
  canEdit
  canEditLines
  canRevise
  createdAt
  latestVersion {
    id
    versionNumber
    number
    status
    basis
  }
}`) as unknown as TypedDocumentString<SalesPlansPageQuery, SalesPlansPageQueryVariables>;
export const SalesPlanStatusCountsDocument = new TypedDocumentString(`
    query SalesPlanStatusCounts($options: SalesPlanListOptions) {
  counts: salesPlanStatusCounts(options: $options) {
    status
    count
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanStatusCountsQuery,
    SalesPlanStatusCountsQueryVariables
>;
export const SalesPlanCardDocument = new TypedDocumentString(`
    query SalesPlanCard($id: ID!) {
  salesPlan(id: $id) {
    ...SalesPlanListFields
    uuid
    ownerAdministratorId
    parentPlanId
  }
  salesPlanVersions(planId: $id) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanListFields on SalesPlan {
  id
  number
  periodStart
  periodEnd
  departmentErpId
  departmentName
  territoryId
  warnings
  ownerName
  effectiveVersionId
  canEdit
  canEditLines
  canRevise
  createdAt
  latestVersion {
    id
    versionNumber
    number
    status
    basis
  }
}
fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<SalesPlanCardQuery, SalesPlanCardQueryVariables>;
export const SalesPlanLinesDocument = new TypedDocumentString(`
    query SalesPlanLines($versionId: ID!, $metric: String!, $parentLineId: ID, $skip: Int, $take: Int) {
  salesPlanLines(
    versionId: $versionId
    metric: $metric
    parentLineId: $parentLineId
    skip: $skip
    take: $take
  ) {
    ...SalesPlanLineFields
  }
}
    fragment SalesPlanLineFields on SalesPlanLine {
  id
  parentLineId
  kind
  subjectId
  subjectName
  metric
  targetAmount
  proposalAmount
  amount
  allocated
  remainder
  editable
  proposable
  canAddChildren
  totalBase
}`) as unknown as TypedDocumentString<SalesPlanLinesQuery, SalesPlanLinesQueryVariables>;
export const SalesPlanFactDocument = new TypedDocumentString(`
    query SalesPlanFact($versionId: ID!) {
  salesPlanFact(versionId: $versionId) {
    versionId
    basis
    rows {
      lineId
      metric
      plan
      fact
      gap
      outsideFact
      unavailableReason
      rangeChangedOn
      linesWithoutVat
      coverage {
        linesTotal
        linesWithCost
        linesEstimated
      }
      factMonth
      factBase
      months {
        month
        fact
        base
        unavailableReason
      }
      computedAt
    }
  }
}
    `) as unknown as TypedDocumentString<SalesPlanFactQuery, SalesPlanFactQueryVariables>;
export const SalesPlanRangeChangesDocument = new TypedDocumentString(`
    query SalesPlanRangeChanges($planId: ID!) {
  salesPlanRangeChanges(planId: $planId) {
    id
    productTerritoryId
    productTerritoryName
    effectiveFrom
    customers
    products
    canDismiss
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanRangeChangesQuery,
    SalesPlanRangeChangesQueryVariables
>;
export const DismissSalesPlanRangeChangeDocument = new TypedDocumentString(`
    mutation DismissSalesPlanRangeChange($planId: ID!, $changeUuid: String!, $comment: String!) {
  dismissSalesPlanRangeChange(
    planId: $planId
    changeUuid: $changeUuid
    comment: $comment
  )
}
    `) as unknown as TypedDocumentString<
    DismissSalesPlanRangeChangeMutation,
    DismissSalesPlanRangeChangeMutationVariables
>;
export const SalesPlanRangeSuggestionsDocument = new TypedDocumentString(`
    query SalesPlanRangeSuggestions($versionId: ID!) {
  salesPlanRangeSuggestions(versionId: $versionId) {
    lineId
    subjectId
    subjectName
    metric
    previousAmount
    suggestedAmount
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanRangeSuggestionsQuery,
    SalesPlanRangeSuggestionsQueryVariables
>;
export const SalesPlanVersionDiffDocument = new TypedDocumentString(`
    query SalesPlanVersionDiff($fromVersionId: ID!, $toVersionId: ID!) {
  salesPlanVersionDiff(fromVersionId: $fromVersionId, toVersionId: $toVersionId) {
    lineId
    kind
    subjectId
    metric
    before
    after
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanVersionDiffQuery,
    SalesPlanVersionDiffQueryVariables
>;
export const ReviseSalesPlanDocument = new TypedDocumentString(`
    mutation ReviseSalesPlan($planId: ID!, $justification: String) {
  reviseSalesPlan(planId: $planId, justification: $justification) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<ReviseSalesPlanMutation, ReviseSalesPlanMutationVariables>;
export const RefreshSalesPlanCompositionDocument = new TypedDocumentString(`
    mutation RefreshSalesPlanComposition($versionId: ID!, $confirmDrop: String) {
  refreshSalesPlanComposition(versionId: $versionId, confirmDrop: $confirmDrop) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<
    RefreshSalesPlanCompositionMutation,
    RefreshSalesPlanCompositionMutationVariables
>;
export const SubmitSalesPlanVersionDocument = new TypedDocumentString(`
    mutation SubmitSalesPlanVersion($versionId: ID!, $acknowledgedRangeChanges: [String!]) {
  submitSalesPlanVersion(
    versionId: $versionId
    acknowledgedRangeChanges: $acknowledgedRangeChanges
  ) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<
    SubmitSalesPlanVersionMutation,
    SubmitSalesPlanVersionMutationVariables
>;
export const CancelSalesPlanDraftDocument = new TypedDocumentString(`
    mutation CancelSalesPlanDraft($versionId: ID!) {
  cancelSalesPlanDraft(versionId: $versionId) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<
    CancelSalesPlanDraftMutation,
    CancelSalesPlanDraftMutationVariables
>;
export const ProposeSalesPlanLinesDocument = new TypedDocumentString(`
    mutation ProposeSalesPlanLines($versionId: ID!, $proposals: [SalesPlanLineProposalInput!]!) {
  proposeSalesPlanLines(versionId: $versionId, proposals: $proposals) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<
    ProposeSalesPlanLinesMutation,
    ProposeSalesPlanLinesMutationVariables
>;
export const UpdateSalesPlanLinesDocument = new TypedDocumentString(`
    mutation UpdateSalesPlanLines($versionId: ID!, $changes: [SalesPlanLineChangeInput!]!) {
  updateSalesPlanLines(versionId: $versionId, changes: $changes) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<
    UpdateSalesPlanLinesMutation,
    UpdateSalesPlanLinesMutationVariables
>;
export const SalesPlanSubjectOptionsDocument = new TypedDocumentString(`
    query SalesPlanSubjectOptions($kind: SalesPlanLineKind!, $search: String) {
  salesPlanSubjectOptions(kind: $kind, search: $search, take: 20) {
    subjectId
    name
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanSubjectOptionsQuery,
    SalesPlanSubjectOptionsQueryVariables
>;
export const ChangeSalesPlanLinesUnderDocument = new TypedDocumentString(`
    mutation ChangeSalesPlanLinesUnder($versionId: ID!, $parentLineId: ID!, $upserts: [SalesPlanLineUpsertInput!]!, $removeLineIds: [ID!]!) {
  changeSalesPlanLinesUnder(
    versionId: $versionId
    parentLineId: $parentLineId
    upserts: $upserts
    removeLineIds: $removeLineIds
  ) {
    ...SalesPlanVersionFields
  }
}
    fragment SalesPlanVersionFields on SalesPlanVersion {
  id
  planId
  versionNumber
  number
  status
  basis
  justification
  submittedAt
  decidedAt
  createdAt
}`) as unknown as TypedDocumentString<
    ChangeSalesPlanLinesUnderMutation,
    ChangeSalesPlanLinesUnderMutationVariables
>;
export const SalesPlanCapabilitiesDocument = new TypedDocumentString(`
    query SalesPlanCapabilities {
  salesPlanCapabilities {
    canCreate
  }
}
    `) as unknown as TypedDocumentString<
    SalesPlanCapabilitiesQuery,
    SalesPlanCapabilitiesQueryVariables
>;
export const SalesPlanCancellationStateDocument = new TypedDocumentString(`
    query SalesPlanCancellationState($planId: ID!) {
  salesPlanCancellationState(planId: $planId) {
    canCancel
    blockedReason
    cancellation {
      ...SalesPlanCancellationFields
    }
  }
}
    fragment SalesPlanCancellationFields on SalesPlanCancellation {
  id
  number
  versionId
  status
  reason
  comment
  auto
  createdAt
  decidedAt
}`) as unknown as TypedDocumentString<
    SalesPlanCancellationStateQuery,
    SalesPlanCancellationStateQueryVariables
>;
export const RequestSalesPlanCancellationDocument = new TypedDocumentString(`
    mutation RequestSalesPlanCancellation($planId: ID!, $reason: String!) {
  requestSalesPlanCancellation(planId: $planId, reason: $reason) {
    ...SalesPlanCancellationFields
  }
}
    fragment SalesPlanCancellationFields on SalesPlanCancellation {
  id
  number
  versionId
  status
  reason
  comment
  auto
  createdAt
  decidedAt
}`) as unknown as TypedDocumentString<
    RequestSalesPlanCancellationMutation,
    RequestSalesPlanCancellationMutationVariables
>;
export const SalesSliceSetsPageDocument = new TypedDocumentString(`
    query SalesSliceSetsPage($options: SalesSliceSetListOptions) {
  salesSliceSets(options: $options) {
    totalItems
    items {
      ...SalesSliceSetFields
    }
  }
}
    fragment SalesSliceSetFields on SalesSliceSet {
  id
  code
  name
  dimension
  activeMemberCount
  activeRuleCount
  createdAt
  status
  approval {
    number
    status
    comment
    decidedAt
  }
}`) as unknown as TypedDocumentString<SalesSliceSetsPageQuery, SalesSliceSetsPageQueryVariables>;
export const SalesSliceSetOptionsDocument = new TypedDocumentString(`
    query SalesSliceSetOptions {
  salesSliceSets(options: {take: 200}) {
    items {
      code
      name
      dimension
      status
    }
  }
}
    `) as unknown as TypedDocumentString<
    SalesSliceSetOptionsQuery,
    SalesSliceSetOptionsQueryVariables
>;
export const SalesSliceSetCardDocument = new TypedDocumentString(`
    query SalesSliceSetCard($code: String!) {
  salesSliceSet(code: $code) {
    ...SalesSliceSetFields
  }
}
    fragment SalesSliceSetFields on SalesSliceSet {
  id
  code
  name
  dimension
  activeMemberCount
  activeRuleCount
  createdAt
  status
  approval {
    number
    status
    comment
    decidedAt
  }
}`) as unknown as TypedDocumentString<SalesSliceSetCardQuery, SalesSliceSetCardQueryVariables>;
export const SalesSliceSetMembersDocument = new TypedDocumentString(`
    query SalesSliceSetMembers($setId: ID!, $options: SalesSliceMemberListOptions) {
  salesSliceSetMembers(setId: $setId, options: $options) {
    totalItems
    items {
      ...SalesSliceMemberFields
    }
  }
}
    fragment SalesSliceMemberFields on SalesSliceMember {
  id
  setId
  subjectId
  subjectName
  validFrom
  validTo
}`) as unknown as TypedDocumentString<
    SalesSliceSetMembersQuery,
    SalesSliceSetMembersQueryVariables
>;
export const SalesSliceSubjectOptionsDocument = new TypedDocumentString(`
    query SalesSliceSubjectOptions($dimension: SalesSliceDimension!, $search: String) {
  salesSliceSubjectOptions(dimension: $dimension, search: $search, take: 20) {
    subjectId
    name
  }
}
    `) as unknown as TypedDocumentString<
    SalesSliceSubjectOptionsQuery,
    SalesSliceSubjectOptionsQueryVariables
>;
export const CreateSalesSliceSetDocument = new TypedDocumentString(`
    mutation CreateSalesSliceSet($input: CreateSalesSliceSetInput!) {
  createSalesSliceSet(input: $input) {
    ...SalesSliceSetFields
  }
}
    fragment SalesSliceSetFields on SalesSliceSet {
  id
  code
  name
  dimension
  activeMemberCount
  activeRuleCount
  createdAt
  status
  approval {
    number
    status
    comment
    decidedAt
  }
}`) as unknown as TypedDocumentString<
    CreateSalesSliceSetMutation,
    CreateSalesSliceSetMutationVariables
>;
export const RenameSalesSliceSetDocument = new TypedDocumentString(`
    mutation RenameSalesSliceSet($id: ID!, $name: String!) {
  renameSalesSliceSet(id: $id, name: $name) {
    ...SalesSliceSetFields
  }
}
    fragment SalesSliceSetFields on SalesSliceSet {
  id
  code
  name
  dimension
  activeMemberCount
  activeRuleCount
  createdAt
  status
  approval {
    number
    status
    comment
    decidedAt
  }
}`) as unknown as TypedDocumentString<
    RenameSalesSliceSetMutation,
    RenameSalesSliceSetMutationVariables
>;
export const RequestSalesSliceSetApprovalDocument = new TypedDocumentString(`
    mutation RequestSalesSliceSetApproval($id: ID!) {
  requestSalesSliceSetApproval(id: $id) {
    ...SalesSliceSetFields
  }
}
    fragment SalesSliceSetFields on SalesSliceSet {
  id
  code
  name
  dimension
  activeMemberCount
  activeRuleCount
  createdAt
  status
  approval {
    number
    status
    comment
    decidedAt
  }
}`) as unknown as TypedDocumentString<
    RequestSalesSliceSetApprovalMutation,
    RequestSalesSliceSetApprovalMutationVariables
>;
export const AddSalesSliceMembersDocument = new TypedDocumentString(`
    mutation AddSalesSliceMembers($setId: ID!, $members: [SalesSliceMemberInput!]!) {
  addSalesSliceMembers(setId: $setId, members: $members) {
    ...SalesSliceMemberFields
  }
}
    fragment SalesSliceMemberFields on SalesSliceMember {
  id
  setId
  subjectId
  subjectName
  validFrom
  validTo
}`) as unknown as TypedDocumentString<
    AddSalesSliceMembersMutation,
    AddSalesSliceMembersMutationVariables
>;
export const EndSalesSliceMemberDocument = new TypedDocumentString(`
    mutation EndSalesSliceMember($memberId: ID!, $validTo: DateTime!) {
  endSalesSliceMember(memberId: $memberId, validTo: $validTo) {
    ...SalesSliceMemberFields
  }
}
    fragment SalesSliceMemberFields on SalesSliceMember {
  id
  setId
  subjectId
  subjectName
  validFrom
  validTo
}`) as unknown as TypedDocumentString<
    EndSalesSliceMemberMutation,
    EndSalesSliceMemberMutationVariables
>;
export const RemoveSalesSliceMemberDocument = new TypedDocumentString(`
    mutation RemoveSalesSliceMember($memberId: ID!) {
  removeSalesSliceMember(memberId: $memberId)
}
    `) as unknown as TypedDocumentString<
    RemoveSalesSliceMemberMutation,
    RemoveSalesSliceMemberMutationVariables
>;
export const MySessionsDocument = new TypedDocumentString(`
    query MySessions {
  mySessions {
    id
    userAgent
    deviceLabel
    createdAt
    expires
    current
  }
}
    `) as unknown as TypedDocumentString<MySessionsQuery, MySessionsQueryVariables>;
export const EndSessionDocument = new TypedDocumentString(`
    mutation EndSession($id: ID!) {
  endSession(id: $id)
}
    `) as unknown as TypedDocumentString<EndSessionMutation, EndSessionMutationVariables>;
export const EndAllSessionsDocument = new TypedDocumentString(`
    mutation EndAllSessions {
  endAllSessions
}
    `) as unknown as TypedDocumentString<EndAllSessionsMutation, EndAllSessionsMutationVariables>;
export const MySignInSettingsDocument = new TypedDocumentString(`
    query MySignInSettings {
  mySignInSettings {
    newDeviceEmail
  }
}
    `) as unknown as TypedDocumentString<MySignInSettingsQuery, MySignInSettingsQueryVariables>;
export const SetNewDeviceEmailDocument = new TypedDocumentString(`
    mutation SetNewDeviceEmail($enabled: Boolean!) {
  setNewDeviceEmail(enabled: $enabled) {
    newDeviceEmail
  }
}
    `) as unknown as TypedDocumentString<
    SetNewDeviceEmailMutation,
    SetNewDeviceEmailMutationVariables
>;
export const RolesDocument = new TypedDocumentString(`
    query Roles($codes: [String!]!) {
  roles(options: {filter: {code: {in: $codes}}}) {
    items {
      id
      code
      description
    }
  }
}
    `) as unknown as TypedDocumentString<RolesQuery, RolesQueryVariables>;
export const RoleDetailDocument = new TypedDocumentString(`
    query RoleDetail($code: String!) {
  roles(options: {filter: {code: {eq: $code}}}) {
    items {
      id
      code
      description
      permissions
    }
  }
}
    `) as unknown as TypedDocumentString<RoleDetailQuery, RoleDetailQueryVariables>;
export const UpdateRolePermissionsDocument = new TypedDocumentString(`
    mutation UpdateRolePermissions($id: ID!, $permissions: [Permission!]!) {
  updateRole(input: {id: $id, permissions: $permissions}) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    UpdateRolePermissionsMutation,
    UpdateRolePermissionsMutationVariables
>;
export const RoleAccessScopeConfigDocument = new TypedDocumentString(`
    query RoleAccessScopeConfig($code: String!) {
  roleAccessScopeConfig(roleCode: $code)
}
    `) as unknown as TypedDocumentString<
    RoleAccessScopeConfigQuery,
    RoleAccessScopeConfigQueryVariables
>;
export const SetRoleAccessScopeConfigDocument = new TypedDocumentString(`
    mutation SetRoleAccessScopeConfig($code: String!, $config: String!) {
  setRoleAccessScopeConfig(roleCode: $code, accessScopeConfig: $config)
}
    `) as unknown as TypedDocumentString<
    SetRoleAccessScopeConfigMutation,
    SetRoleAccessScopeConfigMutationVariables
>;
export const CreditTermLimitDocument = new TypedDocumentString(`
    query CreditTermLimit($code: String!) {
  creditTermLimit(roleCode: $code) {
    roleCode
    maxExtraDays
    maxAmount
  }
}
    `) as unknown as TypedDocumentString<CreditTermLimitQuery, CreditTermLimitQueryVariables>;
export const SetCreditTermLimitDocument = new TypedDocumentString(`
    mutation SetCreditTermLimit($code: String!, $maxExtraDays: Int!, $maxAmount: Int) {
  setCreditTermLimit(
    roleCode: $code
    maxExtraDays: $maxExtraDays
    maxAmount: $maxAmount
  ) {
    roleCode
  }
}
    `) as unknown as TypedDocumentString<
    SetCreditTermLimitMutation,
    SetCreditTermLimitMutationVariables
>;
export const SecurityAdministratorsDocument = new TypedDocumentString(`
    query SecurityAdministrators {
  administrators(options: {take: 200}) {
    items {
      id
      firstName
      lastName
      emailAddress
      user {
        roles {
          code
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    SecurityAdministratorsQuery,
    SecurityAdministratorsQueryVariables
>;
export const PermissionCatalogDocument = new TypedDocumentString(`
    query PermissionCatalog {
  globalSettings {
    serverConfig {
      permissions {
        name
        description
      }
    }
  }
}
    `) as unknown as TypedDocumentString<PermissionCatalogQuery, PermissionCatalogQueryVariables>;
export const SettlementTypeCountsDocument = new TypedDocumentString(`
    query SettlementTypeCounts($counterpartyId: ID, $search: String, $filter: SettlementFilterParameter) {
  counts: visibleSettlementTypeCounts(
    options: {search: $search, filter: $filter}
    counterpartyId: $counterpartyId
  ) {
    documentType
    label
    count
  }
}
    `) as unknown as TypedDocumentString<
    SettlementTypeCountsQuery,
    SettlementTypeCountsQueryVariables
>;
export const SettlementsPageDocument = new TypedDocumentString(`
    query SettlementsPage($options: SettlementListOptions, $counterpartyId: ID) {
  visibleSettlementDocuments(options: $options, counterpartyId: $counterpartyId) {
    totalItems
    items {
      ...SettlementListItemFields
    }
  }
}
    fragment SettlementListItemFields on SettlementListItem {
  id
  documentType
  documentTypeLabel
  category
  number
  date
  counterpartyId
  counterpartyShortName
  organizationName
  contractName
  currencyCode
  amount
  orderCodes
  proformaInvoiceNumber
}`) as unknown as TypedDocumentString<SettlementsPageQuery, SettlementsPageQueryVariables>;
export const SettlementFilterSuggestionsDocument = new TypedDocumentString(`
    query SettlementFilterSuggestions($field: String!, $prefix: String!) {
  settlementFilterSuggestions(field: $field, prefix: $prefix, limit: 10)
}
    `) as unknown as TypedDocumentString<
    SettlementFilterSuggestionsQuery,
    SettlementFilterSuggestionsQueryVariables
>;
export const SettlementDocumentTypesDocument = new TypedDocumentString(`
    query SettlementDocumentTypes {
  types: settlementDocumentTypes {
    documentType
    label
    category
  }
}
    `) as unknown as TypedDocumentString<
    SettlementDocumentTypesQuery,
    SettlementDocumentTypesQueryVariables
>;
export const SignInCaptchaRequirementDocument = new TypedDocumentString(`
    query SignInCaptchaRequirement($login: String!) {
  signInCaptchaRequirement(login: $login) {
    required
    siteKey
    scriptUrl
    widgetGlobal
  }
}
    `) as unknown as TypedDocumentString<
    SignInCaptchaRequirementQuery,
    SignInCaptchaRequirementQueryVariables
>;
export const SiteDefaultLanguageDocument = new TypedDocumentString(`
    query SiteDefaultLanguage {
  siteDefaultLanguage
}
    `) as unknown as TypedDocumentString<
    SiteDefaultLanguageQuery,
    SiteDefaultLanguageQueryVariables
>;
export const SalesSliceRulesDocument = new TypedDocumentString(`
    query SalesSliceRules($setId: ID!) {
  salesSliceRules(setId: $setId) {
    ...SalesSliceRuleFields
  }
}
    fragment SalesSliceRuleFields on SalesSliceRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}`) as unknown as TypedDocumentString<SalesSliceRulesQuery, SalesSliceRulesQueryVariables>;
export const SalesSliceRuleDatesDocument = new TypedDocumentString(`
    query SalesSliceRuleDates($setId: ID!) {
  salesSliceRuleDates(setId: $setId) {
    earliestStart
    defaultStart
  }
}
    `) as unknown as TypedDocumentString<
    SalesSliceRuleDatesQuery,
    SalesSliceRuleDatesQueryVariables
>;
export const PreviewSalesSliceRulesDocument = new TypedDocumentString(`
    query PreviewSalesSliceRules($setId: ID!, $rules: [TerritoryProductRuleInput!]!, $validFrom: String) {
  previewSalesSliceRules(setId: $setId, rules: $rules, validFrom: $validFrom) {
    matchedProducts
    productsCap
  }
}
    `) as unknown as TypedDocumentString<
    PreviewSalesSliceRulesQuery,
    PreviewSalesSliceRulesQueryVariables
>;
export const PreviewSalesSliceProductListDocument = new TypedDocumentString(`
    query PreviewSalesSliceProductList($setId: ID!, $rules: [TerritoryProductRuleInput!]!, $validFrom: String, $search: String, $skip: Int, $take: Int) {
  previewSalesSliceProductList(
    setId: $setId
    rules: $rules
    validFrom: $validFrom
    search: $search
    skip: $skip
    take: $take
  ) {
    totalItems
    items {
      id
      name
      code
      brandName
    }
  }
}
    `) as unknown as TypedDocumentString<
    PreviewSalesSliceProductListQuery,
    PreviewSalesSliceProductListQueryVariables
>;
export const SalesSliceProductsDocument = new TypedDocumentString(`
    query SalesSliceProducts($setId: ID!, $search: String, $skip: Int, $take: Int) {
  salesSliceProducts(setId: $setId, search: $search, skip: $skip, take: $take) {
    totalItems
    items {
      id
      name
      code
      brandName
    }
  }
}
    `) as unknown as TypedDocumentString<SalesSliceProductsQuery, SalesSliceProductsQueryVariables>;
export const SetSalesSliceRulesDocument = new TypedDocumentString(`
    mutation SetSalesSliceRules($setId: ID!, $rules: [TerritoryProductRuleInput!]!, $validFrom: String) {
  setSalesSliceRules(setId: $setId, rules: $rules, validFrom: $validFrom) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    SetSalesSliceRulesMutation,
    SetSalesSliceRulesMutationVariables
>;
export const SystemHealthChecklistDocument = new TypedDocumentString(`
    query SystemHealthChecklist {
  systemHealthChecklist {
    id
    label
    ok
    detail
  }
}
    `) as unknown as TypedDocumentString<
    SystemHealthChecklistQuery,
    SystemHealthChecklistQueryVariables
>;
export const TableViewsDocument = new TypedDocumentString(`
    query TableViews($pageKey: String!) {
  tableViews(pageKey: $pageKey) {
    ...SavedTableViewFields
  }
}
    fragment SavedTableViewFields on SavedTableView {
  id
  name
  filters
  visibleColumns
  scope
  isDefault
}`) as unknown as TypedDocumentString<TableViewsQuery, TableViewsQueryVariables>;
export const SaveTableViewDocument = new TypedDocumentString(`
    mutation SaveTableView($pageKey: String!, $name: String!, $filters: String!, $visibleColumns: [String!]!, $scope: SavedTableViewScope) {
  saveTableView(
    pageKey: $pageKey
    name: $name
    filters: $filters
    visibleColumns: $visibleColumns
    scope: $scope
  ) {
    ...SavedTableViewFields
  }
}
    fragment SavedTableViewFields on SavedTableView {
  id
  name
  filters
  visibleColumns
  scope
  isDefault
}`) as unknown as TypedDocumentString<SaveTableViewMutation, SaveTableViewMutationVariables>;
export const UpdateTableViewDocument = new TypedDocumentString(`
    mutation UpdateTableView($id: ID!, $name: String, $filters: String, $visibleColumns: [String!]) {
  updateTableView(
    id: $id
    name: $name
    filters: $filters
    visibleColumns: $visibleColumns
  ) {
    ...SavedTableViewFields
  }
}
    fragment SavedTableViewFields on SavedTableView {
  id
  name
  filters
  visibleColumns
  scope
  isDefault
}`) as unknown as TypedDocumentString<UpdateTableViewMutation, UpdateTableViewMutationVariables>;
export const SetTableViewDefaultDocument = new TypedDocumentString(`
    mutation SetTableViewDefault($id: ID!, $isDefault: Boolean!) {
  setTableViewDefault(id: $id, isDefault: $isDefault) {
    ...SavedTableViewFields
  }
}
    fragment SavedTableViewFields on SavedTableView {
  id
  name
  filters
  visibleColumns
  scope
  isDefault
}`) as unknown as TypedDocumentString<
    SetTableViewDefaultMutation,
    SetTableViewDefaultMutationVariables
>;
export const DeleteTableViewDocument = new TypedDocumentString(`
    mutation DeleteTableView($id: ID!) {
  deleteTableView(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteTableViewMutation, DeleteTableViewMutationVariables>;
export const DepartmentsDocument = new TypedDocumentString(`
    query Departments {
  departments {
    id
    erpId
    name
  }
}
    `) as unknown as TypedDocumentString<DepartmentsQuery, DepartmentsQueryVariables>;
export const PositionsDocument = new TypedDocumentString(`
    query Positions {
  positions {
    id
    erpId
    name
  }
}
    `) as unknown as TypedDocumentString<PositionsQuery, PositionsQueryVariables>;
export const TeamDirectoryDocument = new TypedDocumentString(`
    query TeamDirectory($options: TeamDirectoryListOptions) {
  teamDirectory(options: $options) {
    items {
      id
      erpId
      firstName
      lastName
      active
      roleCodes
      departmentId
      departmentName
      branchId
      position
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<TeamDirectoryQuery, TeamDirectoryQueryVariables>;
export const TeamDirectoryCountsDocument = new TypedDocumentString(`
    query TeamDirectoryCounts($all: TeamDirectoryListOptions, $active: TeamDirectoryListOptions, $inactive: TeamDirectoryListOptions, $unassigned: TeamDirectoryListOptions) {
  all: teamDirectory(options: $all) {
    totalItems
  }
  active: teamDirectory(options: $active) {
    totalItems
  }
  inactive: teamDirectory(options: $inactive) {
    totalItems
  }
  unassigned: teamDirectory(options: $unassigned) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TeamDirectoryCountsQuery,
    TeamDirectoryCountsQueryVariables
>;
export const TerritoriesPageDocument = new TypedDocumentString(`
    query TerritoriesPage($options: TerritoryListOptions) {
  territories(options: $options) {
    items {
      ...TerritoryFields
    }
    totalItems
  }
}
    fragment TerritoryFields on Territory {
  id
  uuid
  name
  type
  departmentErpId
  channelId
  channelName
  status
  headAdministratorId
  headName
  currentAssigneeId
  currentAssigneeName
  currentMemberCount
  canEdit
}`) as unknown as TypedDocumentString<TerritoriesPageQuery, TerritoriesPageQueryVariables>;
export const TerritoryFilterPeopleDocument = new TypedDocumentString(`
    query TerritoryFilterPeople {
  territoryFilterPeople {
    heads {
      id
      name
    }
    assignees {
      id
      name
    }
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryFilterPeopleQuery,
    TerritoryFilterPeopleQueryVariables
>;
export const TerritoryCardDocument = new TypedDocumentString(`
    query TerritoryCard($id: ID!) {
  territory(id: $id) {
    ...TerritoryFields
  }
}
    fragment TerritoryFields on Territory {
  id
  uuid
  name
  type
  departmentErpId
  channelId
  channelName
  status
  headAdministratorId
  headName
  currentAssigneeId
  currentAssigneeName
  currentMemberCount
  canEdit
}`) as unknown as TypedDocumentString<TerritoryCardQuery, TerritoryCardQueryVariables>;
export const TerritoryMembersPageDocument = new TypedDocumentString(`
    query TerritoryMembersPage($territoryId: ID!, $options: TerritoryMemberListOptions) {
  territoryMembers(territoryId: $territoryId, options: $options) {
    items {
      id
      counterpartyId
      counterpartyErpId
      counterpartyName
      validFrom
      validTo
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryMembersPageQuery,
    TerritoryMembersPageQueryVariables
>;
export const TerritoryJournalDocument = new TypedDocumentString(`
    query TerritoryJournal($territoryId: ID!, $filter: ChangeJournalFilter, $skip: Int, $take: Int) {
  territoryJournal(
    territoryId: $territoryId
    filter: $filter
    skip: $skip
    take: $take
  ) {
    items {
      ...ChangeJournalEntryFields
    }
    totalItems
  }
}
    fragment ChangeJournalEntryFields on ChangeJournalEntry {
  id
  occurredAt
  actorType
  userId
  administratorId
  source
  entityType
  entityId
  action
  changes
}`) as unknown as TypedDocumentString<TerritoryJournalQuery, TerritoryJournalQueryVariables>;
export const TerritoryAssigneeHistoryDocument = new TypedDocumentString(`
    query TerritoryAssigneeHistory($territoryId: ID!) {
  territoryAssignees(territoryId: $territoryId) {
    id
    administratorId
    administratorName
    validFrom
    validTo
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryAssigneeHistoryQuery,
    TerritoryAssigneeHistoryQueryVariables
>;
export const CreateTerritoryDocument = new TypedDocumentString(`
    mutation CreateTerritory($input: CreateTerritoryInput!) {
  createTerritory(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreateTerritoryMutation, CreateTerritoryMutationVariables>;
export const AddTerritoryMembersDocument = new TypedDocumentString(`
    mutation AddTerritoryMembers($territoryId: ID!, $counterpartyIds: [ID!]!) {
  addTerritoryMembers(
    territoryId: $territoryId
    counterpartyIds: $counterpartyIds
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    AddTerritoryMembersMutation,
    AddTerritoryMembersMutationVariables
>;
export const SetTerritoryAssigneeDocument = new TypedDocumentString(`
    mutation SetTerritoryAssignee($territoryId: ID!, $administratorId: ID!) {
  setTerritoryAssignee(
    territoryId: $territoryId
    administratorId: $administratorId
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    SetTerritoryAssigneeMutation,
    SetTerritoryAssigneeMutationVariables
>;
export const TerritoryFillPreviewDocument = new TypedDocumentString(`
    query TerritoryFillPreview($territoryId: ID!, $criteria: TerritoryFillCriteriaInput, $take: Int, $skip: Int) {
  previewTerritoryFill(
    territoryId: $territoryId
    criteria: $criteria
    take: $take
    skip: $skip
  ) {
    effectiveDate
    totalMatching
    addableCount
    fillCeiling
    takenCount
    conflictCount
    conflicts {
      id
      name
      otherTerritoryName
      otherTerritories
      products
    }
    items {
      id
      erpId
      name
      takenInChannel
      productConflict
    }
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryFillPreviewQuery,
    TerritoryFillPreviewQueryVariables
>;
export const FillTerritoryFromFiltersDocument = new TypedDocumentString(`
    mutation FillTerritoryFromFilters($territoryId: ID!, $criteria: TerritoryFillCriteriaInput, $expectedCount: Int!) {
  fillTerritoryFromFilters(
    territoryId: $territoryId
    criteria: $criteria
    expectedCount: $expectedCount
  )
}
    `) as unknown as TypedDocumentString<
    FillTerritoryFromFiltersMutation,
    FillTerritoryFromFiltersMutationVariables
>;
export const SetTerritoryHeadDocument = new TypedDocumentString(`
    mutation SetTerritoryHead($territoryId: ID!, $administratorId: ID!) {
  setTerritoryHead(territoryId: $territoryId, administratorId: $administratorId) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    SetTerritoryHeadMutation,
    SetTerritoryHeadMutationVariables
>;
export const RenameTerritoryDocument = new TypedDocumentString(`
    mutation RenameTerritory($territoryId: ID!, $name: String!) {
  renameTerritory(territoryId: $territoryId, name: $name) {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<RenameTerritoryMutation, RenameTerritoryMutationVariables>;
export const CloseTerritoryDocument = new TypedDocumentString(`
    mutation CloseTerritory($territoryId: ID!) {
  closeTerritory(territoryId: $territoryId) {
    id
    status
  }
}
    `) as unknown as TypedDocumentString<CloseTerritoryMutation, CloseTerritoryMutationVariables>;
export const DeleteTerritoryDocument = new TypedDocumentString(`
    mutation DeleteTerritory($territoryId: ID!) {
  deleteTerritory(territoryId: $territoryId)
}
    `) as unknown as TypedDocumentString<DeleteTerritoryMutation, DeleteTerritoryMutationVariables>;
export const TerritoryAssigneeCandidatesDocument = new TypedDocumentString(`
    query TerritoryAssigneeCandidates {
  territoryAssigneeCandidates {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryAssigneeCandidatesQuery,
    TerritoryAssigneeCandidatesQueryVariables
>;
export const TerritoryHeadCandidatesDocument = new TypedDocumentString(`
    query TerritoryHeadCandidates {
  territoryHeadCandidates {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryHeadCandidatesQuery,
    TerritoryHeadCandidatesQueryVariables
>;
export const TerritoryControlsDocument = new TypedDocumentString(`
    query TerritoryControls {
  territoryControls {
    groupErpId
    groupName
    channelId
    channelName
  }
}
    `) as unknown as TypedDocumentString<TerritoryControlsQuery, TerritoryControlsQueryVariables>;
export const CounterpartyGroupsDocument = new TypedDocumentString(`
    query CounterpartyGroups {
  counterpartyGroups {
    erpId
    name
    path
    counterparties
  }
}
    `) as unknown as TypedDocumentString<CounterpartyGroupsQuery, CounterpartyGroupsQueryVariables>;
export const SetTerritoryControlDocument = new TypedDocumentString(`
    mutation SetTerritoryControl($groupErpId: String!, $channelId: ID!, $controlled: Boolean!) {
  setTerritoryControl(
    groupErpId: $groupErpId
    channelId: $channelId
    controlled: $controlled
  )
}
    `) as unknown as TypedDocumentString<
    SetTerritoryControlMutation,
    SetTerritoryControlMutationVariables
>;
export const TerritoryCoverageDocument = new TypedDocumentString(`
    query TerritoryCoverage {
  territoryCoverage {
    groupErpId
    groupName
    channelId
    channelName
    total
    withTerritory
    withoutTerritory
  }
}
    `) as unknown as TypedDocumentString<TerritoryCoverageQuery, TerritoryCoverageQueryVariables>;
export const CounterpartiesWithoutTerritoryDocument = new TypedDocumentString(`
    query CounterpartiesWithoutTerritory($channelId: ID!, $options: UnassignedCounterpartyListOptions) {
  counterpartiesWithoutTerritory(channelId: $channelId, options: $options) {
    items {
      id
      erpId
      name
      groupErpId
      groupName
      daysWithout
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    CounterpartiesWithoutTerritoryQuery,
    CounterpartiesWithoutTerritoryQueryVariables
>;
export const TerritoryProductRulesDocument = new TypedDocumentString(`
    query TerritoryProductRules($territoryId: ID!, $includeClosed: Boolean) {
  territoryProductRules(territoryId: $territoryId, includeClosed: $includeClosed) {
    ...TerritoryProductRuleFields
  }
}
    fragment TerritoryProductRuleFields on TerritoryProductRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}`) as unknown as TypedDocumentString<
    TerritoryProductRulesQuery,
    TerritoryProductRulesQueryVariables
>;
export const PreviewTerritoryProductRulesDocument = new TypedDocumentString(`
    query PreviewTerritoryProductRules($territoryId: ID!, $rules: [TerritoryProductRuleInput!]!) {
  previewTerritoryProductRules(territoryId: $territoryId, rules: $rules) {
    effectiveProducts
    pairs
    productsLimit
    pairsLimit
    overProductsLimit
    overPairsLimit
    conflictCount
    conflicts {
      ...TerritoryProductConflictFields
    }
  }
}
    fragment TerritoryProductConflictFields on TerritoryProductConflict {
  counterpartyId
  counterpartyErpId
  otherTerritoryId
  otherTerritoryName
  products
  from
  to
}`) as unknown as TypedDocumentString<
    PreviewTerritoryProductRulesQuery,
    PreviewTerritoryProductRulesQueryVariables
>;
export const SetTerritoryProductRulesDocument = new TypedDocumentString(`
    mutation SetTerritoryProductRules($territoryId: ID!, $rules: [TerritoryProductRuleInput!]!) {
  setTerritoryProductRules(territoryId: $territoryId, rules: $rules) {
    ...TerritoryProductRuleFields
  }
}
    fragment TerritoryProductRuleFields on TerritoryProductRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}`) as unknown as TypedDocumentString<
    SetTerritoryProductRulesMutation,
    SetTerritoryProductRulesMutationVariables
>;
export const TerritoryRangeCollectionsDocument = new TypedDocumentString(`
    query TerritoryRangeCollections($options: CollectionListOptions) {
  collections(options: $options) {
    items {
      id
      name
      breadcrumbs {
        id
        name
      }
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryRangeCollectionsQuery,
    TerritoryRangeCollectionsQueryVariables
>;
export const TerritoryRangeFacetNamesDocument = new TypedDocumentString(`
    query TerritoryRangeFacetNames($options: FacetListOptions) {
  facets(options: $options) {
    items {
      id
      name
    }
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryRangeFacetNamesQuery,
    TerritoryRangeFacetNamesQueryVariables
>;
export const TerritoryRangeFacetValuesDocument = new TypedDocumentString(`
    query TerritoryRangeFacetValues($options: FacetValueListOptions) {
  facetValues(options: $options) {
    items {
      id
      name
      facet {
        id
        name
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryRangeFacetValuesQuery,
    TerritoryRangeFacetValuesQueryVariables
>;
export const TerritoryRangeProductsDocument = new TypedDocumentString(`
    query TerritoryRangeProducts($options: ProductListOptions) {
  products(options: $options) {
    items {
      id
      name
      customFields {
        externalId
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryRangeProductsQuery,
    TerritoryRangeProductsQueryVariables
>;
export const TerritoryRangeBrandsDocument = new TypedDocumentString(`
    query TerritoryRangeBrands($search: String, $ids: [ID!], $take: Int) {
  manufacturers(search: $search, ids: $ids, take: $take) {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryRangeBrandsQuery,
    TerritoryRangeBrandsQueryVariables
>;
export const PreviewTerritoryProductListDocument = new TypedDocumentString(`
    query PreviewTerritoryProductList($territoryId: ID!, $rules: [TerritoryProductRuleInput!]!, $search: String, $skip: Int, $take: Int) {
  previewTerritoryProductList(
    territoryId: $territoryId
    rules: $rules
    search: $search
    skip: $skip
    take: $take
  ) {
    items {
      id
      name
      code
      brandName
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    PreviewTerritoryProductListQuery,
    PreviewTerritoryProductListQueryVariables
>;
export const CharacteristicFilterKeysDocument = new TypedDocumentString(`
    query CharacteristicFilterKeys {
  characteristicFilterKeys {
    key
    kind
    count
    min
    max
    sampleValues
  }
}
    `) as unknown as TypedDocumentString<
    CharacteristicFilterKeysQuery,
    CharacteristicFilterKeysQueryVariables
>;
export const ProductControlRulesDocument = new TypedDocumentString(`
    query ProductControlRules($channelId: ID!, $includeClosed: Boolean) {
  productControlRules(channelId: $channelId, includeClosed: $includeClosed) {
    ...ProductControlRuleFields
  }
}
    fragment ProductControlRuleFields on ProductControlRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}`) as unknown as TypedDocumentString<ProductControlRulesQuery, ProductControlRulesQueryVariables>;
export const PreviewProductControlRulesDocument = new TypedDocumentString(`
    query PreviewProductControlRules($channelId: ID!, $rules: [TerritoryProductRuleInput!]!, $validFrom: String) {
  previewProductControlRules(
    channelId: $channelId
    rules: $rules
    validFrom: $validFrom
  ) {
    effectiveProducts
    productsLimit
    overProductsLimit
    uncoveredPairs
  }
}
    `) as unknown as TypedDocumentString<
    PreviewProductControlRulesQuery,
    PreviewProductControlRulesQueryVariables
>;
export const SetProductControlRulesDocument = new TypedDocumentString(`
    mutation SetProductControlRules($channelId: ID!, $rules: [TerritoryProductRuleInput!]!, $validFrom: String) {
  setProductControlRules(
    channelId: $channelId
    rules: $rules
    validFrom: $validFrom
  ) {
    ...ProductControlRuleFields
  }
}
    fragment ProductControlRuleFields on ProductControlRule {
  id
  exclude
  validFrom
  validTo
  filter {
    collectionIds
    manufacturerIds
    properties
    namePart
    characteristics {
      key
      kind
      contains
      min
      max
      value
    }
    productIds
  }
}`) as unknown as TypedDocumentString<
    SetProductControlRulesMutation,
    SetProductControlRulesMutationVariables
>;
export const PreviewProductControlListDocument = new TypedDocumentString(`
    query PreviewProductControlList($channelId: ID!, $rules: [TerritoryProductRuleInput!]!, $validFrom: String, $search: String, $skip: Int, $take: Int) {
  previewProductControlList(
    channelId: $channelId
    rules: $rules
    validFrom: $validFrom
    search: $search
    skip: $skip
    take: $take
  ) {
    items {
      id
      name
      code
      brandName
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    PreviewProductControlListQuery,
    PreviewProductControlListQueryVariables
>;
export const ProductControlSummaryDocument = new TypedDocumentString(`
    query ProductControlSummary {
  productControlSummary {
    controlledProducts
    controlledCustomers
    uncoveredPairs
    customersWithUncovered
  }
}
    `) as unknown as TypedDocumentString<
    ProductControlSummaryQuery,
    ProductControlSummaryQueryVariables
>;
export const ProductUncoveredCustomersDocument = new TypedDocumentString(`
    query ProductUncoveredCustomers($options: ProductUncoveredListOptions) {
  productUncoveredCustomers(options: $options) {
    items {
      counterpartyId
      counterpartyName
      channelId
      channelName
      uncoveredProducts
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    ProductUncoveredCustomersQuery,
    ProductUncoveredCustomersQueryVariables
>;
export const ProductUncoveredProductsDocument = new TypedDocumentString(`
    query ProductUncoveredProducts($counterpartyId: ID!, $channelId: ID!, $search: String, $skip: Int, $take: Int) {
  productUncoveredProducts(
    counterpartyId: $counterpartyId
    channelId: $channelId
    search: $search
    skip: $skip
    take: $take
  ) {
    items {
      id
      name
      code
      brandName
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    ProductUncoveredProductsQuery,
    ProductUncoveredProductsQueryVariables
>;
export const TerritoryProductCoverageDocument = new TypedDocumentString(`
    query TerritoryProductCoverage {
  territoryProductCoverage {
    productTerritories
    openOverlap
    openLost
    openOverLimit
    openGain
    controlledCounterparties
    activeProducts
    pairs
    pairsWithOneTerritory
    pairsWithoutTerritory
    coverageShare
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryProductCoverageQuery,
    TerritoryProductCoverageQueryVariables
>;
export const TerritoryProductViolationsDocument = new TypedDocumentString(`
    query TerritoryProductViolations($options: TerritoryProductViolationListOptions) {
  territoryProductViolations(options: $options) {
    items {
      id
      type
      status
      territoryId
      territoryName
      otherTerritoryId
      otherTerritoryName
      counterpartyId
      counterpartyErpId
      counterpartyName
      productCount
      detectedAt
      resolvedAt
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryProductViolationsQuery,
    TerritoryProductViolationsQueryVariables
>;
export const RecheckTerritoryProductCoverageDocument = new TypedDocumentString(`
    mutation RecheckTerritoryProductCoverage($territoryId: ID!) {
  recheckTerritoryProductCoverage(territoryId: $territoryId) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    RecheckTerritoryProductCoverageMutation,
    RecheckTerritoryProductCoverageMutationVariables
>;
export const ProductControlRefreshStatesDocument = new TypedDocumentString(`
    query ProductControlRefreshStates {
  productControlRefreshStates {
    channelId
    channelName
    status
    checkedAt
    changedAt
    changedProducts
  }
}
    `) as unknown as TypedDocumentString<
    ProductControlRefreshStatesQuery,
    ProductControlRefreshStatesQueryVariables
>;
export const TerritoryProductSizeDocument = new TypedDocumentString(`
    query TerritoryProductSize {
  territoryProductSize {
    totalRows
    countedPairs
    largestPairs
    pairsLimit
    largestTerritoryId
    largestTerritoryName
    measuredAt
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryProductSizeQuery,
    TerritoryProductSizeQueryVariables
>;
export const TerritoryRangeGainDocument = new TypedDocumentString(`
    query TerritoryRangeGain($territoryId: ID!, $search: String, $skip: Int, $take: Int) {
  territoryRangeGain(
    territoryId: $territoryId
    search: $search
    skip: $skip
    take: $take
  ) {
    effectiveDate
    productCount
    confirmation
    conflictCount
    conflicts {
      counterpartyId
      counterpartyErpId
      otherTerritoryId
      otherTerritoryName
      products
      from
      to
    }
    overProductsLimit
    overPairsLimit
    items {
      id
      name
      code
      brandName
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<TerritoryRangeGainQuery, TerritoryRangeGainQueryVariables>;
export const ApplyTerritoryRangeGainDocument = new TypedDocumentString(`
    mutation ApplyTerritoryRangeGain($territoryId: ID!, $effectiveDate: String!, $confirmation: String!) {
  applyTerritoryRangeGain(
    territoryId: $territoryId
    effectiveDate: $effectiveDate
    confirmation: $confirmation
  ) {
    effectiveDate
    productCount
  }
}
    `) as unknown as TypedDocumentString<
    ApplyTerritoryRangeGainMutation,
    ApplyTerritoryRangeGainMutationVariables
>;
export const TerritoryTransfersPageDocument = new TypedDocumentString(`
    query TerritoryTransfersPage($territoryId: ID!, $options: TerritoryTransferListOptions) {
  territoryTransferRequests(territoryId: $territoryId, options: $options) {
    items {
      ...TerritoryTransferFields
    }
    totalItems
  }
}
    fragment TerritoryTransferFields on TerritoryTransferRequest {
  id
  number
  kind
  productCount
  fromTerritoryId
  fromTerritoryName
  toTerritoryId
  toTerritoryName
  counterpartyCount
  reason
  effectiveDate
  status
  statusReason
  approvalUrl
  receivingHeadAdministratorId
  createdAt
}`) as unknown as TypedDocumentString<
    TerritoryTransfersPageQuery,
    TerritoryTransfersPageQueryVariables
>;
export const TerritoryTransferPreviewDocument = new TypedDocumentString(`
    query TerritoryTransferPreview($fromTerritoryId: ID!, $toTerritoryId: ID!) {
  territoryTransferPreview(
    fromTerritoryId: $fromTerritoryId
    toTerritoryId: $toTerritoryId
  ) {
    effectiveDate
    receivingHeadAdministratorId
    receivingHeadName
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryTransferPreviewQuery,
    TerritoryTransferPreviewQueryVariables
>;
export const CreateTerritoryTransferRequestDocument = new TypedDocumentString(`
    mutation CreateTerritoryTransferRequest($input: CreateTerritoryTransferInput!) {
  createTerritoryTransferRequest(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    CreateTerritoryTransferRequestMutation,
    CreateTerritoryTransferRequestMutationVariables
>;
export const SubmitTerritoryTransferRequestDocument = new TypedDocumentString(`
    mutation SubmitTerritoryTransferRequest($id: ID!) {
  submitTerritoryTransferRequest(id: $id) {
    ...TerritoryTransferFields
  }
}
    fragment TerritoryTransferFields on TerritoryTransferRequest {
  id
  number
  kind
  productCount
  fromTerritoryId
  fromTerritoryName
  toTerritoryId
  toTerritoryName
  counterpartyCount
  reason
  effectiveDate
  status
  statusReason
  approvalUrl
  receivingHeadAdministratorId
  createdAt
}`) as unknown as TypedDocumentString<
    SubmitTerritoryTransferRequestMutation,
    SubmitTerritoryTransferRequestMutationVariables
>;
export const CancelTerritoryTransferRequestDocument = new TypedDocumentString(`
    mutation CancelTerritoryTransferRequest($id: ID!) {
  cancelTerritoryTransferRequest(id: $id) {
    id
    status
  }
}
    `) as unknown as TypedDocumentString<
    CancelTerritoryTransferRequestMutation,
    CancelTerritoryTransferRequestMutationVariables
>;
export const TerritoryTransferTargetsDocument = new TypedDocumentString(`
    query TerritoryTransferTargets($channelId: ID!, $options: TerritoryTransferTargetOptions) {
  territoryTransferTargets(channelId: $channelId, options: $options) {
    items {
      id
      name
      departmentName
      headAdministratorId
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryTransferTargetsQuery,
    TerritoryTransferTargetsQueryVariables
>;
export const TerritoryProductTransferPreviewDocument = new TypedDocumentString(`
    query TerritoryProductTransferPreview($input: TerritoryProductTransferInput!) {
  territoryProductTransferPreview(input: $input) {
    effectiveDate
    receivingHeadAdministratorId
    receivingHeadName
    productCount
    products {
      id
      name
    }
    customers {
      fallbackCount
      fallbackWithoutPrimary
      fallback {
        counterpartyId
        name
        hasPrimary
      }
      movingCount
      gainingCount
    }
    blockers {
      code
      count
    }
    conflicts {
      counterpartyId
      counterpartyErpId
      otherTerritoryId
      otherTerritoryName
      products
      from
      to
    }
  }
}
    `) as unknown as TypedDocumentString<
    TerritoryProductTransferPreviewQuery,
    TerritoryProductTransferPreviewQueryVariables
>;
export const CreateTerritoryProductTransferRequestDocument = new TypedDocumentString(`
    mutation CreateTerritoryProductTransferRequest($input: CreateTerritoryProductTransferInput!) {
  createTerritoryProductTransferRequest(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    CreateTerritoryProductTransferRequestMutation,
    CreateTerritoryProductTransferRequestMutationVariables
>;
export const TwoFactorStatusDocument = new TypedDocumentString(`
    query TwoFactorStatus {
  twoFactorStatus {
    required
    enrolled
    activatedAt
    pendingEnrolment
  }
}
    `) as unknown as TypedDocumentString<TwoFactorStatusQuery, TwoFactorStatusQueryVariables>;
export const StartTwoFactorSignInDocument = new TypedDocumentString(`
    mutation StartTwoFactorSignIn($username: String!, $password: String!) {
  startTwoFactorSignIn(username: $username, password: $password) {
    __typename
    ... on TwoFactorChallenge {
      stage
      challenge
    }
    ... on TwoFactorError {
      failure
    }
  }
}
    `) as unknown as TypedDocumentString<
    StartTwoFactorSignInMutation,
    StartTwoFactorSignInMutationVariables
>;
export const AuthenticateTwoFactorDocument = new TypedDocumentString(`
    mutation AuthenticateTwoFactor($challenge: String!, $code: String!, $rememberMe: Boolean) {
  authenticate(
    input: {twoFactor: {challenge: $challenge, code: $code}}
    rememberMe: $rememberMe
  ) {
    __typename
    ... on InvalidCredentialsError {
      authenticationError
    }
  }
}
    `) as unknown as TypedDocumentString<
    AuthenticateTwoFactorMutation,
    AuthenticateTwoFactorMutationVariables
>;
export const StartTwoFactorEnrolmentDocument = new TypedDocumentString(`
    mutation StartTwoFactorEnrolment($challenge: String, $password: String, $currentCode: String) {
  startTwoFactorEnrolment(
    challenge: $challenge
    password: $password
    currentCode: $currentCode
  ) {
    __typename
    ... on TwoFactorEnrolment {
      otpauthUri
      secret
      expiresAt
    }
    ... on TwoFactorError {
      failure
    }
  }
}
    `) as unknown as TypedDocumentString<
    StartTwoFactorEnrolmentMutation,
    StartTwoFactorEnrolmentMutationVariables
>;
export const ConfirmTwoFactorEnrolmentDocument = new TypedDocumentString(`
    mutation ConfirmTwoFactorEnrolment($code: String!) {
  confirmTwoFactorEnrolment(code: $code) {
    __typename
    ... on TwoFactorStatus {
      required
      enrolled
      activatedAt
      pendingEnrolment
    }
    ... on TwoFactorError {
      failure
    }
  }
}
    `) as unknown as TypedDocumentString<
    ConfirmTwoFactorEnrolmentMutation,
    ConfirmTwoFactorEnrolmentMutationVariables
>;
export const RequestTwoFactorRecoveryDocument = new TypedDocumentString(`
    mutation RequestTwoFactorRecovery($challenge: String!) {
  requestTwoFactorRecovery(challenge: $challenge) {
    __typename
    ... on TwoFactorRecoveryRequested {
      maskedEmailAddress
    }
    ... on TwoFactorError {
      failure
    }
  }
}
    `) as unknown as TypedDocumentString<
    RequestTwoFactorRecoveryMutation,
    RequestTwoFactorRecoveryMutationVariables
>;
export const CompleteTwoFactorRecoveryDocument = new TypedDocumentString(`
    mutation CompleteTwoFactorRecovery($token: String!, $password: String!) {
  completeTwoFactorRecovery(token: $token, password: $password) {
    __typename
    ... on TwoFactorError {
      failure
    }
  }
}
    `) as unknown as TypedDocumentString<
    CompleteTwoFactorRecoveryMutation,
    CompleteTwoFactorRecoveryMutationVariables
>;
export const PortalUsersDocument = new TypedDocumentString(`
    query PortalUsers($options: AdministratorListOptions, $statuses: [PortalUserStatus!], $excludeStatuses: [PortalUserStatus!], $departmentIds: [String!], $excludeDepartmentIds: [String!], $branchIds: [String!], $excludeBranchIds: [String!]) {
  portalUsers(
    statuses: $statuses
    excludeStatuses: $excludeStatuses
    departmentIds: $departmentIds
    excludeDepartmentIds: $excludeDepartmentIds
    branchIds: $branchIds
    excludeBranchIds: $excludeBranchIds
    options: $options
  ) {
    items {
      id
      firstName
      lastName
      emailAddress
      isActive
      customFields {
        departmentId
      }
      roleCodes
      positionName
      roleSuggestion {
        ...PositionRoleSuggestionFields
      }
    }
    totalItems
  }
}
    fragment PositionRoleSuggestionFields on PositionRoleSuggestion {
  status
  roleCode
  positionName
  rules {
    id
    kind
    positionErpId
    keyword
    roleCode
    priority
  }
}`) as unknown as TypedDocumentString<PortalUsersQuery, PortalUsersQueryVariables>;
export const SetAdministratorActiveDocument = new TypedDocumentString(`
    mutation SetAdministratorActive($id: ID!, $isActive: Boolean!) {
  setAdministratorActive(administratorId: $id, isActive: $isActive)
}
    `) as unknown as TypedDocumentString<
    SetAdministratorActiveMutation,
    SetAdministratorActiveMutationVariables
>;
export const AssignableAdministratorRolesDocument = new TypedDocumentString(`
    query AssignableAdministratorRoles {
  assignableAdministratorRoles {
    id
    code
    description
  }
}
    `) as unknown as TypedDocumentString<
    AssignableAdministratorRolesQuery,
    AssignableAdministratorRolesQueryVariables
>;
export const SetAdministratorRolesDocument = new TypedDocumentString(`
    mutation SetAdministratorRoles($id: ID!, $roleIds: [ID!]!) {
  setAdministratorRoles(administratorId: $id, roleIds: $roleIds) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    SetAdministratorRolesMutation,
    SetAdministratorRolesMutationVariables
>;
export const ResendAdministratorPasswordResetDocument = new TypedDocumentString(`
    mutation ResendAdministratorPasswordReset($id: ID!) {
  resendAdministratorPasswordReset(administratorId: $id)
}
    `) as unknown as TypedDocumentString<
    ResendAdministratorPasswordResetMutation,
    ResendAdministratorPasswordResetMutationVariables
>;
export const PendingErpUsersPageDocument = new TypedDocumentString(`
    query PendingErpUsersPage($options: ErpUserListOptions, $departmentIds: [String!], $excludeDepartmentIds: [String!]) {
  pendingErpUsers(
    departmentIds: $departmentIds
    excludeDepartmentIds: $excludeDepartmentIds
    options: $options
  ) {
    items {
      id
      erpId
      fullName
      email
      departmentId
      positionErpId
      position
      roleSuggestion {
        ...PositionRoleSuggestionFields
      }
    }
    totalItems
  }
}
    fragment PositionRoleSuggestionFields on PositionRoleSuggestion {
  status
  roleCode
  positionName
  rules {
    id
    kind
    positionErpId
    keyword
    roleCode
    priority
  }
}`) as unknown as TypedDocumentString<PendingErpUsersPageQuery, PendingErpUsersPageQueryVariables>;
export const CreateAdministratorFromErpUserDocument = new TypedDocumentString(`
    mutation CreateAdministratorFromErpUser($erpId: String!) {
  createAdministratorFromErpUser(erpId: $erpId) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    CreateAdministratorFromErpUserMutation,
    CreateAdministratorFromErpUserMutationVariables
>;
export const PortalUserCountsDocument = new TypedDocumentString(`
    query PortalUserCounts {
  users: portalUsers(options: {take: 0}) {
    totalItems
  }
  pending: pendingErpUsers(options: {take: 0}) {
    totalItems
  }
}
    `) as unknown as TypedDocumentString<PortalUserCountsQuery, PortalUserCountsQueryVariables>;
export const ResetAdministratorPasswordDocument = new TypedDocumentString(`
    mutation ResetAdministratorPassword($token: String!, $password: String!) {
  resetAdministratorPassword(token: $token, password: $password) {
    success
    reason
  }
}
    `) as unknown as TypedDocumentString<
    ResetAdministratorPasswordMutation,
    ResetAdministratorPasswordMutationVariables
>;
export const AdministratorForPasswordResetTokenDocument = new TypedDocumentString(`
    query AdministratorForPasswordResetToken($token: String!) {
  administratorForPasswordResetToken(token: $token) {
    firstName
    lastName
    emailAddress
  }
}
    `) as unknown as TypedDocumentString<
    AdministratorForPasswordResetTokenQuery,
    AdministratorForPasswordResetTokenQueryVariables
>;
export const VisibilityGrantsDocument = new TypedDocumentString(`
    query VisibilityGrants($statuses: [String!], $excludeStatuses: [String!], $granteeIds: [ID!], $excludeGranteeIds: [ID!], $managerIds: [ID!], $excludeManagerIds: [ID!], $search: String, $take: Int, $skip: Int) {
  visibilityGrants(
    statuses: $statuses
    excludeStatuses: $excludeStatuses
    granteeIds: $granteeIds
    excludeGranteeIds: $excludeGranteeIds
    managerIds: $managerIds
    excludeManagerIds: $excludeManagerIds
    search: $search
    take: $take
    skip: $skip
  ) {
    totalItems
    items {
      ...VisibilityGrantFields
    }
  }
}
    fragment VisibilityGrantFields on VisibilityGrant {
  id
  granteeAdministratorId
  granteeName
  managerAdministratorId
  managerName
  validFrom
  validTo
  reason
  grantedByName
  revokedAt
  createdAt
  status
}`) as unknown as TypedDocumentString<VisibilityGrantsQuery, VisibilityGrantsQueryVariables>;
export const VisibilityGrantPickersDocument = new TypedDocumentString(`
    query VisibilityGrantPickers {
  visibilityGrantCandidates {
    id
    firstName
    lastName
  }
}
    `) as unknown as TypedDocumentString<
    VisibilityGrantPickersQuery,
    VisibilityGrantPickersQueryVariables
>;
export const GrantManagerVisibilityDocument = new TypedDocumentString(`
    mutation GrantManagerVisibility($granteeAdministratorId: ID!, $managerAdministratorId: ID!, $validFrom: DateTime, $validTo: DateTime, $reason: String!) {
  grantManagerVisibility(
    granteeAdministratorId: $granteeAdministratorId
    managerAdministratorId: $managerAdministratorId
    validFrom: $validFrom
    validTo: $validTo
    reason: $reason
  ) {
    ...VisibilityGrantFields
  }
}
    fragment VisibilityGrantFields on VisibilityGrant {
  id
  granteeAdministratorId
  granteeName
  managerAdministratorId
  managerName
  validFrom
  validTo
  reason
  grantedByName
  revokedAt
  createdAt
  status
}`) as unknown as TypedDocumentString<
    GrantManagerVisibilityMutation,
    GrantManagerVisibilityMutationVariables
>;
export const RevokeVisibilityGrantDocument = new TypedDocumentString(`
    mutation RevokeVisibilityGrant($id: ID!, $reason: String) {
  revokeVisibilityGrant(id: $id, reason: $reason) {
    ...VisibilityGrantFields
  }
}
    fragment VisibilityGrantFields on VisibilityGrant {
  id
  granteeAdministratorId
  granteeName
  managerAdministratorId
  managerName
  validFrom
  validTo
  reason
  grantedByName
  revokedAt
  createdAt
  status
}`) as unknown as TypedDocumentString<
    RevokeVisibilityGrantMutation,
    RevokeVisibilityGrantMutationVariables
>;
export const UnsortedCounterpartiesDocument = new TypedDocumentString(`
    query UnsortedCounterparties($take: Int, $skip: Int, $search: String) {
  unsortedCounterparties(take: $take, skip: $skip, search: $search) {
    totalItems
    items {
      id
      shortName
      legalName
      inn
      assignedManagerId
      departmentId
    }
  }
}
    `) as unknown as TypedDocumentString<
    UnsortedCounterpartiesQuery,
    UnsortedCounterpartiesQueryVariables
>;
export const UnsortedAdministratorsDocument = new TypedDocumentString(`
    query UnsortedAdministrators($take: Int, $skip: Int) {
  unsortedAdministrators(take: $take, skip: $skip) {
    totalItems
    items {
      id
      firstName
      lastName
      emailAddress
      departmentId
      roleCodes
    }
  }
}
    `) as unknown as TypedDocumentString<
    UnsortedAdministratorsQuery,
    UnsortedAdministratorsQueryVariables
>;
