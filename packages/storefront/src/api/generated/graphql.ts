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

export type ActingSessionToken = {
    administratorId: Scalars['ID']['output'];
    administratorName: Scalars['String']['output'];
    counterpartyId: Scalars['ID']['output'];
    expiresAt: Scalars['DateTime']['output'];
    token: Scalars['String']['output'];
    tradingPointId?: Maybe<Scalars['ID']['output']>;
};

export type ActiveOrderResult = NoActiveOrderError | Order;

export type AddItemInput = {
    customFields?: InputMaybe<OrderLineCustomFieldsInput>;
    productVariantId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type AddPaymentToOrderResult =
    | CouponRemovedDuringCheckoutError
    | IneligiblePaymentMethodError
    | NoActiveOrderError
    | Order
    | OrderPaymentStateError
    | OrderStateTransitionError
    | PaymentDeclinedError
    | PaymentFailedError;

export type Address = Node & {
    city?: Maybe<Scalars['String']['output']>;
    company?: Maybe<Scalars['String']['output']>;
    country: Country;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    defaultBillingAddress?: Maybe<Scalars['Boolean']['output']>;
    defaultShippingAddress?: Maybe<Scalars['Boolean']['output']>;
    fullName?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    phoneNumber?: Maybe<Scalars['String']['output']>;
    postalCode?: Maybe<Scalars['String']['output']>;
    province?: Maybe<Scalars['String']['output']>;
    streetLine1: Scalars['String']['output'];
    streetLine2?: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

export type AddressSuggestion = {
    address: Scalars['String']['output'];
    latitude?: Maybe<Scalars['Float']['output']>;
    longitude?: Maybe<Scalars['Float']['output']>;
};

export type Adjustment = {
    adjustmentSource: Scalars['String']['output'];
    amount: Scalars['Money']['output'];
    data?: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    type: AdjustmentType;
};

export enum AdjustmentType {
    DistributedOrderPromotion = 'DISTRIBUTED_ORDER_PROMOTION',
    Other = 'OTHER',
    Promotion = 'PROMOTION',
}

/** Returned when attempting to set the Customer for an Order when already logged in. */
export type AlreadyLoggedInError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type ApplyCouponCodeResult =
    | CouponCodeExpiredError
    | CouponCodeInvalidError
    | CouponCodeLimitError
    | Order;

export type Asset = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    fileSize: Scalars['Int']['output'];
    focalPoint?: Maybe<Coordinate>;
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

export type AssetList = PaginatedList & {
    items: Array<Asset>;
    totalItems: Scalars['Int']['output'];
};

export type AssetTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export enum AssetType {
    Binary = 'BINARY',
    Image = 'IMAGE',
    Video = 'VIDEO',
}

export type AuthenticationInput = {
    native?: InputMaybe<NativeAuthInput>;
    twoFactor?: InputMaybe<TwoFactorAuthInput>;
};

export type AuthenticationMethod = Node & {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    strategy: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type AuthenticationResult = CurrentUser | InvalidCredentialsError | NotVerifiedError;

export type BooleanCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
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
    description?: Maybe<Array<LocalizedString>>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type Channel = Node & {
    availableCurrencyCodes: Array<CurrencyCode>;
    availableLanguageCodes?: Maybe<Array<LanguageCode>>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    /** @deprecated Use defaultCurrencyCode instead */
    currencyCode: CurrencyCode;
    customFields?: Maybe<Scalars['JSON']['output']>;
    defaultCurrencyCode: CurrencyCode;
    defaultLanguageCode: LanguageCode;
    defaultShippingZone?: Maybe<Zone>;
    defaultTaxZone?: Maybe<Zone>;
    id: Scalars['ID']['output'];
    /** Not yet used - will be implemented in a future release. */
    outOfStockThreshold?: Maybe<Scalars['Int']['output']>;
    pricesIncludeTax: Scalars['Boolean']['output'];
    seller?: Maybe<Seller>;
    token: Scalars['String']['output'];
    /** Not yet used - will be implemented in a future release. */
    trackInventory?: Maybe<Scalars['Boolean']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

/** Typed characteristic condition: text needs contains, number min and/or max, boolean value; exact values stay facetValueIds. */
export type CharacteristicFilterInput = {
    contains?: InputMaybe<Scalars['String']['input']>;
    key: Scalars['String']['input'];
    kind?: InputMaybe<CharacteristicFilterKind>;
    max?: InputMaybe<Scalars['Float']['input']>;
    min?: InputMaybe<Scalars['Float']['input']>;
    value?: InputMaybe<Scalars['Boolean']['input']>;
};

export enum CharacteristicFilterKind {
    Boolean = 'boolean',
    Exact = 'exact',
    Number = 'number',
    Text = 'text',
}

export enum CharacteristicKind {
    Boolean = 'boolean',
    Number = 'number',
    Reference = 'reference',
    Text = 'text',
}

export type CharacteristicKindFacet = {
    count: Scalars['Int']['output'];
    falseCount?: Maybe<Scalars['Int']['output']>;
    key: Scalars['String']['output'];
    kind: CharacteristicKind;
    max?: Maybe<Scalars['Float']['output']>;
    min?: Maybe<Scalars['Float']['output']>;
    trueCount?: Maybe<Scalars['Int']['output']>;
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
    children?: Maybe<Array<Collection>>;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<CollectionCustomFields>;
    description: Scalars['String']['output'];
    featuredAsset?: Maybe<Asset>;
    filters: Array<ConfigurableOperation>;
    id: Scalars['ID']['output'];
    languageCode?: Maybe<LanguageCode>;
    name: Scalars['String']['output'];
    parent?: Maybe<Collection>;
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
    visibilityOverride?: Maybe<Scalars['String']['output']>;
};

export type CollectionFilterParameter = {
    _and?: InputMaybe<Array<CollectionFilterParameter>>;
    _or?: InputMaybe<Array<CollectionFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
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

export type CompleteTwoFactorRecoveryResult = TwoFactorChallenge | TwoFactorError;

export type ConfigArg = {
    name: Scalars['String']['output'];
    value: Scalars['String']['output'];
};

export type ConfigArgDefinition = {
    defaultValue?: Maybe<Scalars['JSON']['output']>;
    description?: Maybe<Scalars['String']['output']>;
    label?: Maybe<Scalars['String']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    required: Scalars['Boolean']['output'];
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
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

export type ContactPerson = {
    email?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    isPrimary: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    phone?: Maybe<Scalars['String']['output']>;
};

export type Coordinate = {
    x: Scalars['Float']['output'];
    y: Scalars['Float']['output'];
};

export type Counterparty = {
    creditBalance: Scalars['Int']['output'];
    creditLimit: Scalars['Int']['output'];
    erpId: Scalars['String']['output'];
    fullName?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    inn?: Maybe<Scalars['String']['output']>;
    isActive: Scalars['Boolean']['output'];
    paymentDelayDays: Scalars['Int']['output'];
    priceType: Scalars['String']['output'];
    tradingPoints: Array<TradingPoint>;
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
        customFields?: Maybe<Scalars['JSON']['output']>;
        enabled: Scalars['Boolean']['output'];
        id: Scalars['ID']['output'];
        languageCode: LanguageCode;
        name: Scalars['String']['output'];
        parent?: Maybe<Region>;
        parentId?: Maybe<Scalars['ID']['output']>;
        translations: Array<RegionTranslation>;
        type: Scalars['String']['output'];
        updatedAt: Scalars['DateTime']['output'];
    };

export type CountryList = PaginatedList & {
    items: Array<Country>;
    totalItems: Scalars['Int']['output'];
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
 * Returned by `addPaymentToOrder` when one or more coupon codes were removed
 * from the Order during payment-time revalidation and the removal would have
 * increased the amount the customer is charged. Refusing the payment in this
 * case prevents silently charging the customer more than they agreed to. The
 * most common trigger is a usage-limited coupon's slot being claimed by a
 * concurrent checkout, but the same protection applies when a coupon is
 * stripped because the order no longer meets the promotion's eligibility
 * conditions or because the promotion was disabled mid-checkout.
 */
export type CouponRemovedDuringCheckoutError = ErrorResult & {
    currencyCode: CurrencyCode;
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    newTotalWithTax: Scalars['Money']['output'];
    previousTotalWithTax: Scalars['Money']['output'];
    removedCouponCodes: Array<Scalars['String']['output']>;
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

export type CreateCustomerInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    emailAddress: Scalars['String']['input'];
    firstName: Scalars['String']['input'];
    lastName: Scalars['String']['input'];
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    title?: InputMaybe<Scalars['String']['input']>;
};

/**
 * @description
 * ISO 4217 currency code
 *
 * @docsCategory common
 */
export enum CurrencyCode {
    /** United Arab Emirates dirham */
    Aed = 'AED',
    /** Afghan afghani */
    Afn = 'AFN',
    /** Albanian lek */
    All = 'ALL',
    /** Armenian dram */
    Amd = 'AMD',
    /** Netherlands Antillean guilder */
    Ang = 'ANG',
    /** Angolan kwanza */
    Aoa = 'AOA',
    /** Argentine peso */
    Ars = 'ARS',
    /** Australian dollar */
    Aud = 'AUD',
    /** Aruban florin */
    Awg = 'AWG',
    /** Azerbaijani manat */
    Azn = 'AZN',
    /** Bosnia and Herzegovina convertible mark */
    Bam = 'BAM',
    /** Barbados dollar */
    Bbd = 'BBD',
    /** Bangladeshi taka */
    Bdt = 'BDT',
    /** Bulgarian lev */
    Bgn = 'BGN',
    /** Bahraini dinar */
    Bhd = 'BHD',
    /** Burundian franc */
    Bif = 'BIF',
    /** Bermudian dollar */
    Bmd = 'BMD',
    /** Brunei dollar */
    Bnd = 'BND',
    /** Boliviano */
    Bob = 'BOB',
    /** Brazilian real */
    Brl = 'BRL',
    /** Bahamian dollar */
    Bsd = 'BSD',
    /** Bhutanese ngultrum */
    Btn = 'BTN',
    /** Botswana pula */
    Bwp = 'BWP',
    /** Belarusian ruble */
    Byn = 'BYN',
    /** Belize dollar */
    Bzd = 'BZD',
    /** Canadian dollar */
    Cad = 'CAD',
    /** Congolese franc */
    Cdf = 'CDF',
    /** Swiss franc */
    Chf = 'CHF',
    /** Chilean peso */
    Clp = 'CLP',
    /** Renminbi (Chinese) yuan */
    Cny = 'CNY',
    /** Colombian peso */
    Cop = 'COP',
    /** Costa Rican colon */
    Crc = 'CRC',
    /** Cuban convertible peso */
    Cuc = 'CUC',
    /** Cuban peso */
    Cup = 'CUP',
    /** Cape Verde escudo */
    Cve = 'CVE',
    /** Czech koruna */
    Czk = 'CZK',
    /** Djiboutian franc */
    Djf = 'DJF',
    /** Danish krone */
    Dkk = 'DKK',
    /** Dominican peso */
    Dop = 'DOP',
    /** Algerian dinar */
    Dzd = 'DZD',
    /** Egyptian pound */
    Egp = 'EGP',
    /** Eritrean nakfa */
    Ern = 'ERN',
    /** Ethiopian birr */
    Etb = 'ETB',
    /** Euro */
    Eur = 'EUR',
    /** Fiji dollar */
    Fjd = 'FJD',
    /** Falkland Islands pound */
    Fkp = 'FKP',
    /** Pound sterling */
    Gbp = 'GBP',
    /** Georgian lari */
    Gel = 'GEL',
    /** Ghanaian cedi */
    Ghs = 'GHS',
    /** Gibraltar pound */
    Gip = 'GIP',
    /** Gambian dalasi */
    Gmd = 'GMD',
    /** Guinean franc */
    Gnf = 'GNF',
    /** Guatemalan quetzal */
    Gtq = 'GTQ',
    /** Guyanese dollar */
    Gyd = 'GYD',
    /** Hong Kong dollar */
    Hkd = 'HKD',
    /** Honduran lempira */
    Hnl = 'HNL',
    /** Croatian kuna */
    Hrk = 'HRK',
    /** Haitian gourde */
    Htg = 'HTG',
    /** Hungarian forint */
    Huf = 'HUF',
    /** Indonesian rupiah */
    Idr = 'IDR',
    /** Israeli new shekel */
    Ils = 'ILS',
    /** Indian rupee */
    Inr = 'INR',
    /** Iraqi dinar */
    Iqd = 'IQD',
    /** Iranian rial */
    Irr = 'IRR',
    /** Icelandic króna */
    Isk = 'ISK',
    /** Jamaican dollar */
    Jmd = 'JMD',
    /** Jordanian dinar */
    Jod = 'JOD',
    /** Japanese yen */
    Jpy = 'JPY',
    /** Kenyan shilling */
    Kes = 'KES',
    /** Kyrgyzstani som */
    Kgs = 'KGS',
    /** Cambodian riel */
    Khr = 'KHR',
    /** Comoro franc */
    Kmf = 'KMF',
    /** North Korean won */
    Kpw = 'KPW',
    /** South Korean won */
    Krw = 'KRW',
    /** Kuwaiti dinar */
    Kwd = 'KWD',
    /** Cayman Islands dollar */
    Kyd = 'KYD',
    /** Kazakhstani tenge */
    Kzt = 'KZT',
    /** Lao kip */
    Lak = 'LAK',
    /** Lebanese pound */
    Lbp = 'LBP',
    /** Sri Lankan rupee */
    Lkr = 'LKR',
    /** Liberian dollar */
    Lrd = 'LRD',
    /** Lesotho loti */
    Lsl = 'LSL',
    /** Libyan dinar */
    Lyd = 'LYD',
    /** Moroccan dirham */
    Mad = 'MAD',
    /** Moldovan leu */
    Mdl = 'MDL',
    /** Malagasy ariary */
    Mga = 'MGA',
    /** Macedonian denar */
    Mkd = 'MKD',
    /** Myanmar kyat */
    Mmk = 'MMK',
    /** Mongolian tögrög */
    Mnt = 'MNT',
    /** Macanese pataca */
    Mop = 'MOP',
    /** Mauritanian ouguiya */
    Mru = 'MRU',
    /** Mauritian rupee */
    Mur = 'MUR',
    /** Maldivian rufiyaa */
    Mvr = 'MVR',
    /** Malawian kwacha */
    Mwk = 'MWK',
    /** Mexican peso */
    Mxn = 'MXN',
    /** Malaysian ringgit */
    Myr = 'MYR',
    /** Mozambican metical */
    Mzn = 'MZN',
    /** Namibian dollar */
    Nad = 'NAD',
    /** Nigerian naira */
    Ngn = 'NGN',
    /** Nicaraguan córdoba */
    Nio = 'NIO',
    /** Norwegian krone */
    Nok = 'NOK',
    /** Nepalese rupee */
    Npr = 'NPR',
    /** New Zealand dollar */
    Nzd = 'NZD',
    /** Omani rial */
    Omr = 'OMR',
    /** Panamanian balboa */
    Pab = 'PAB',
    /** Peruvian sol */
    Pen = 'PEN',
    /** Papua New Guinean kina */
    Pgk = 'PGK',
    /** Philippine peso */
    Php = 'PHP',
    /** Pakistani rupee */
    Pkr = 'PKR',
    /** Polish złoty */
    Pln = 'PLN',
    /** Paraguayan guaraní */
    Pyg = 'PYG',
    /** Qatari riyal */
    Qar = 'QAR',
    /** Romanian leu */
    Ron = 'RON',
    /** Serbian dinar */
    Rsd = 'RSD',
    /** Russian ruble */
    Rub = 'RUB',
    /** Rwandan franc */
    Rwf = 'RWF',
    /** Saudi riyal */
    Sar = 'SAR',
    /** Solomon Islands dollar */
    Sbd = 'SBD',
    /** Seychelles rupee */
    Scr = 'SCR',
    /** Sudanese pound */
    Sdg = 'SDG',
    /** Swedish krona/kronor */
    Sek = 'SEK',
    /** Singapore dollar */
    Sgd = 'SGD',
    /** Saint Helena pound */
    Shp = 'SHP',
    /** Sierra Leonean leone */
    Sll = 'SLL',
    /** Somali shilling */
    Sos = 'SOS',
    /** Surinamese dollar */
    Srd = 'SRD',
    /** South Sudanese pound */
    Ssp = 'SSP',
    /** São Tomé and Príncipe dobra */
    Stn = 'STN',
    /** Salvadoran colón */
    Svc = 'SVC',
    /** Syrian pound */
    Syp = 'SYP',
    /** Swazi lilangeni */
    Szl = 'SZL',
    /** Thai baht */
    Thb = 'THB',
    /** Tajikistani somoni */
    Tjs = 'TJS',
    /** Turkmenistan manat */
    Tmt = 'TMT',
    /** Tunisian dinar */
    Tnd = 'TND',
    /** Tongan paʻanga */
    Top = 'TOP',
    /** Turkish lira */
    Try = 'TRY',
    /** Trinidad and Tobago dollar */
    Ttd = 'TTD',
    /** New Taiwan dollar */
    Twd = 'TWD',
    /** Tanzanian shilling */
    Tzs = 'TZS',
    /** Ukrainian hryvnia */
    Uah = 'UAH',
    /** Ugandan shilling */
    Ugx = 'UGX',
    /** United States dollar */
    Usd = 'USD',
    /** Uruguayan peso */
    Uyu = 'UYU',
    /** Uzbekistan som */
    Uzs = 'UZS',
    /** Venezuelan bolívar soberano */
    Ves = 'VES',
    /** Vietnamese đồng */
    Vnd = 'VND',
    /** Vanuatu vatu */
    Vuv = 'VUV',
    /** Samoan tala */
    Wst = 'WST',
    /** CFA franc BEAC */
    Xaf = 'XAF',
    /** East Caribbean dollar */
    Xcd = 'XCD',
    /** CFA franc BCEAO */
    Xof = 'XOF',
    /** CFP franc (franc Pacifique) */
    Xpf = 'XPF',
    /** Yemeni rial */
    Yer = 'YER',
    /** South African rand */
    Zar = 'ZAR',
    /** Zambian kwacha */
    Zmw = 'ZMW',
    /** Zimbabwean dollar */
    Zwl = 'ZWL',
}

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
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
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

export type CustomProductMappings = {
    fullName?: Maybe<Scalars['String']['output']>;
    oemCodes?: Maybe<Array<Scalars['String']['output']>>;
};

export type Customer = Node & {
    addresses?: Maybe<Array<Address>>;
    counterparty?: Maybe<Counterparty>;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<CustomerCustomFields>;
    emailAddress: Scalars['String']['output'];
    firstName: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    lastName: Scalars['String']['output'];
    orders: OrderList;
    phoneNumber?: Maybe<Scalars['String']['output']>;
    preferredTradingPoint?: Maybe<TradingPoint>;
    title?: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
    user?: Maybe<User>;
};

export type CustomerOrdersArgs = {
    options?: InputMaybe<OrderListOptions>;
};

export type CustomerCustomFields = {
    counterpartyId?: Maybe<Scalars['String']['output']>;
    portalRole?: Maybe<Scalars['String']['output']>;
    preferredTradingPointId?: Maybe<Scalars['String']['output']>;
};

export type CustomerFilterParameter = {
    _and?: InputMaybe<Array<CustomerFilterParameter>>;
    _or?: InputMaybe<Array<CustomerFilterParameter>>;
    counterpartyId?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    emailAddress?: InputMaybe<StringOperators>;
    firstName?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    lastName?: InputMaybe<StringOperators>;
    phoneNumber?: InputMaybe<StringOperators>;
    portalRole?: InputMaybe<StringOperators>;
    preferredTradingPointId?: InputMaybe<StringOperators>;
    title?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
};

export type CustomerGroup = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    customers: CustomerList;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type CustomerGroupCustomersArgs = {
    options?: InputMaybe<CustomerListOptions>;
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

export type CustomerSortParameter = {
    counterpartyId?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    emailAddress?: InputMaybe<SortOrder>;
    firstName?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    lastName?: InputMaybe<SortOrder>;
    phoneNumber?: InputMaybe<SortOrder>;
    portalRole?: InputMaybe<SortOrder>;
    preferredTradingPointId?: InputMaybe<SortOrder>;
    title?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
};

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
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max?: Maybe<Scalars['String']['output']>;
    min?: Maybe<Scalars['String']['output']>;
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    step?: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

/**
 * Expects the same validation formats as the `<input type="datetime-local">` HTML element.
 * See https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/datetime-local#Additional_attributes
 */
export type DateTimeStructFieldConfig = StructField & {
    description?: Maybe<Array<LocalizedString>>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max?: Maybe<Scalars['String']['output']>;
    min?: Maybe<Scalars['String']['output']>;
    name: Scalars['String']['output'];
    step?: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type DeferredCreditPreview = {
    /** Checkout must show the over-limit warning and an acknowledgement. */
    acknowledgementRequired: Scalars['Boolean']['output'];
    /** The branch lets an over-limit order go on after the customer acknowledges it. */
    allowExceedingCreditLimit: Scalars['Boolean']['output'];
    availableCredit: Scalars['Float']['output'];
    /** Payment forms the customer can choose: cash, bank-transfer, card. */
    availableForms: Array<Scalars['String']['output']>;
    exceeded: Scalars['Boolean']['output'];
    /** Limit control applies: the counterparty has a credit limit and payment delay days. */
    limitControlled: Scalars['Boolean']['output'];
    orderAmount: Scalars['Float']['output'];
    /** The buyer's debt is overdue: the order waits for a manager like an over-limit one. */
    overdue: Scalars['Boolean']['output'];
    /** What an online card payment is created for: existing excess over the limit plus the order total. */
    payableCardAmount: Scalars['Float']['output'];
    /** What can ship now from warehouse stock; the credit limit is judged on it. */
    shippableAmount: Scalars['Float']['output'];
};

export type DeletionResponse = {
    message?: Maybe<Scalars['String']['output']>;
    result: DeletionResult;
};

export enum DeletionResult {
    /** The entity was successfully deleted */
    Deleted = 'DELETED',
    /** Deletion did not take place, reason given in message */
    NotDeleted = 'NOT_DELETED',
}

export type Discount = {
    adjustmentSource: Scalars['String']['output'];
    amount: Scalars['Money']['output'];
    amountWithTax: Scalars['Money']['output'];
    description: Scalars['String']['output'];
    type: AdjustmentType;
};

export type DiscountTier = {
    minAmount?: Maybe<Scalars['Int']['output']>;
    minWeightKg?: Maybe<Scalars['Float']['output']>;
    percent: Scalars['Int']['output'];
};

export type Dispute = {
    amount: Scalars['Int']['output'];
    id: Scalars['ID']['output'];
    openedAt: Scalars['DateTime']['output'];
    status: Scalars['String']['output'];
    type: Scalars['String']['output'];
};

export type Document = {
    amount?: Maybe<Scalars['Int']['output']>;
    currencyCode?: Maybe<Scalars['String']['output']>;
    /** ERP-hosted file of an ERP-pushed document (return/reconciliation). */
    fileUrl?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    issueDate: Scalars['DateTime']['output'];
    number: Scalars['String']['output'];
    orderId?: Maybe<Scalars['ID']['output']>;
    /** Authorized download path of a generated PDF (proforma invoice/contract); null until ready. */
    pdfUrl?: Maybe<Scalars['String']['output']>;
    status: Scalars['String']['output'];
    type: Scalars['String']['output'];
};

export type DocumentList = {
    items: Array<Document>;
    totalItems: Scalars['Int']['output'];
};

export type DocumentListOptions = {
    search?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
    type?: InputMaybe<Scalars['String']['input']>;
};

/** Returned when attempting to create a Customer with an email address already registered to an existing User. */
export type EmailAddressConflictError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export enum ErrorCode {
    AlreadyLoggedInError = 'ALREADY_LOGGED_IN_ERROR',
    CouponCodeExpiredError = 'COUPON_CODE_EXPIRED_ERROR',
    CouponCodeInvalidError = 'COUPON_CODE_INVALID_ERROR',
    CouponCodeLimitError = 'COUPON_CODE_LIMIT_ERROR',
    CouponRemovedDuringCheckoutError = 'COUPON_REMOVED_DURING_CHECKOUT_ERROR',
    EmailAddressConflictError = 'EMAIL_ADDRESS_CONFLICT_ERROR',
    GuestCheckoutError = 'GUEST_CHECKOUT_ERROR',
    IdentifierChangeTokenExpiredError = 'IDENTIFIER_CHANGE_TOKEN_EXPIRED_ERROR',
    IdentifierChangeTokenInvalidError = 'IDENTIFIER_CHANGE_TOKEN_INVALID_ERROR',
    IneligiblePaymentMethodError = 'INELIGIBLE_PAYMENT_METHOD_ERROR',
    IneligibleShippingMethodError = 'INELIGIBLE_SHIPPING_METHOD_ERROR',
    InsufficientStockError = 'INSUFFICIENT_STOCK_ERROR',
    InvalidCredentialsError = 'INVALID_CREDENTIALS_ERROR',
    MissingPasswordError = 'MISSING_PASSWORD_ERROR',
    NativeAuthStrategyError = 'NATIVE_AUTH_STRATEGY_ERROR',
    NegativeQuantityError = 'NEGATIVE_QUANTITY_ERROR',
    NotVerifiedError = 'NOT_VERIFIED_ERROR',
    NoActiveOrderError = 'NO_ACTIVE_ORDER_ERROR',
    OrderInterceptorError = 'ORDER_INTERCEPTOR_ERROR',
    OrderLimitError = 'ORDER_LIMIT_ERROR',
    OrderModificationError = 'ORDER_MODIFICATION_ERROR',
    OrderPaymentStateError = 'ORDER_PAYMENT_STATE_ERROR',
    OrderStateTransitionError = 'ORDER_STATE_TRANSITION_ERROR',
    PasswordAlreadySetError = 'PASSWORD_ALREADY_SET_ERROR',
    PasswordResetTokenExpiredError = 'PASSWORD_RESET_TOKEN_EXPIRED_ERROR',
    PasswordResetTokenInvalidError = 'PASSWORD_RESET_TOKEN_INVALID_ERROR',
    PasswordValidationError = 'PASSWORD_VALIDATION_ERROR',
    PaymentDeclinedError = 'PAYMENT_DECLINED_ERROR',
    PaymentFailedError = 'PAYMENT_FAILED_ERROR',
    TwoFactorError = 'TWO_FACTOR_ERROR',
    UnknownError = 'UNKNOWN_ERROR',
    VerificationTokenExpiredError = 'VERIFICATION_TOKEN_EXPIRED_ERROR',
    VerificationTokenInvalidError = 'VERIFICATION_TOKEN_INVALID_ERROR',
}

export type ErrorResult = {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Facet = Node & {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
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
    languageCode?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    updatedAt?: InputMaybe<DateOperators>;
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

export type FacetValue = Node & {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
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

export type FloatCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max?: Maybe<Scalars['Float']['output']>;
    min?: Maybe<Scalars['Float']['output']>;
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    step?: Maybe<Scalars['Float']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type FloatStructFieldConfig = StructField & {
    description?: Maybe<Array<LocalizedString>>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max?: Maybe<Scalars['Float']['output']>;
    min?: Maybe<Scalars['Float']['output']>;
    name: Scalars['String']['output'];
    step?: Maybe<Scalars['Float']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type Fulfillment = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    lines: Array<FulfillmentLine>;
    method: Scalars['String']['output'];
    state: Scalars['String']['output'];
    /** @deprecated Use the `lines` field instead */
    summary: Array<FulfillmentLine>;
    trackingCode?: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

export type FulfillmentLine = {
    fulfillment: Fulfillment;
    fulfillmentId: Scalars['ID']['output'];
    orderLine: OrderLine;
    orderLineId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
};

export type GeoConfig = {
    defaultLatitude?: Maybe<Scalars['Float']['output']>;
    defaultLongitude?: Maybe<Scalars['Float']['output']>;
    defaultProvider?: Maybe<Scalars['String']['output']>;
    defaultZoom?: Maybe<Scalars['Int']['output']>;
    providers: Array<GeoProviderInfo>;
};

export type GeoProviderInfo = {
    key: Scalars['String']['output'];
    params?: Maybe<Scalars['String']['output']>;
    publicKey?: Maybe<Scalars['String']['output']>;
};

export enum GlobalFlag {
    False = 'FALSE',
    Inherit = 'INHERIT',
    True = 'TRUE',
}

/** Returned when attempting to set the Customer on a guest checkout when the configured GuestCheckoutStrategy does not allow it. */
export type GuestCheckoutError = ErrorResult & {
    errorCode: ErrorCode;
    errorDetail: Scalars['String']['output'];
    message: Scalars['String']['output'];
};

export type HistoryEntry = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    data: Scalars['JSON']['output'];
    id: Scalars['ID']['output'];
    type: HistoryEntryType;
    updatedAt: Scalars['DateTime']['output'];
};

export type HistoryEntryFilterParameter = {
    _and?: InputMaybe<Array<HistoryEntryFilterParameter>>;
    _or?: InputMaybe<Array<HistoryEntryFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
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

export enum HistoryEntryType {
    CustomerAddedToGroup = 'CUSTOMER_ADDED_TO_GROUP',
    CustomerAddressCreated = 'CUSTOMER_ADDRESS_CREATED',
    CustomerAddressDeleted = 'CUSTOMER_ADDRESS_DELETED',
    CustomerAddressUpdated = 'CUSTOMER_ADDRESS_UPDATED',
    CustomerDetailUpdated = 'CUSTOMER_DETAIL_UPDATED',
    CustomerEmailUpdateRequested = 'CUSTOMER_EMAIL_UPDATE_REQUESTED',
    CustomerEmailUpdateVerified = 'CUSTOMER_EMAIL_UPDATE_VERIFIED',
    CustomerNote = 'CUSTOMER_NOTE',
    CustomerPasswordResetRequested = 'CUSTOMER_PASSWORD_RESET_REQUESTED',
    CustomerPasswordResetVerified = 'CUSTOMER_PASSWORD_RESET_VERIFIED',
    CustomerPasswordUpdated = 'CUSTOMER_PASSWORD_UPDATED',
    CustomerRegistered = 'CUSTOMER_REGISTERED',
    CustomerRemovedFromGroup = 'CUSTOMER_REMOVED_FROM_GROUP',
    CustomerVerified = 'CUSTOMER_VERIFIED',
    OrderCancellation = 'ORDER_CANCELLATION',
    OrderCouponApplied = 'ORDER_COUPON_APPLIED',
    OrderCouponRemoved = 'ORDER_COUPON_REMOVED',
    OrderCurrencyUpdated = 'ORDER_CURRENCY_UPDATED',
    OrderCustomerUpdated = 'ORDER_CUSTOMER_UPDATED',
    OrderFulfillment = 'ORDER_FULFILLMENT',
    OrderFulfillmentTransition = 'ORDER_FULFILLMENT_TRANSITION',
    OrderModified = 'ORDER_MODIFIED',
    OrderNote = 'ORDER_NOTE',
    OrderPaymentTransition = 'ORDER_PAYMENT_TRANSITION',
    OrderRefundTransition = 'ORDER_REFUND_TRANSITION',
    OrderStateTransition = 'ORDER_STATE_TRANSITION',
}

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

/**
 * Returned if the token used to change a Customer's email address is valid, but has
 * expired according to the `verificationTokenDuration` setting in the AuthOptions.
 */
export type IdentifierChangeTokenExpiredError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/**
 * Returned if the token used to change a Customer's email address is either
 * invalid or does not match any expected tokens.
 */
export type IdentifierChangeTokenInvalidError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned when attempting to add a Payment using a PaymentMethod for which the Order is not eligible. */
export type IneligiblePaymentMethodError = ErrorResult & {
    eligibilityCheckerMessage?: Maybe<Scalars['String']['output']>;
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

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

export type IntCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max?: Maybe<Scalars['Int']['output']>;
    min?: Maybe<Scalars['Int']['output']>;
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    step?: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type IntStructFieldConfig = StructField & {
    description?: Maybe<Array<LocalizedString>>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    max?: Maybe<Scalars['Int']['output']>;
    min?: Maybe<Scalars['Int']['output']>;
    name: Scalars['String']['output'];
    step?: Maybe<Scalars['Int']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

/** Returned if the user authentication credentials are not valid */
export type InvalidCredentialsError = ErrorResult & {
    authenticationError: Scalars['String']['output'];
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type IssueContractProformaInvoiceInput = {
    /** Minor currency units, > 0. */
    amount: Scalars['Int']['input'];
    contractId: Scalars['ID']['input'];
    /** Generated by the client once per form open. */
    idempotencyKey: Scalars['String']['input'];
    /** debt-repayment | advance */
    mode: Scalars['String']['input'];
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
export enum LanguageCode {
    /** Afrikaans */
    Af = 'af',
    /** Akan */
    Ak = 'ak',
    /** Amharic */
    Am = 'am',
    /** Arabic */
    Ar = 'ar',
    /** Assamese */
    As = 'as',
    /** Azerbaijani */
    Az = 'az',
    /** Belarusian */
    Be = 'be',
    /** Bulgarian */
    Bg = 'bg',
    /** Bambara */
    Bm = 'bm',
    /** Bangla */
    Bn = 'bn',
    /** Tibetan */
    Bo = 'bo',
    /** Breton */
    Br = 'br',
    /** Bosnian */
    Bs = 'bs',
    /** Catalan */
    Ca = 'ca',
    /** Chechen */
    Ce = 'ce',
    /** Corsican */
    Co = 'co',
    /** Czech */
    Cs = 'cs',
    /** Church Slavic */
    Cu = 'cu',
    /** Welsh */
    Cy = 'cy',
    /** Danish */
    Da = 'da',
    /** German */
    De = 'de',
    /** Austrian German */
    DeAt = 'de_AT',
    /** Swiss High German */
    DeCh = 'de_CH',
    /** Dzongkha */
    Dz = 'dz',
    /** Ewe */
    Ee = 'ee',
    /** Greek */
    El = 'el',
    /** English */
    En = 'en',
    /** Australian English */
    EnAu = 'en_AU',
    /** Canadian English */
    EnCa = 'en_CA',
    /** British English */
    EnGb = 'en_GB',
    /** American English */
    EnUs = 'en_US',
    /** Esperanto */
    Eo = 'eo',
    /** Spanish */
    Es = 'es',
    /** European Spanish */
    EsEs = 'es_ES',
    /** Mexican Spanish */
    EsMx = 'es_MX',
    /** Estonian */
    Et = 'et',
    /** Basque */
    Eu = 'eu',
    /** Persian */
    Fa = 'fa',
    /** Dari */
    FaAf = 'fa_AF',
    /** Fulah */
    Ff = 'ff',
    /** Finnish */
    Fi = 'fi',
    /** Faroese */
    Fo = 'fo',
    /** French */
    Fr = 'fr',
    /** Canadian French */
    FrCa = 'fr_CA',
    /** Swiss French */
    FrCh = 'fr_CH',
    /** Western Frisian */
    Fy = 'fy',
    /** Irish */
    Ga = 'ga',
    /** Scottish Gaelic */
    Gd = 'gd',
    /** Galician */
    Gl = 'gl',
    /** Gujarati */
    Gu = 'gu',
    /** Manx */
    Gv = 'gv',
    /** Hausa */
    Ha = 'ha',
    /** Hebrew */
    He = 'he',
    /** Hindi */
    Hi = 'hi',
    /** Croatian */
    Hr = 'hr',
    /** Haitian Creole */
    Ht = 'ht',
    /** Hungarian */
    Hu = 'hu',
    /** Armenian */
    Hy = 'hy',
    /** Interlingua */
    Ia = 'ia',
    /** Indonesian */
    Id = 'id',
    /** Igbo */
    Ig = 'ig',
    /** Sichuan Yi */
    Ii = 'ii',
    /** Icelandic */
    Is = 'is',
    /** Italian */
    It = 'it',
    /** Japanese */
    Ja = 'ja',
    /** Javanese */
    Jv = 'jv',
    /** Georgian */
    Ka = 'ka',
    /** Kikuyu */
    Ki = 'ki',
    /** Kazakh */
    Kk = 'kk',
    /** Kalaallisut */
    Kl = 'kl',
    /** Khmer */
    Km = 'km',
    /** Kannada */
    Kn = 'kn',
    /** Korean */
    Ko = 'ko',
    /** Kashmiri */
    Ks = 'ks',
    /** Kurdish */
    Ku = 'ku',
    /** Cornish */
    Kw = 'kw',
    /** Kyrgyz */
    Ky = 'ky',
    /** Latin */
    La = 'la',
    /** Luxembourgish */
    Lb = 'lb',
    /** Ganda */
    Lg = 'lg',
    /** Lingala */
    Ln = 'ln',
    /** Lao */
    Lo = 'lo',
    /** Lithuanian */
    Lt = 'lt',
    /** Luba-Katanga */
    Lu = 'lu',
    /** Latvian */
    Lv = 'lv',
    /** Malagasy */
    Mg = 'mg',
    /** Maori */
    Mi = 'mi',
    /** Macedonian */
    Mk = 'mk',
    /** Malayalam */
    Ml = 'ml',
    /** Mongolian */
    Mn = 'mn',
    /** Marathi */
    Mr = 'mr',
    /** Malay */
    Ms = 'ms',
    /** Maltese */
    Mt = 'mt',
    /** Burmese */
    My = 'my',
    /** Norwegian Bokmål */
    Nb = 'nb',
    /** North Ndebele */
    Nd = 'nd',
    /** Nepali */
    Ne = 'ne',
    /** Dutch */
    Nl = 'nl',
    /** Flemish */
    NlBe = 'nl_BE',
    /** Norwegian Nynorsk */
    Nn = 'nn',
    /** Nyanja */
    Ny = 'ny',
    /** Oromo */
    Om = 'om',
    /** Odia */
    Or = 'or',
    /** Ossetic */
    Os = 'os',
    /** Punjabi */
    Pa = 'pa',
    /** Polish */
    Pl = 'pl',
    /** Pashto */
    Ps = 'ps',
    /** Portuguese */
    Pt = 'pt',
    /** Brazilian Portuguese */
    PtBr = 'pt_BR',
    /** European Portuguese */
    PtPt = 'pt_PT',
    /** Quechua */
    Qu = 'qu',
    /** Romansh */
    Rm = 'rm',
    /** Rundi */
    Rn = 'rn',
    /** Romanian */
    Ro = 'ro',
    /** Moldavian */
    RoMd = 'ro_MD',
    /** Russian */
    Ru = 'ru',
    /** Kinyarwanda */
    Rw = 'rw',
    /** Sanskrit */
    Sa = 'sa',
    /** Sindhi */
    Sd = 'sd',
    /** Northern Sami */
    Se = 'se',
    /** Sango */
    Sg = 'sg',
    /** Sinhala */
    Si = 'si',
    /** Slovak */
    Sk = 'sk',
    /** Slovenian */
    Sl = 'sl',
    /** Samoan */
    Sm = 'sm',
    /** Shona */
    Sn = 'sn',
    /** Somali */
    So = 'so',
    /** Albanian */
    Sq = 'sq',
    /** Serbian */
    Sr = 'sr',
    /** Southern Sotho */
    St = 'st',
    /** Sundanese */
    Su = 'su',
    /** Swedish */
    Sv = 'sv',
    /** Swahili */
    Sw = 'sw',
    /** Congo Swahili */
    SwCd = 'sw_CD',
    /** Tamil */
    Ta = 'ta',
    /** Telugu */
    Te = 'te',
    /** Tajik */
    Tg = 'tg',
    /** Thai */
    Th = 'th',
    /** Tigrinya */
    Ti = 'ti',
    /** Turkmen */
    Tk = 'tk',
    /** Tongan */
    To = 'to',
    /** Turkish */
    Tr = 'tr',
    /** Tatar */
    Tt = 'tt',
    /** Uyghur */
    Ug = 'ug',
    /** Ukrainian */
    Uk = 'uk',
    /** Urdu */
    Ur = 'ur',
    /** Uzbek */
    Uz = 'uz',
    /** Vietnamese */
    Vi = 'vi',
    /** Volapük */
    Vo = 'vo',
    /** Wolof */
    Wo = 'wo',
    /** Xhosa */
    Xh = 'xh',
    /** Yiddish */
    Yi = 'yi',
    /** Yoruba */
    Yo = 'yo',
    /** Chinese */
    Zh = 'zh',
    /** Simplified Chinese */
    ZhHans = 'zh_Hans',
    /** Traditional Chinese */
    ZhHant = 'zh_Hant',
    /** Zulu */
    Zu = 'zu',
}

export type LegalAcceptance = {
    accepted: Scalars['Boolean']['output'];
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    kind: Scalars['String']['output'];
    locale: Scalars['String']['output'];
    portal: Scalars['String']['output'];
    version: Scalars['Int']['output'];
};

export type LegalAcceptanceInput = {
    accepted: Scalars['Boolean']['input'];
    kind: Scalars['String']['input'];
    version: Scalars['Int']['input'];
};

export type LegalAcceptanceList = {
    items: Array<LegalAcceptance>;
    totalItems: Scalars['Int']['output'];
};

export type LegalConsentOffer = {
    kind: Scalars['String']['output'];
    required: Scalars['Boolean']['output'];
    requiredVersion: Scalars['Int']['output'];
    version: Scalars['Int']['output'];
};

export type LegalDocument = {
    body: Scalars['String']['output'];
    effectiveDate: Scalars['DateTime']['output'];
    kind: Scalars['String']['output'];
    locale: Scalars['String']['output'];
    title: Scalars['String']['output'];
    version: Scalars['Int']['output'];
    versionLabel: Scalars['String']['output'];
};

export type LegalDocumentStatus = {
    accepted: Scalars['Boolean']['output'];
    kind: Scalars['String']['output'];
    pending: Scalars['Boolean']['output'];
    required: Scalars['Boolean']['output'];
    version: Scalars['Int']['output'];
};

export type LocaleStringCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    length?: Maybe<Scalars['Int']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    pattern?: Maybe<Scalars['String']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type LocaleTextCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type LocalizedString = {
    languageCode: LanguageCode;
    value: Scalars['String']['output'];
};

export enum LogicalOperator {
    And = 'AND',
    Or = 'OR',
}

/** Returned when attempting to register or verify a customer account without a password, when one is required. */
export type MissingPasswordError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type MoneyAmount = {
    amount: Scalars['Int']['output'];
    currencyCode: Scalars['String']['output'];
};

export type Mutation = {
    acceptLegalDocuments: Array<LegalDocumentStatus>;
    /** Adds an item to the Order. If custom fields are defined on the OrderLine entity, a third argument 'customFields' will be available. */
    addItemToOrder: UpdateOrderItemsResult;
    /** Adds mutliple items to the Order. Returns a list of errors for each item that failed to add. It will still add successful items. */
    addItemsToOrder: UpdateMultipleOrderItemsResult;
    /** Add a Payment to the Order */
    addPaymentToOrder: AddPaymentToOrderResult;
    /** Adjusts an OrderLine. If custom fields are defined on the OrderLine entity, a third argument 'customFields' of type `OrderLineCustomFieldsInput` will be available. */
    adjustOrderLine: UpdateOrderItemsResult;
    /** Applies the given coupon code to the active Order */
    applyCouponCode: ApplyCouponCodeResult;
    /** Authenticates the user using a named authentication strategy */
    authenticate: AuthenticationResult;
    /** Cancel the active customer's own order; only while it is pending. */
    cancelOrder: OrderCancelResult;
    completeTwoFactorRecovery: CompleteTwoFactorRecoveryResult;
    confirmEmailAddress: Scalars['Boolean']['output'];
    confirmTwoFactorEnrolment: ConfirmTwoFactorEnrolmentResult;
    /** Stores a popup the caller saw as their own notification; an identical one within a minute is returned, not duplicated. Null when nothing is stored (acting-as-customer session) (#348). */
    createClientNotification?: Maybe<Notification>;
    /** Create a new Customer Address */
    createCustomerAddress: Address;
    customerAddTradingPoint?: Maybe<TradingPoint>;
    customerDeleteTradingPoint: Scalars['Boolean']['output'];
    customerEditTradingPoint?: Maybe<TradingPoint>;
    customerRestoreTradingPoint?: Maybe<TradingPoint>;
    /** Delete an existing Address */
    deleteCustomerAddress: Success;
    endAllSessions: Scalars['Boolean']['output'];
    endOtherSessions: Scalars['Boolean']['output'];
    endSession: Scalars['Boolean']['output'];
    exchangeActingTicket: ActingSessionToken;
    finishActingSession: Scalars['Boolean']['output'];
    /** Payment request under an own active customer contract; a repeated idempotencyKey returns the same document. */
    issueContractProformaInvoice: ProformaInvoice;
    /**
     * Authenticates the user using the native authentication strategy. This mutation is an alias for authenticate({ native: { ... }})
     *
     * The `rememberMe` option applies when using cookie-based sessions, and if `true` it will set the maxAge of the session cookie
     * to 1 year.
     */
    login: NativeAuthenticationResult;
    /** End the current authenticated session */
    logout: Success;
    markNotificationRead: Notification;
    payProformaInvoice: ProformaInvoice;
    /** Regenerate and send a verification token for a new Customer registration. Only applicable if `authOptions.requireVerification` is set to true. */
    refreshCustomerVerification: RefreshCustomerVerificationResult;
    /**
     * Register a Customer account with the given credentials. There are four possible registration flows:
     *
     * _If `authOptions.requireVerification` is set to `true`:_
     *
     * 1. **The Customer is registered _with_ a password**. A verificationToken will be created (and typically emailed to the Customer). That
     *    verificationToken would then be passed to the `verifyCustomerAccount` mutation _without_ a password. The Customer is then
     *    verified and authenticated in one step.
     * 2. **The Customer is registered _without_ a password**. A verificationToken will be created (and typically emailed to the Customer). That
     *    verificationToken would then be passed to the `verifyCustomerAccount` mutation _with_ the chosen password of the Customer. The Customer is then
     *    verified and authenticated in one step.
     *
     * _If `authOptions.requireVerification` is set to `false`:_
     *
     * 3. The Customer _must_ be registered _with_ a password. No further action is needed - the Customer is able to authenticate immediately.
     *
     * _Whatever the setting, if an account already exists for the email address through another authentication strategy
     * (for example an SSO provider) and has no password yet:_
     *
     * 4. **The supplied password is never stored.** A verificationToken is created and emailed to the address, and this mutation
     *    answers with a generic success so that it does not reveal whether the account exists. The password is set only when that
     *    token is passed to the `verifyCustomerAccount` mutation _with_ the chosen password, which proves the caller controls the
     *    mailbox. This holds even when `requireVerification` is `false`, so the Customer cannot be authenticated straight after
     *    registering. Registering again issues a fresh token and sends the email again.
     *
     * In every flow the caller-supplied `firstName`, `lastName`, `phoneNumber` and custom fields are ignored whenever a User already
     * exists for the email address, since the caller has not proven they own it. This includes an account an administrator created
     * earlier. A Customer with no User, such as one left by a guest checkout, is not an account and its details are still filled in.
     */
    registerCustomerAccount: RegisterCustomerAccountResult;
    /** Remove all OrderLine from the Order */
    removeAllOrderLines: RemoveOrderItemsResult;
    /** Removes the given coupon code from the active Order */
    removeCouponCode?: Maybe<Order>;
    /** Remove an OrderLine from the Order */
    removeOrderLine: RemoveOrderItemsResult;
    /** Requests a password reset email to be sent */
    requestPasswordReset?: Maybe<RequestPasswordResetResult>;
    /** Issues (or returns the unchanged) current proforma invoices of the customer's own placed, not cancelled order; changed content makes a new version. */
    requestProformaInvoices: Array<ProformaInvoice>;
    requestTwoFactorRecovery: RequestTwoFactorRecoveryResult;
    /**
     * Request to update the emailAddress of the active Customer. If `authOptions.requireVerification` is enabled
     * (as is the default), then the `identifierChangeToken` will be assigned to the current User and
     * a IdentifierChangeRequestEvent will be raised. This can then be used e.g. by the EmailPlugin to email
     * that verification token to the Customer, which is then used to verify the change of email address.
     */
    requestUpdateCustomerEmailAddress: RequestUpdateCustomerEmailAddressResult;
    /** Resets a Customer's password based on the provided token */
    resetPassword: ResetPasswordResult;
    resolveNotification: Notification;
    /** Sets the currency code for the active Order */
    setCurrencyCodeForOrder: UpdateOrderItemsResult;
    /** Set the Customer for the Order. Required only if the Customer is not currently logged in */
    setCustomerForOrder: SetCustomerForOrderResult;
    setNewDeviceEmail: SignInSettings;
    /** Sets the billing address for the active Order */
    setOrderBillingAddress: ActiveOrderResult;
    /** Allows any custom fields to be set for the active Order */
    setOrderCustomFields: ActiveOrderResult;
    /** Sets the shipping address for the active Order */
    setOrderShippingAddress: ActiveOrderResult;
    /**
     * Sets the shipping method by id, which can be obtained with the `eligibleShippingMethods` query.
     * An Order can have multiple shipping methods, in which case you can pass an array of ids. In this case,
     * you should configure a custom ShippingLineAssignmentStrategy in order to know which OrderLines each
     * shipping method will apply to.
     */
    setOrderShippingMethod: SetOrderShippingMethodResult;
    setPreferredTradingPoint: Scalars['Boolean']['output'];
    startTwoFactorEnrolment: StartTwoFactorEnrolmentResult;
    startTwoFactorSignIn: StartTwoFactorSignInResult;
    /** Transitions an Order to a new state. Valid next states can be found by querying `nextOrderStates` */
    transitionOrderToState?: Maybe<TransitionOrderToStateResult>;
    /** Unsets the billing address for the active Order. Available since version 3.1.0 */
    unsetOrderBillingAddress: ActiveOrderResult;
    /** Unsets the shipping address for the active Order. Available since version 3.1.0 */
    unsetOrderShippingAddress: ActiveOrderResult;
    /** Update an existing Customer */
    updateCustomer: Customer;
    /** Update an existing Address */
    updateCustomerAddress: Address;
    /**
     * Confirm the update of the emailAddress with the provided token, which has been generated by the
     * `requestUpdateCustomerEmailAddress` mutation.
     */
    updateCustomerEmailAddress: UpdateCustomerEmailAddressResult;
    /** Update the password of the active Customer */
    updateCustomerPassword: UpdateCustomerPasswordResult;
    updateTradingPointComment: TradingPoint;
    /**
     * Verify a Customer email address with the token sent to that address. Applicable whenever a verificationToken was issued:
     * that is when `authOptions.requireVerification` is set to true, and also when a password was registered against an account
     * that already existed through another authentication strategy, whatever that setting is.
     *
     * If the Customer was not registered with a password in the `registerCustomerAccount` mutation, the password _must_ be
     * provided here.
     */
    verifyCustomerAccount: VerifyCustomerAccountResult;
};

export type MutationAcceptLegalDocumentsArgs = {
    input: Array<LegalAcceptanceInput>;
    locale?: InputMaybe<Scalars['String']['input']>;
};

export type MutationAddItemToOrderArgs = {
    customFields?: InputMaybe<OrderLineCustomFieldsInput>;
    productVariantId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type MutationAddItemsToOrderArgs = {
    inputs: Array<AddItemInput>;
};

export type MutationAddPaymentToOrderArgs = {
    input: PaymentInput;
};

export type MutationAdjustOrderLineArgs = {
    customFields?: InputMaybe<OrderLineCustomFieldsInput>;
    orderLineId: Scalars['ID']['input'];
    quantity: Scalars['Int']['input'];
};

export type MutationApplyCouponCodeArgs = {
    couponCode: Scalars['String']['input'];
};

export type MutationAuthenticateArgs = {
    input: AuthenticationInput;
    rememberMe?: InputMaybe<Scalars['Boolean']['input']>;
};

export type MutationCancelOrderArgs = {
    code: Scalars['String']['input'];
};

export type MutationCompleteTwoFactorRecoveryArgs = {
    password: Scalars['String']['input'];
    token: Scalars['String']['input'];
};

export type MutationConfirmEmailAddressArgs = {
    token: Scalars['String']['input'];
};

export type MutationConfirmTwoFactorEnrolmentArgs = {
    code: Scalars['String']['input'];
};

export type MutationCreateClientNotificationArgs = {
    input: ClientNotificationInput;
};

export type MutationCreateCustomerAddressArgs = {
    input: CreateAddressInput;
};

export type MutationCustomerAddTradingPointArgs = {
    address: Scalars['String']['input'];
    contactName?: InputMaybe<Scalars['String']['input']>;
    contactPhone?: InputMaybe<Scalars['String']['input']>;
    deliveryComment?: InputMaybe<Scalars['String']['input']>;
    latitude?: InputMaybe<Scalars['Float']['input']>;
    longitude?: InputMaybe<Scalars['Float']['input']>;
    name: Scalars['String']['input'];
    workingHours?: InputMaybe<Scalars['String']['input']>;
};

export type MutationCustomerDeleteTradingPointArgs = {
    id: Scalars['ID']['input'];
};

export type MutationCustomerEditTradingPointArgs = {
    address: Scalars['String']['input'];
    contactName?: InputMaybe<Scalars['String']['input']>;
    contactPhone?: InputMaybe<Scalars['String']['input']>;
    deliveryComment?: InputMaybe<Scalars['String']['input']>;
    id: Scalars['ID']['input'];
    latitude?: InputMaybe<Scalars['Float']['input']>;
    longitude?: InputMaybe<Scalars['Float']['input']>;
    name: Scalars['String']['input'];
    workingHours?: InputMaybe<Scalars['String']['input']>;
};

export type MutationCustomerRestoreTradingPointArgs = {
    id: Scalars['ID']['input'];
};

export type MutationDeleteCustomerAddressArgs = {
    id: Scalars['ID']['input'];
};

export type MutationEndSessionArgs = {
    id: Scalars['ID']['input'];
};

export type MutationExchangeActingTicketArgs = {
    ticket: Scalars['String']['input'];
};

export type MutationIssueContractProformaInvoiceArgs = {
    input: IssueContractProformaInvoiceInput;
};

export type MutationLoginArgs = {
    password: Scalars['String']['input'];
    rememberMe?: InputMaybe<Scalars['Boolean']['input']>;
    username: Scalars['String']['input'];
};

export type MutationMarkNotificationReadArgs = {
    id: Scalars['ID']['input'];
};

export type MutationPayProformaInvoiceArgs = {
    channel?: InputMaybe<Scalars['String']['input']>;
    proformaInvoiceId: Scalars['ID']['input'];
    status: Scalars['String']['input'];
};

export type MutationRefreshCustomerVerificationArgs = {
    emailAddress: Scalars['String']['input'];
};

export type MutationRegisterCustomerAccountArgs = {
    input: RegisterCustomerInput;
};

export type MutationRemoveCouponCodeArgs = {
    couponCode: Scalars['String']['input'];
};

export type MutationRemoveOrderLineArgs = {
    orderLineId: Scalars['ID']['input'];
};

export type MutationRequestPasswordResetArgs = {
    emailAddress: Scalars['String']['input'];
};

export type MutationRequestProformaInvoicesArgs = {
    orderCode: Scalars['String']['input'];
};

export type MutationRequestTwoFactorRecoveryArgs = {
    challenge: Scalars['String']['input'];
};

export type MutationRequestUpdateCustomerEmailAddressArgs = {
    newEmailAddress: Scalars['String']['input'];
    password: Scalars['String']['input'];
};

export type MutationResetPasswordArgs = {
    password: Scalars['String']['input'];
    token: Scalars['String']['input'];
};

export type MutationResolveNotificationArgs = {
    id: Scalars['ID']['input'];
    resolution: Scalars['String']['input'];
};

export type MutationSetCurrencyCodeForOrderArgs = {
    currencyCode: CurrencyCode;
};

export type MutationSetCustomerForOrderArgs = {
    input: CreateCustomerInput;
};

export type MutationSetNewDeviceEmailArgs = {
    enabled: Scalars['Boolean']['input'];
};

export type MutationSetOrderBillingAddressArgs = {
    input: CreateAddressInput;
};

export type MutationSetOrderCustomFieldsArgs = {
    input: UpdateOrderInput;
};

export type MutationSetOrderShippingAddressArgs = {
    input: CreateAddressInput;
};

export type MutationSetOrderShippingMethodArgs = {
    shippingMethodId: Array<Scalars['ID']['input']>;
};

export type MutationSetPreferredTradingPointArgs = {
    tradingPointId: Scalars['ID']['input'];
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

export type MutationTransitionOrderToStateArgs = {
    state: Scalars['String']['input'];
};

export type MutationUpdateCustomerArgs = {
    input: UpdateCustomerInput;
};

export type MutationUpdateCustomerAddressArgs = {
    input: UpdateAddressInput;
};

export type MutationUpdateCustomerEmailAddressArgs = {
    token: Scalars['String']['input'];
};

export type MutationUpdateCustomerPasswordArgs = {
    currentPassword: Scalars['String']['input'];
    newPassword: Scalars['String']['input'];
};

export type MutationUpdateTradingPointCommentArgs = {
    comment?: InputMaybe<Scalars['String']['input']>;
    tradingPointId: Scalars['ID']['input'];
};

export type MutationVerifyCustomerAccountArgs = {
    password?: InputMaybe<Scalars['String']['input']>;
    token: Scalars['String']['input'];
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
    | NativeAuthStrategyError
    | NotVerifiedError;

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

export type Node = {
    id: Scalars['ID']['output'];
};

/**
 * Returned if `authOptions.requireVerification` is set to `true` (which is the default)
 * and an unverified user attempts to authenticate.
 */
export type NotVerifiedError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type Notification = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    kind: NotificationKind;
    message: Scalars['String']['output'];
    readAt?: Maybe<Scalars['DateTime']['output']>;
    resolution?: Maybe<Scalars['String']['output']>;
    resolvedAt?: Maybe<Scalars['DateTime']['output']>;
    sourceId?: Maybe<Scalars['String']['output']>;
    sourceType: Scalars['String']['output'];
    status: NotificationStatus;
    title: Scalars['String']['output'];
};

export enum NotificationKind {
    Error = 'error',
    Info = 'info',
    Success = 'success',
    Warning = 'warning',
}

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

export enum NotificationStatus {
    Read = 'read',
    Resolved = 'resolved',
    Unread = 'unread',
}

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

export type Order = Node & {
    /** An order is active as long as the payment process has not been completed */
    active: Scalars['Boolean']['output'];
    billingAddress?: Maybe<OrderAddress>;
    /** True while the customer or staff may still cancel this order. */
    cancellable: Scalars['Boolean']['output'];
    /** A unique code for the Order */
    code: Scalars['String']['output'];
    /** An array of all coupon codes applied to the Order */
    couponCodes: Array<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    currencyCode: CurrencyCode;
    customFields?: Maybe<OrderCustomFields>;
    customer?: Maybe<Customer>;
    discounts: Array<Discount>;
    fulfillments?: Maybe<Array<Fulfillment>>;
    history: HistoryEntryList;
    id: Scalars['ID']['output'];
    /** Quantity changes after placing, only from documents reflected in accounting; never money */
    lineChanges: Array<OrderLineChange>;
    lines: Array<OrderLine>;
    /**
     * The date & time that the Order was placed, i.e. the Customer
     * completed the checkout and the Order is no longer "active"
     */
    orderPlacedAt?: Maybe<Scalars['DateTime']['output']>;
    payments?: Maybe<Array<Payment>>;
    /** Promotions applied to the order. Only gets populated after the payment process has completed. */
    promotions: Array<Promotion>;
    /** What can ship now from warehouse stock; the credit limit is judged on it. */
    shippableAmount: Scalars['Money']['output'];
    shipping: Scalars['Money']['output'];
    shippingAddress?: Maybe<OrderAddress>;
    shippingLines: Array<ShippingLine>;
    shippingWithTax: Scalars['Money']['output'];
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
    city?: Maybe<Scalars['String']['output']>;
    company?: Maybe<Scalars['String']['output']>;
    country?: Maybe<Scalars['String']['output']>;
    countryCode?: Maybe<Scalars['String']['output']>;
    customFields?: Maybe<Scalars['JSON']['output']>;
    fullName?: Maybe<Scalars['String']['output']>;
    phoneNumber?: Maybe<Scalars['String']['output']>;
    postalCode?: Maybe<Scalars['String']['output']>;
    province?: Maybe<Scalars['String']['output']>;
    streetLine1?: Maybe<Scalars['String']['output']>;
    streetLine2?: Maybe<Scalars['String']['output']>;
};

export enum OrderCancelOutcome {
    AlreadyCancelled = 'ALREADY_CANCELLED',
    Cancelled = 'CANCELLED',
    CancelRequested = 'CANCEL_REQUESTED',
}

export enum OrderCancelRefusalReason {
    InProgress = 'IN_PROGRESS',
    Paid = 'PAID',
    RegistrationRejected = 'REGISTRATION_REJECTED',
    Shipped = 'SHIPPED',
}

export type OrderCancelRefused = {
    message: Scalars['String']['output'];
    reason: OrderCancelRefusalReason;
};

export type OrderCancelResult = OrderCancelRefused | OrderCancelSuccess;

export type OrderCancelSuccess = {
    outcome: OrderCancelOutcome;
};

export type OrderCustomFields = {
    branchId?: Maybe<Scalars['String']['output']>;
    cancelRequestStatus?: Maybe<Scalars['String']['output']>;
    deliveryAddress?: Maybe<Scalars['String']['output']>;
    erpContractId?: Maybe<Scalars['String']['output']>;
    erpOrderStatus?: Maybe<Scalars['String']['output']>;
    erpPaidAmount?: Maybe<Scalars['Float']['output']>;
    erpRegistrationDocumentNumber?: Maybe<Scalars['String']['output']>;
    erpRegistrationStatus?: Maybe<Scalars['String']['output']>;
    erpRejectionReasonCode?: Maybe<Scalars['String']['output']>;
    erpRejectionReasonText?: Maybe<Scalars['String']['output']>;
    erpStatus?: Maybe<Scalars['String']['output']>;
    erpStatusAt?: Maybe<Scalars['DateTime']['output']>;
    isExternal?: Maybe<Scalars['Boolean']['output']>;
    latestFulfillmentState?: Maybe<Scalars['String']['output']>;
    paymentStatus?: Maybe<Scalars['String']['output']>;
    sourceOrderId?: Maybe<Scalars['String']['output']>;
    tradingPointId?: Maybe<Scalars['String']['output']>;
    uuid?: Maybe<Scalars['String']['output']>;
};

export type OrderFilterParameter = {
    _and?: InputMaybe<Array<OrderFilterParameter>>;
    _or?: InputMaybe<Array<OrderFilterParameter>>;
    /** An order is active as long as the payment process has not been completed */
    active?: InputMaybe<BooleanOperators>;
    branchId?: InputMaybe<StringOperators>;
    cancelRequestStatus?: InputMaybe<StringOperators>;
    /** True while the customer or staff may still cancel this order. */
    cancellable?: InputMaybe<BooleanOperators>;
    /** A unique code for the Order */
    code?: InputMaybe<StringOperators>;
    createdAt?: InputMaybe<DateOperators>;
    currencyCode?: InputMaybe<StringOperators>;
    deliveryAddress?: InputMaybe<StringOperators>;
    erpContractId?: InputMaybe<StringOperators>;
    erpOrderStatus?: InputMaybe<StringOperators>;
    erpPaidAmount?: InputMaybe<NumberOperators>;
    erpRegistrationDocumentNumber?: InputMaybe<StringOperators>;
    erpRegistrationStatus?: InputMaybe<StringOperators>;
    erpRejectionReasonCode?: InputMaybe<StringOperators>;
    erpRejectionReasonText?: InputMaybe<StringOperators>;
    erpStatus?: InputMaybe<StringOperators>;
    erpStatusAt?: InputMaybe<DateOperators>;
    id?: InputMaybe<IdOperators>;
    isExternal?: InputMaybe<BooleanOperators>;
    latestFulfillmentState?: InputMaybe<StringOperators>;
    /**
     * The date & time that the Order was placed, i.e. the Customer
     * completed the checkout and the Order is no longer "active"
     */
    orderPlacedAt?: InputMaybe<DateOperators>;
    paymentStatus?: InputMaybe<StringOperators>;
    /** What can ship now from warehouse stock; the credit limit is judged on it. */
    shippableAmount?: InputMaybe<NumberOperators>;
    shipping?: InputMaybe<NumberOperators>;
    shippingWithTax?: InputMaybe<NumberOperators>;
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
    compareAtPrice?: Maybe<Scalars['Int']['output']>;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<OrderLineCustomFields>;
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
    featuredAsset?: Maybe<Asset>;
    fulfillmentLines?: Maybe<Array<FulfillmentLine>>;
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
    /** True while stock for this line is held for the customer, by us or by the ERP. */
    reserved: Scalars['Boolean']['output'];
    /** Earliest end of the hold, when known. */
    reservedUntil?: Maybe<Scalars['DateTime']['output']>;
    /** More is ordered than the warehouses can give now. */
    shortOfStock: Scalars['Boolean']['output'];
    taxLines: Array<TaxLine>;
    taxRate: Scalars['Float']['output'];
    tierProgress?: Maybe<TierProgress>;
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

export type OrderLineChange = {
    /** Ordered plus all shown events */
    actual: Scalars['Float']['output'];
    events: Array<OrderLineChangeEvent>;
    orderLineId: Scalars['ID']['output'];
    ordered: Scalars['Float']['output'];
};

export type OrderLineChangeEvent = {
    documentDate?: Maybe<Scalars['DateTime']['output']>;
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
    manualUnitPrice?: Maybe<Scalars['Int']['output']>;
};

export type OrderLineCustomFieldsInput = {
    manualUnitPrice?: InputMaybe<Scalars['Int']['input']>;
};

export type OrderList = PaginatedList & {
    items: Array<Order>;
    totalItems: Scalars['Int']['output'];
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

/** Returned when attempting to modify the contents of an Order that is not in the `AddingItems` state. */
export type OrderModificationError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned when attempting to add a Payment to an Order that is not in the `ArrangingPayment` state. */
export type OrderPaymentStateError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type OrderSortParameter = {
    branchId?: InputMaybe<SortOrder>;
    cancelRequestStatus?: InputMaybe<SortOrder>;
    /** A unique code for the Order */
    code?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    deliveryAddress?: InputMaybe<SortOrder>;
    erpContractId?: InputMaybe<SortOrder>;
    erpOrderStatus?: InputMaybe<SortOrder>;
    erpPaidAmount?: InputMaybe<SortOrder>;
    erpRegistrationDocumentNumber?: InputMaybe<SortOrder>;
    erpRegistrationStatus?: InputMaybe<SortOrder>;
    erpRejectionReasonCode?: InputMaybe<SortOrder>;
    erpRejectionReasonText?: InputMaybe<SortOrder>;
    erpStatus?: InputMaybe<SortOrder>;
    erpStatusAt?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    isExternal?: InputMaybe<SortOrder>;
    latestFulfillmentState?: InputMaybe<SortOrder>;
    /**
     * The date & time that the Order was placed, i.e. the Customer
     * completed the checkout and the Order is no longer "active"
     */
    orderPlacedAt?: InputMaybe<SortOrder>;
    paymentStatus?: InputMaybe<SortOrder>;
    /** What can ship now from warehouse stock; the credit limit is judged on it. */
    shippableAmount?: InputMaybe<SortOrder>;
    shipping?: InputMaybe<SortOrder>;
    shippingWithTax?: InputMaybe<SortOrder>;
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
    previousStatus?: Maybe<Scalars['String']['output']>;
    reference?: Maybe<OrderStatusReferenceInfo>;
    status: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type OrderStatusInfo = {
    cancelled: Scalars['Boolean']['output'];
    code: Scalars['String']['output'];
    customerGroup: Scalars['String']['output'];
    customerVisible: Scalars['Boolean']['output'];
    description: Scalars['String']['output'];
    name: Scalars['String']['output'];
    rejected: Scalars['Boolean']['output'];
    terminal: Scalars['Boolean']['output'];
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

export enum OrderType {
    Aggregate = 'Aggregate',
    Regular = 'Regular',
    Seller = 'Seller',
}

export type PackagingLevel = {
    name: Scalars['String']['output'];
    ratioToBase: Scalars['Float']['output'];
};

export type PaginatedList = {
    items: Array<Node>;
    totalItems: Scalars['Int']['output'];
};

/** Returned when attempting to verify a customer account with a password, when a password has already been set. */
export type PasswordAlreadySetError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/**
 * Returned if the token used to reset a Customer's password is valid, but has
 * expired according to the `verificationTokenDuration` setting in the AuthOptions.
 */
export type PasswordResetTokenExpiredError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/**
 * Returned if the token used to reset a Customer's password is either
 * invalid or does not match any expected tokens.
 */
export type PasswordResetTokenInvalidError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/** Returned when attempting to register or verify a customer account where the given password fails password validation. */
export type PasswordValidationError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    validationErrorMessage: Scalars['String']['output'];
};

export type Payment = Node & {
    amount: Scalars['Money']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    errorMessage?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    metadata?: Maybe<Scalars['JSON']['output']>;
    method: Scalars['String']['output'];
    refunds: Array<Refund>;
    state: Scalars['String']['output'];
    transactionId?: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

export type PaymentAllocation = {
    amount: Scalars['Int']['output'];
    isAdvance: Scalars['Boolean']['output'];
    proformaInvoice?: Maybe<ProformaInvoice>;
};

export type PaymentAttempt = {
    allocations: Array<PaymentAllocation>;
    amount: Scalars['Int']['output'];
    channel: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    currencyCode: Scalars['String']['output'];
    disputes: Array<Dispute>;
    externalReference?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    order?: Maybe<ProformaInvoiceOrder>;
    orderId?: Maybe<Scalars['ID']['output']>;
    processingEvents: Array<PaymentProcessingEvent>;
    proformaInvoice?: Maybe<ProformaInvoice>;
    proformaInvoiceId?: Maybe<Scalars['ID']['output']>;
    refunds: Array<PaymentRefund>;
    status: Scalars['String']['output'];
};

export type PaymentAttemptList = {
    items: Array<PaymentAttempt>;
    totalItems: Scalars['Int']['output'];
};

/** Returned when a Payment is declined by the payment provider. */
export type PaymentDeclinedError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    paymentErrorMessage: Scalars['String']['output'];
};

/** Returned when a Payment fails due to an error. */
export type PaymentFailedError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
    paymentErrorMessage: Scalars['String']['output'];
};

/** Passed as input to the `addPaymentToOrder` mutation. */
export type PaymentInput = {
    /**
     * This field should contain arbitrary data passed to the specified PaymentMethodHandler's `createPayment()` method
     * as the "metadata" argument. For example, it could contain an ID for the payment and other
     * data generated by the payment provider.
     */
    metadata: Scalars['JSON']['input'];
    /** This field should correspond to the `code` property of a PaymentMethod. */
    method: Scalars['String']['input'];
};

export type PaymentListOptions = {
    channel?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type PaymentMethod = Node & {
    checker?: Maybe<ConfigurableOperation>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    handler: ConfigurableOperation;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    translations: Array<PaymentMethodTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type PaymentMethodQuote = {
    code: Scalars['String']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    eligibilityMessage?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    isEligible: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
};

export type PaymentMethodTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type PaymentProcessingEvent = {
    note?: Maybe<Scalars['String']['output']>;
    occurredAt: Scalars['DateTime']['output'];
    stage: Scalars['String']['output'];
};

export type PaymentRefund = {
    amount: Scalars['Int']['output'];
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    providerRefundId?: Maybe<Scalars['String']['output']>;
    reason: Scalars['String']['output'];
    status: Scalars['String']['output'];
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
export enum Permission {
    /** Adjust an order line price directly, as long as it stays at/above the floor price (layer 5 gate) */
    AdjustPriceWithinLimit = 'AdjustPriceWithinLimit',
    /** Authenticated means simply that the user is logged in */
    Authenticated = 'Authenticated',
    /** May be chosen as the assignee (the responsible person) of a sales territory; the territory pickers list only holders of this right (#433) */
    BeTerritoryAssignee = 'BeTerritoryAssignee',
    /** Run the bulk operation that extends the term of many contracts at once; each contract is checked against the actor scope (#469) */
    BulkRenewContracts = 'BulkRenewContracts',
    /** Cancel a pending order on behalf of a customer (refused once an order or sale exists in the ERP, see docs/order-contracts.md) */
    CancelOrder = 'CancelOrder',
    /** Confirm or release a manual order reservation (order-confirmation flow, see docs/order-flow.md) */
    ConfirmOrder = 'ConfirmOrder',
    /** Mark a cash or bank-transfer payment as received (settles the order payment, see docs/payments.md) */
    ConfirmPaymentReceived = 'ConfirmPaymentReceived',
    /** Grants permission to create Administrator */
    CreateAdministrator = 'CreateAdministrator',
    /** Grants permission to create ApiKey */
    CreateApiKey = 'CreateApiKey',
    /** Grants permission to create Asset */
    CreateAsset = 'CreateAsset',
    /** Grants permission to create Products, Facets, Assets, Collections */
    CreateCatalog = 'CreateCatalog',
    /** Grants permission to create Channel */
    CreateChannel = 'CreateChannel',
    /** Grants permission to create Collection */
    CreateCollection = 'CreateCollection',
    /** Grants permission to create Country */
    CreateCountry = 'CreateCountry',
    /** Grants permission to create Customer */
    CreateCustomer = 'CreateCustomer',
    /** Grants permission to create CustomerGroup */
    CreateCustomerGroup = 'CreateCustomerGroup',
    /** Grants permission to create Facet */
    CreateFacet = 'CreateFacet',
    /** Grants permission to create Order */
    CreateOrder = 'CreateOrder',
    /** Grants permission to create PaymentMethod */
    CreatePaymentMethod = 'CreatePaymentMethod',
    /** Grants permission to create Product */
    CreateProduct = 'CreateProduct',
    /** Grants permission to create Promotion */
    CreatePromotion = 'CreatePromotion',
    /** Grants permission to create Seller */
    CreateSeller = 'CreateSeller',
    /** Grants permission to create PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    CreateSettings = 'CreateSettings',
    /** Grants permission to create ShippingMethod */
    CreateShippingMethod = 'CreateShippingMethod',
    /** Grants permission to create StockLocation */
    CreateStockLocation = 'CreateStockLocation',
    /** Grants permission to create System */
    CreateSystem = 'CreateSystem',
    /** Grants permission to create Tag */
    CreateTag = 'CreateTag',
    /** Grants permission to create TaxCategory */
    CreateTaxCategory = 'CreateTaxCategory',
    /** Grants permission to create TaxRate */
    CreateTaxRate = 'CreateTaxRate',
    /** Grants permission to create Zone */
    CreateZone = 'CreateZone',
    /** Grants permission to delete Administrator */
    DeleteAdministrator = 'DeleteAdministrator',
    /** Grants permission to delete ApiKey */
    DeleteApiKey = 'DeleteApiKey',
    /** Grants permission to delete Asset */
    DeleteAsset = 'DeleteAsset',
    /** Grants permission to delete Products, Facets, Assets, Collections */
    DeleteCatalog = 'DeleteCatalog',
    /** Grants permission to delete Channel */
    DeleteChannel = 'DeleteChannel',
    /** Grants permission to delete Collection */
    DeleteCollection = 'DeleteCollection',
    /** Grants permission to delete Country */
    DeleteCountry = 'DeleteCountry',
    /** Grants permission to delete Customer */
    DeleteCustomer = 'DeleteCustomer',
    /** Grants permission to delete CustomerGroup */
    DeleteCustomerGroup = 'DeleteCustomerGroup',
    /** Grants permission to delete Facet */
    DeleteFacet = 'DeleteFacet',
    /** Grants permission to delete Order */
    DeleteOrder = 'DeleteOrder',
    /** Grants permission to delete PaymentMethod */
    DeletePaymentMethod = 'DeletePaymentMethod',
    /** Grants permission to delete Product */
    DeleteProduct = 'DeleteProduct',
    /** Grants permission to delete Promotion */
    DeletePromotion = 'DeletePromotion',
    /** Grants permission to delete Seller */
    DeleteSeller = 'DeleteSeller',
    /** Grants permission to delete PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    DeleteSettings = 'DeleteSettings',
    /** Grants permission to delete ShippingMethod */
    DeleteShippingMethod = 'DeleteShippingMethod',
    /** Grants permission to delete StockLocation */
    DeleteStockLocation = 'DeleteStockLocation',
    /** Grants permission to delete System */
    DeleteSystem = 'DeleteSystem',
    /** Grants permission to delete Tag */
    DeleteTag = 'DeleteTag',
    /** Grants permission to delete TaxCategory */
    DeleteTaxCategory = 'DeleteTaxCategory',
    /** Grants permission to delete TaxRate */
    DeleteTaxRate = 'DeleteTaxRate',
    /** Grants permission to delete Zone */
    DeleteZone = 'DeleteZone',
    /** Create and edit partners and link or unlink their counterparties inside the caller scope (#470) */
    EditPartners = 'EditPartners',
    /** Change a draft sales plan inside the caller scope: targets for department heads and above, own proposals for a manager */
    EditSalesPlans = 'EditSalesPlans',
    /** Create territories, add and close their members and set the assignee inside the caller scope; a manager only reads (#433) */
    EditTerritories = 'EditTerritories',
    /** Manage role scope configuration (departmentId/branchId, max scope per resource) */
    ManageAccessControl = 'ManageAccessControl',
    /** Decide who has an Administrator login at all — review ErpUser candidates, create an Administrator anchored on erpId, and manually activate/deactivate one (issue #119); distinct from ManageAccessControl, which is RBAC role/scope configuration once a login already exists */
    ManageAdministratorLifecycle = 'ManageAdministratorLifecycle',
    /** Read and change the consequence policy of each check (docs/checks-and-policies.md) */
    ManageCheckPolicies = 'ManageCheckPolicies',
    /** Upload, replace and delete the scan files of a visible counterparty's contracts (#405); reading them needs ReadCounterparty */
    ManageContractFiles = 'ManageContractFiles',
    /** Create and edit a counterparty's contracts in mivend (portal-owned fields only, never credit terms); scope as for the counterparty (#469) */
    ManageContracts = 'ManageContracts',
    /** Activate/deactivate a Counterparty's storefront portal login (Customer created from its phone/officialEmail) and view/deactivate its already-created portal sub-users (issue #120) — scoped via AccessScopeService.resolveCounterpartyScope, same own/department/all model as ReassignCounterpartyManager */
    ManageCounterpartyPortalAccess = 'ManageCounterpartyPortalAccess',
    /** Add/remove CounterpartyTeamMember rows (backup/observer) for a counterparty — same department/all scoping as ReassignCounterpartyManager, but for the additional team beyond the Owner */
    ManageCounterpartyTeam = 'ManageCounterpartyTeam',
    /** Read reconciliation discrepancies against Integration Service and manually trigger a re-check (issue #84) */
    ManageErpIntegration = 'ManageErpIntegration',
    /** Move counterparties between partners, split and merge partners and resolve partner reviews, each with a reason and an audit entry (#474) */
    ManagePartnerStructure = 'ManagePartnerStructure',
    /** Maintain the directory of sales channels in system settings: create, rename, activate and deactivate (#433) */
    ManageSalesChannels = 'ManageSalesChannels',
    /** Define the sales plan KPIs and the slice sets (focus brands, product groups, customer groups) with their dated members; managers only read the KPI names (#432) */
    ManageSalesPlanKpis = 'ManageSalesPlanKpis',
    /** Create, edit, delete team-wide table views and assign the team default view of a list */
    ManageSharedTableViews = 'ManageSharedTableViews',
    /** Grant/revoke visibility of other managers' clients and read the unsorted list (issue #123); a holder without ManageAccessControl can grant only managers they see themselves */
    ManageVisibilityGrants = 'ManageVisibilityGrants',
    /** Owner means the user owns this entity, e.g. a Customer's own Order */
    Owner = 'Owner',
    /** Public means any unauthenticated user may perform the operation */
    Public = 'Public',
    /** Grants permission to read Administrator */
    ReadAdministrator = 'ReadAdministrator',
    /** Read customer price types of every branch, beyond the branch allow-list */
    ReadAllCustomerPriceTypes = 'ReadAllCustomerPriceTypes',
    /** Open the Analytics section and its report catalog; rows of a report stay inside the viewer scope (#363) */
    ReadAnalytics = 'ReadAnalytics',
    /** Grants permission to read ApiKey */
    ReadApiKey = 'ReadApiKey',
    /** Grants permission to read Asset */
    ReadAsset = 'ReadAsset',
    /** Grants permission to read Products, Facets, Assets, Collections */
    ReadCatalog = 'ReadCatalog',
    /** Read the change journal (who changed which entity, when, before/after values); entity scope still applies */
    ReadChangeJournal = 'ReadChangeJournal',
    /** Grants permission to read Channel */
    ReadChannel = 'ReadChannel',
    /** Read stored check results and the registered check definitions */
    ReadCheckResults = 'ReadCheckResults',
    /** Grants permission to read Collection */
    ReadCollection = 'ReadCollection',
    /** Read confidential price types (purchase price, floor price) and values derived from them (layer 4) */
    ReadConfidentialPriceTypes = 'ReadConfidentialPriceTypes',
    /** Read counterparty records (scope resolved separately by AccessScopeService) */
    ReadCounterparty = 'ReadCounterparty',
    /** Read a counterparty's creditLimit/creditBalance (financial data, layer 4 redaction) */
    ReadCounterpartyCredit = 'ReadCounterpartyCredit',
    /** Grants permission to read Country */
    ReadCountry = 'ReadCountry',
    /** Grants permission to read Customer */
    ReadCustomer = 'ReadCustomer',
    /** Grants permission to read CustomerGroup */
    ReadCustomerGroup = 'ReadCustomerGroup',
    /** Grants permission to read DashboardGlobalViews */
    ReadDashboardGlobalViews = 'ReadDashboardGlobalViews',
    /** See powers of attorney whose contract the ERP deleted (marked as such); without it those rows are hidden from the list (#333) */
    ReadDeletedContractPowerOfAttorney = 'ReadDeletedContractPowerOfAttorney',
    /** Read the generic entity-version audit trail (who changed what, when) — leadership roles only, distinct from the operational edit permissions on the versioned entities themselves */
    ReadEntityHistory = 'ReadEntityHistory',
    /** Open the read-only exchange health views (data drift, ERP reconciliation, inbox issues, integration health, outbound problems); no replay, dismiss, requeue or rebuild (#409) */
    ReadExchangeHealth = 'ReadExchangeHealth',
    /** Grants permission to read Facet */
    ReadFacet = 'ReadFacet',
    /** Open a manager's analytics card (sales, receivables, lost customers, dynamics); whose card is decided by the team visibility and counterparty scopes (#362) */
    ReadManagerCard = 'ReadManagerCard',
    /** Grants permission to read Order */
    ReadOrder = 'ReadOrder',
    /** Open the partners (commercial relationships grouping counterparties) owned by the caller or the reporting subtree, or all (resource partner) (#470) */
    ReadPartners = 'ReadPartners',
    /** Read payment records for the manager portal — a resource derived from ProformaInvoice, scoped the same way (AccessScopeService.resolveProformaInvoiceScope) */
    ReadPayment = 'ReadPayment',
    /** Grants permission to read PaymentMethod */
    ReadPaymentMethod = 'ReadPaymentMethod',
    /** Grants permission to read Product */
    ReadProduct = 'ReadProduct',
    /** Read proforma invoice records for the manager portal (scope resolved separately by AccessScopeService.resolveProformaInvoiceScope) */
    ReadProformaInvoice = 'ReadProformaInvoice',
    /** Grants permission to read Promotion */
    ReadPromotion = 'ReadPromotion',
    /** Open the sales plans inside the caller scope (own lines, the reporting team or all, resource salesPlan); plan against fact needs ReadAnalytics too */
    ReadSalesPlans = 'ReadSalesPlans',
    /** Grants permission to read Seller */
    ReadSeller = 'ReadSeller',
    /** Grants permission to read PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    ReadSettings = 'ReadSettings',
    /** Read the ERP settlement documents (sales invoices, payments, returns) of the counterparties the caller may see; no credit limits or balances */
    ReadSettlementDocument = 'ReadSettlementDocument',
    /** Grants permission to read ShippingMethod */
    ReadShippingMethod = 'ReadShippingMethod',
    /** Grants permission to read StockLocation */
    ReadStockLocation = 'ReadStockLocation',
    /** Grants permission to read System */
    ReadSystem = 'ReadSystem',
    /** Grants permission to read Tag */
    ReadTag = 'ReadTag',
    /** Grants permission to read TaxCategory */
    ReadTaxCategory = 'ReadTaxCategory',
    /** Grants permission to read TaxRate */
    ReadTaxRate = 'ReadTaxRate',
    /** Open the sales territories inside the caller scope (assigned to the caller, the department subtree or all, resource territory) (#433) */
    ReadTerritories = 'ReadTerritories',
    /** Grants permission to read Zone */
    ReadZone = 'ReadZone',
    /** Change a counterparty's assignedManagerId — department-head only within their own department, portal-admin unrestricted (see manager-portal-concept.md §3.3) */
    ReassignCounterpartyManager = 'ReassignCounterpartyManager',
    /** Requeue failed and rebuild skipped outbound integration events (issue #200); a write action, separate from the read-only ManageErpIntegration health views */
    RecoverIntegrationEvents = 'RecoverIntegrationEvents',
    /** Leave counterparties without a primary manager (the client then follows the ERP's manager again) — general director by default, one operation with its own confirmation (#366) */
    RemoveCounterpartyManager = 'RemoveCounterpartyManager',
    /** Create a credit-term approval request (layer 5) */
    RequestCreditTermApproval = 'RequestCreditTermApproval',
    /** Create/renew a standing discount grant approval request (layer 5) */
    RequestDiscountGrantApproval = 'RequestDiscountGrantApproval',
    /** Create a one-off price adjustment approval request (layer 5) */
    RequestPriceAdjustmentApproval = 'RequestPriceAdjustmentApproval',
    /** Send a draft sales plan to the external approvals service; the decision itself belongs to that service, not to a mivend right */
    SubmitSalesPlans = 'SubmitSalesPlans',
    /** SuperAdmin has unrestricted access to all operations */
    SuperAdmin = 'SuperAdmin',
    /** Grants permission to update Administrator */
    UpdateAdministrator = 'UpdateAdministrator',
    /** Grants permission to update ApiKey */
    UpdateApiKey = 'UpdateApiKey',
    /** Grants permission to update Asset */
    UpdateAsset = 'UpdateAsset',
    /** Grants permission to update Products, Facets, Assets, Collections */
    UpdateCatalog = 'UpdateCatalog',
    /** Grants permission to update Channel */
    UpdateChannel = 'UpdateChannel',
    /** Grants permission to update Collection */
    UpdateCollection = 'UpdateCollection',
    /** Grants permission to update Country */
    UpdateCountry = 'UpdateCountry',
    /** Grants permission to update Customer */
    UpdateCustomer = 'UpdateCustomer',
    /** Grants permission to update CustomerGroup */
    UpdateCustomerGroup = 'UpdateCustomerGroup',
    /** Grants permission to update Facet */
    UpdateFacet = 'UpdateFacet',
    /** Grants permission to update GlobalSettings */
    UpdateGlobalSettings = 'UpdateGlobalSettings',
    /** Grants permission to update Order */
    UpdateOrder = 'UpdateOrder',
    /** Grants permission to update PaymentMethod */
    UpdatePaymentMethod = 'UpdatePaymentMethod',
    /** Grants permission to update Product */
    UpdateProduct = 'UpdateProduct',
    /** Grants permission to update Promotion */
    UpdatePromotion = 'UpdatePromotion',
    /** Grants permission to update Seller */
    UpdateSeller = 'UpdateSeller',
    /** Grants permission to update PaymentMethods, ShippingMethods, TaxCategories, TaxRates, Zones, Countries, System & GlobalSettings */
    UpdateSettings = 'UpdateSettings',
    /** Grants permission to update ShippingMethod */
    UpdateShippingMethod = 'UpdateShippingMethod',
    /** Grants permission to update StockLocation */
    UpdateStockLocation = 'UpdateStockLocation',
    /** Grants permission to update System */
    UpdateSystem = 'UpdateSystem',
    /** Grants permission to update Tag */
    UpdateTag = 'UpdateTag',
    /** Grants permission to update TaxCategory */
    UpdateTaxCategory = 'UpdateTaxCategory',
    /** Grants permission to update TaxRate */
    UpdateTaxRate = 'UpdateTaxRate',
    /** Grants permission to update Zone */
    UpdateZone = 'UpdateZone',
    /** Grants permission to write DashboardGlobalViews */
    WriteDashboardGlobalViews = 'WriteDashboardGlobalViews',
}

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

export type Product = Node & {
    assets: Array<Asset>;
    collections: Array<Collection>;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<ProductCustomFields>;
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    facetValues: Array<FacetValue>;
    featuredAsset?: Maybe<Asset>;
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    manufacturer?: Maybe<ProductManufacturer>;
    name: Scalars['String']['output'];
    optionGroups: Array<ProductOptionGroup>;
    /** Product-owned packaging units (pack, pallet), smallest first. */
    packagingLevels: Array<PackagingLevel>;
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

export type ProductCustomFields = {
    externalId?: Maybe<Scalars['String']['output']>;
    fullName?: Maybe<Scalars['String']['output']>;
    manufacturerPartNumber?: Maybe<Scalars['String']['output']>;
    onSale?: Maybe<Scalars['Boolean']['output']>;
};

export type ProductFilterParameter = {
    _and?: InputMaybe<Array<ProductFilterParameter>>;
    _or?: InputMaybe<Array<ProductFilterParameter>>;
    createdAt?: InputMaybe<DateOperators>;
    description?: InputMaybe<StringOperators>;
    enabled?: InputMaybe<BooleanOperators>;
    externalId?: InputMaybe<StringOperators>;
    fullName?: InputMaybe<StringOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    manufacturerPartNumber?: InputMaybe<StringOperators>;
    name?: InputMaybe<StringOperators>;
    onSale?: InputMaybe<BooleanOperators>;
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

export type ProductManufacturer = {
    id: Scalars['ID']['output'];
    name?: Maybe<Scalars['String']['output']>;
};

export type ProductOption = Node & {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    group: ProductOptionGroup;
    groupId: Scalars['ID']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    translations: Array<ProductOptionTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductOptionGroup = Node & {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    options: Array<ProductOption>;
    /** The number of products that use this option group */
    productCount: Scalars['Int']['output'];
    translations: Array<ProductOptionGroupTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductOptionGroupTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductOptionTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductSortParameter = {
    createdAt?: InputMaybe<SortOrder>;
    description?: InputMaybe<SortOrder>;
    externalId?: InputMaybe<SortOrder>;
    fullName?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    manufacturerPartNumber?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    onSale?: InputMaybe<SortOrder>;
    slug?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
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

export type ProductVariant = Node & {
    assets: Array<Asset>;
    /** False when the variant has no organization (seller of record) and cannot be ordered. */
    availableForOrder: Scalars['Boolean']['output'];
    compareAtPrice?: Maybe<Scalars['Int']['output']>;
    createdAt: Scalars['DateTime']['output'];
    currencyCode: CurrencyCode;
    customFields?: Maybe<ProductVariantCustomFields>;
    customerPrice?: Maybe<Scalars['Int']['output']>;
    discountTiers: Array<DiscountTier>;
    facetValues: Array<FacetValue>;
    featuredAsset?: Maybe<Asset>;
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    options: Array<ProductOption>;
    price: Scalars['Money']['output'];
    priceWithTax: Scalars['Money']['output'];
    product: Product;
    productId: Scalars['ID']['output'];
    sku: Scalars['String']['output'];
    stockLevel: Scalars['String']['output'];
    taxCategory: TaxCategory;
    taxRateApplied: TaxRate;
    tierProgress?: Maybe<TierProgress>;
    translations: Array<ProductVariantTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type ProductVariantCustomFields = {
    multiplicity?: Maybe<Scalars['Int']['output']>;
    organizationId?: Maybe<Scalars['Int']['output']>;
    unitName?: Maybe<Scalars['String']['output']>;
    unitRatioToBase?: Maybe<Scalars['Float']['output']>;
    unitVolumeM3?: Maybe<Scalars['Float']['output']>;
    unitWeightKg?: Maybe<Scalars['Float']['output']>;
    weight?: Maybe<Scalars['Float']['output']>;
};

export type ProductVariantFilterParameter = {
    _and?: InputMaybe<Array<ProductVariantFilterParameter>>;
    _or?: InputMaybe<Array<ProductVariantFilterParameter>>;
    /** False when the variant has no organization (seller of record) and cannot be ordered. */
    availableForOrder?: InputMaybe<BooleanOperators>;
    compareAtPrice?: InputMaybe<NumberOperators>;
    createdAt?: InputMaybe<DateOperators>;
    currencyCode?: InputMaybe<StringOperators>;
    customerPrice?: InputMaybe<NumberOperators>;
    id?: InputMaybe<IdOperators>;
    languageCode?: InputMaybe<StringOperators>;
    multiplicity?: InputMaybe<NumberOperators>;
    name?: InputMaybe<StringOperators>;
    organizationId?: InputMaybe<NumberOperators>;
    price?: InputMaybe<NumberOperators>;
    priceWithTax?: InputMaybe<NumberOperators>;
    productId?: InputMaybe<IdOperators>;
    sku?: InputMaybe<StringOperators>;
    stockLevel?: InputMaybe<StringOperators>;
    unitName?: InputMaybe<StringOperators>;
    unitRatioToBase?: InputMaybe<NumberOperators>;
    unitVolumeM3?: InputMaybe<NumberOperators>;
    unitWeightKg?: InputMaybe<NumberOperators>;
    updatedAt?: InputMaybe<DateOperators>;
    weight?: InputMaybe<NumberOperators>;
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

export type ProductVariantSortParameter = {
    compareAtPrice?: InputMaybe<SortOrder>;
    createdAt?: InputMaybe<SortOrder>;
    customerPrice?: InputMaybe<SortOrder>;
    id?: InputMaybe<SortOrder>;
    multiplicity?: InputMaybe<SortOrder>;
    name?: InputMaybe<SortOrder>;
    organizationId?: InputMaybe<SortOrder>;
    price?: InputMaybe<SortOrder>;
    priceWithTax?: InputMaybe<SortOrder>;
    productId?: InputMaybe<SortOrder>;
    sku?: InputMaybe<SortOrder>;
    stockLevel?: InputMaybe<SortOrder>;
    unitName?: InputMaybe<SortOrder>;
    unitRatioToBase?: InputMaybe<SortOrder>;
    unitVolumeM3?: InputMaybe<SortOrder>;
    unitWeightKg?: InputMaybe<SortOrder>;
    updatedAt?: InputMaybe<SortOrder>;
    weight?: InputMaybe<SortOrder>;
};

export type ProductVariantTranslation = {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ProformaInvoice = {
    amount: Scalars['Int']['output'];
    /** Set only on contract payment kinds. */
    contractName?: Maybe<Scalars['String']['output']>;
    currencyCode: Scalars['String']['output'];
    /** User-facing status: current | superseded | cancelled. Never 'paid': payment is shown at order level. */
    displayStatus: Scalars['String']['output'];
    /** The printable document of this snapshot; null until the document row exists. */
    document?: Maybe<Document>;
    /** Pay-by date of this version: issue date plus the branch's payment term. */
    dueDate: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    /** When this version was issued; each version has its own date. */
    issuedAt: Scalars['DateTime']['output'];
    /** order-placed | order-changed | by-shipment | debt-repayment | advance */
    kind: Scalars['String']['output'];
    lines: Array<ProformaInvoiceLine>;
    number: Scalars['String']['output'];
    order?: Maybe<ProformaInvoiceOrder>;
    /** Current order content minus this paid snapshot; null unless the order changed after payment. */
    orderChangedDifference?: Maybe<Scalars['Int']['output']>;
    /** Null for contract payment kinds (debt-repayment, advance). */
    orderId?: Maybe<Scalars['ID']['output']>;
    organizationId: Scalars['ID']['output'];
    /** ERP sales invoice (realization) number; set only on a by-shipment version. */
    salesInvoiceNumber?: Maybe<Scalars['String']['output']>;
    seller?: Maybe<ProformaInvoiceSeller>;
    status: Scalars['String']['output'];
    supersededBy?: Maybe<ProformaInvoiceVersionRef>;
    supersedes?: Maybe<ProformaInvoiceVersionRef>;
    uuid: Scalars['String']['output'];
    version: Scalars['Int']['output'];
};

export type ProformaInvoiceLine = {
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
    orderCode?: InputMaybe<Scalars['String']['input']>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    status?: InputMaybe<Scalars['String']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type ProformaInvoiceOrder = {
    code: Scalars['String']['output'];
    id: Scalars['ID']['output'];
};

/** Seller requisites of the organization that issued a proforma invoice. */
export type ProformaInvoiceSeller = {
    bankAccount?: Maybe<Scalars['String']['output']>;
    bankBik?: Maybe<Scalars['String']['output']>;
    bankName?: Maybe<Scalars['String']['output']>;
    correspondentAccount?: Maybe<Scalars['String']['output']>;
    inn?: Maybe<Scalars['String']['output']>;
    kpp?: Maybe<Scalars['String']['output']>;
    legalAddress?: Maybe<Scalars['String']['output']>;
    legalName: Scalars['String']['output'];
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
    couponCode?: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    enabled: Scalars['Boolean']['output'];
    endsAt?: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    perCustomerUsageLimit?: Maybe<Scalars['Int']['output']>;
    startsAt?: Maybe<Scalars['DateTime']['output']>;
    translations: Array<PromotionTranslation>;
    updatedAt: Scalars['DateTime']['output'];
    usageLimit?: Maybe<Scalars['Int']['output']>;
};

export type PromotionList = PaginatedList & {
    items: Array<Promotion>;
    totalItems: Scalars['Int']['output'];
};

export type PromotionTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type Province = Node &
    Region & {
        code: Scalars['String']['output'];
        createdAt: Scalars['DateTime']['output'];
        customFields?: Maybe<Scalars['JSON']['output']>;
        enabled: Scalars['Boolean']['output'];
        id: Scalars['ID']['output'];
        languageCode: LanguageCode;
        name: Scalars['String']['output'];
        parent?: Maybe<Region>;
        parentId?: Maybe<Scalars['ID']['output']>;
        translations: Array<RegionTranslation>;
        type: Scalars['String']['output'];
        updatedAt: Scalars['DateTime']['output'];
    };

export type ProvinceList = PaginatedList & {
    items: Array<Province>;
    totalItems: Scalars['Int']['output'];
};

export type PublicPaymentMethod = {
    code: Scalars['String']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    description?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    translations: Array<PaymentMethodTranslation>;
};

export type PublicShippingMethod = {
    code: Scalars['String']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    description?: Maybe<Scalars['String']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    translations: Array<ShippingMethodTranslation>;
};

export type Query = {
    /** The active Channel */
    activeChannel: Channel;
    /** The active Customer */
    activeCustomer?: Maybe<Customer>;
    /**
     * The active Order. Will be `null` until an Order is created via `addItemToOrder`. Once an Order reaches the
     * state of `PaymentAuthorized` or `PaymentSettled`, then that Order is no longer considered "active" and this
     * query will once again return `null`.
     */
    activeOrder?: Maybe<Order>;
    /** Get active payment methods */
    activePaymentMethods: Array<Maybe<PublicPaymentMethod>>;
    /** Get active shipping methods */
    activeShippingMethods: Array<Maybe<PublicShippingMethod>>;
    /** An array of supported Countries */
    availableCountries: Array<Country>;
    /** Returns a Collection either by its id or slug. If neither 'id' nor 'slug' is specified, an error will result. */
    collection?: Maybe<Collection>;
    /** A list of Collections available to the shop */
    collections: CollectionList;
    /** Share of the credit limit, in percent, from which it counts as nearly used */
    creditWarningPercent: Scalars['Int']['output'];
    deferredCreditPreview: DeferredCreditPreview;
    /** Returns a list of payment methods and their eligibility based on the current active Order */
    eligiblePaymentMethods: Array<PaymentMethodQuote>;
    /** Returns a list of eligible shipping methods based on the current active Order */
    eligibleShippingMethods: Array<ShippingMethodQuote>;
    /** Returns a Facet by its id */
    facet?: Maybe<Facet>;
    /** A list of Facets available to the shop */
    facets: FacetList;
    geoConfig: GeoConfig;
    legalAcceptanceHistory: LegalAcceptanceList;
    legalConsentOffer: Array<LegalConsentOffer>;
    legalDocument?: Maybe<LegalDocument>;
    legalDocumentStatus: Array<LegalDocumentStatus>;
    /** Returns information about the current authenticated User */
    me?: Maybe<CurrentUser>;
    multiplicityEnforced: Scalars['Boolean']['output'];
    myAdvanceBalance: Array<MoneyAmount>;
    myContractFiles: ShopContractFilePage;
    myContracts: Array<ShopContract>;
    myDocuments: DocumentList;
    myHiddenTradingPoints: Array<TradingPoint>;
    myOrders: OrderList;
    myPayments: PaymentAttemptList;
    myProformaInvoices: ProformaInvoiceList;
    mySessions: Array<SessionSummary>;
    mySignInSettings: SignInSettings;
    myTradingPoints: Array<TradingPoint>;
    newArrivalProductIds: Array<Scalars['ID']['output']>;
    /** Returns the possible next states that the activeOrder can transition to */
    nextOrderStates: Array<Scalars['String']['output']>;
    /** The calling customer's own notifications, newest first, server-paginated (issue #87). */
    notifications: NotificationList;
    /**
     * Returns an Order based on the id. Note that in the Shop API, only orders belonging to the
     * currently-authenticated User may be queried.
     */
    order?: Maybe<Order>;
    /**
     * Returns an Order based on the order `code`. For guest Orders (i.e. Orders placed by non-authenticated Customers)
     * this query will only return the Order within 2 hours of the Order being placed. This allows an Order confirmation
     * screen to be shown immediately after completion of a guest checkout, yet prevents security risks of allowing
     * general anonymous access to Order data.
     */
    orderByCode?: Maybe<Order>;
    orderStatuses: Array<OrderStatusInfo>;
    packagesOnlySales: Scalars['Boolean']['output'];
    payment?: Maybe<PaymentAttempt>;
    /** True only where the demo payment stub is enabled (never in production); gates payProformaInvoice. */
    paymentStubAvailable: Scalars['Boolean']['output'];
    popularProductIds: Array<Scalars['ID']['output']>;
    /** Get a Product either by id or slug. If neither 'id' nor 'slug' is specified, an error will result. */
    product?: Maybe<Product>;
    /** Get a list of Products */
    products: ProductList;
    proformaInvoice?: Maybe<ProformaInvoice>;
    reverseGeocode?: Maybe<Scalars['String']['output']>;
    saleProductIds: Array<Scalars['ID']['output']>;
    /** Search Products based on the criteria set by the `SearchInput` */
    search: SearchResponse;
    searchAddress: Array<AddressSuggestion>;
    searchCapabilities: SearchCapabilities;
    settlementBalances: Array<SettlementBalanceCard>;
    settlementDocuments: SettlementDocumentPage;
    signInCaptchaRequirement: SignInCaptchaRequirement;
    siteDefaultLanguage?: Maybe<Scalars['String']['output']>;
    suggestAddress: Array<Scalars['String']['output']>;
    tradingPoint?: Maybe<TradingPoint>;
    twoFactorRequired: Scalars['Boolean']['output'];
    twoFactorStatus: TwoFactorStatus;
};

export type QueryCollectionArgs = {
    id?: InputMaybe<Scalars['ID']['input']>;
    slug?: InputMaybe<Scalars['String']['input']>;
};

export type QueryCollectionsArgs = {
    options?: InputMaybe<CollectionListOptions>;
};

export type QueryFacetArgs = {
    id: Scalars['ID']['input'];
};

export type QueryFacetsArgs = {
    options?: InputMaybe<FacetListOptions>;
};

export type QueryLegalAcceptanceHistoryArgs = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryLegalDocumentArgs = {
    kind: Scalars['String']['input'];
    locale?: InputMaybe<Scalars['String']['input']>;
};

export type QueryMyContractFilesArgs = {
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryMyDocumentsArgs = {
    options?: InputMaybe<DocumentListOptions>;
};

export type QueryMyOrdersArgs = {
    options?: InputMaybe<OrderListOptions>;
    search?: InputMaybe<Scalars['String']['input']>;
};

export type QueryMyPaymentsArgs = {
    options?: InputMaybe<PaymentListOptions>;
};

export type QueryMyProformaInvoicesArgs = {
    options?: InputMaybe<ProformaInvoiceListOptions>;
};

export type QueryNewArrivalProductIdsArgs = {
    sinceDays?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryNotificationsArgs = {
    options?: InputMaybe<NotificationListOptions>;
};

export type QueryOrderArgs = {
    id: Scalars['ID']['input'];
};

export type QueryOrderByCodeArgs = {
    code: Scalars['String']['input'];
};

export type QueryPaymentArgs = {
    id: Scalars['ID']['input'];
};

export type QueryPopularProductIdsArgs = {
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QueryProductArgs = {
    id?: InputMaybe<Scalars['ID']['input']>;
    slug?: InputMaybe<Scalars['String']['input']>;
};

export type QueryProductsArgs = {
    options?: InputMaybe<ProductListOptions>;
};

export type QueryProformaInvoiceArgs = {
    id: Scalars['ID']['input'];
};

export type QueryReverseGeocodeArgs = {
    latitude: Scalars['Float']['input'];
    longitude: Scalars['Float']['input'];
    provider?: InputMaybe<Scalars['String']['input']>;
};

export type QuerySaleProductIdsArgs = {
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

export type QuerySettlementBalancesArgs = {
    contractId?: InputMaybe<Scalars['String']['input']>;
    organizationId?: InputMaybe<Scalars['String']['input']>;
};

export type QuerySettlementDocumentsArgs = {
    filter?: InputMaybe<SettlementDocumentFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
};

export type QuerySignInCaptchaRequirementArgs = {
    login: Scalars['String']['input'];
};

export type QuerySuggestAddressArgs = {
    query: Scalars['String']['input'];
};

export type QueryTradingPointArgs = {
    id: Scalars['ID']['input'];
};

export type RefreshCustomerVerificationResult = NativeAuthStrategyError | Success;

export type Refund = Node & {
    adjustment: Scalars['Money']['output'];
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    items: Scalars['Money']['output'];
    lines: Array<RefundLine>;
    metadata?: Maybe<Scalars['JSON']['output']>;
    method?: Maybe<Scalars['String']['output']>;
    paymentId: Scalars['ID']['output'];
    reason?: Maybe<Scalars['String']['output']>;
    shipping: Scalars['Money']['output'];
    state: Scalars['String']['output'];
    total: Scalars['Money']['output'];
    transactionId?: Maybe<Scalars['String']['output']>;
    updatedAt: Scalars['DateTime']['output'];
};

export type RefundLine = {
    orderLine: OrderLine;
    orderLineId: Scalars['ID']['output'];
    quantity: Scalars['Int']['output'];
    refund: Refund;
    refundId: Scalars['ID']['output'];
};

export type Region = {
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    enabled: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    parent?: Maybe<Region>;
    parentId?: Maybe<Scalars['ID']['output']>;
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

export type RegisterCustomerAccountResult =
    | MissingPasswordError
    | NativeAuthStrategyError
    | PasswordValidationError
    | Success;

export type RegisterCustomerInput = {
    emailAddress: Scalars['String']['input'];
    firstName?: InputMaybe<Scalars['String']['input']>;
    lastName?: InputMaybe<Scalars['String']['input']>;
    password?: InputMaybe<Scalars['String']['input']>;
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    title?: InputMaybe<Scalars['String']['input']>;
};

export type RelationCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    entity: Scalars['String']['output'];
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    scalarFields: Array<Scalars['String']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type RemoveOrderItemsResult = Order | OrderInterceptorError | OrderModificationError;

export type RequestPasswordResetResult = NativeAuthStrategyError | Success;

export type RequestTwoFactorRecoveryResult = TwoFactorError | TwoFactorRecoveryRequested;

export type RequestUpdateCustomerEmailAddressResult =
    | EmailAddressConflictError
    | InvalidCredentialsError
    | NativeAuthStrategyError
    | Success;

export type ResetPasswordResult =
    | CurrentUser
    | NativeAuthStrategyError
    | NotVerifiedError
    | PasswordResetTokenExpiredError
    | PasswordResetTokenInvalidError
    | PasswordValidationError;

export type Role = Node & {
    channels: Array<Channel>;
    code: Scalars['String']['output'];
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    permissions: Array<Permission>;
    updatedAt: Scalars['DateTime']['output'];
};

export type RoleList = PaginatedList & {
    items: Array<Role>;
    totalItems: Scalars['Int']['output'];
};

export type SearchCapabilities = {
    priceRange: Scalars['Boolean']['output'];
    sortKeys: Array<Scalars['String']['output']>;
    /** False on the internal backend, which accepts and ignores characteristicFilters. */
    typedCharacteristicFilters: Scalars['Boolean']['output'];
};

/** Products matched by an article, part number, manufacturer code, cross reference or code prefix, disjoint and excluded from the full-text items. */
export type SearchCodeMatches = {
    items: Array<SearchResult>;
    total: Scalars['Int']['output'];
};

export type SearchInput = {
    characteristicFilters?: InputMaybe<Array<CharacteristicFilterInput>>;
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
    characteristicKinds: Array<CharacteristicKindFacet>;
    collections: Array<CollectionResult>;
    crossMatches?: Maybe<SearchCodeMatches>;
    facetValues: Array<FacetValueResult>;
    items: Array<SearchResult>;
    manufacturerCodeMatches?: Maybe<SearchCodeMatches>;
    partNumberMatches?: Maybe<SearchCodeMatches>;
    prefixMatches?: Maybe<SearchCodeMatches>;
    prices: SearchResponsePriceData;
    skuMatches?: Maybe<SearchCodeMatches>;
    totalItems: Scalars['Int']['output'];
};

export type SearchResponsePriceData = {
    buckets: Array<PriceRangeBucket>;
    bucketsWithTax: Array<PriceRangeBucket>;
    range: PriceRange;
    rangeWithTax: PriceRange;
};

export type SearchResult = {
    /** An array of ids of the Collections in which this result appears */
    collectionIds: Array<Scalars['ID']['output']>;
    compareAtPrice?: Maybe<Scalars['Int']['output']>;
    currencyCode: CurrencyCode;
    /** @deprecated Use customProductMappings or customProductVariantMappings */
    customMappings: CustomProductMappings;
    customProductMappings: CustomProductMappings;
    customerPrice?: Maybe<Scalars['Int']['output']>;
    description: Scalars['String']['output'];
    discountTiers: Array<DiscountTier>;
    facetIds: Array<Scalars['ID']['output']>;
    facetValueIds: Array<Scalars['ID']['output']>;
    /** Preview URLs of all the product's photos in gallery order (max 10), for catalog carousels. */
    galleryPreviews: Array<Scalars['String']['output']>;
    inStock?: Maybe<Scalars['Boolean']['output']>;
    manufacturer?: Maybe<ProductManufacturer>;
    /** Why the hit matched; the internal backend fills it for article matches only. */
    matchReasons?: Maybe<Array<Scalars['String']['output']>>;
    /** Order quantity step of the variant, in base units. */
    multiplicity?: Maybe<Scalars['Int']['output']>;
    /** Product-owned packaging units (pack, pallet), smallest first. */
    packagingLevels: Array<PackagingLevel>;
    price: SearchResultPrice;
    priceWithTax: SearchResultPrice;
    productAsset?: Maybe<SearchResultAsset>;
    productId: Scalars['ID']['output'];
    productName: Scalars['String']['output'];
    productVariantAsset?: Maybe<SearchResultAsset>;
    productVariantId: Scalars['ID']['output'];
    productVariantName: Scalars['String']['output'];
    /** A relevance score for the result. Differs between database implementations */
    score: Scalars['Float']['output'];
    sku: Scalars['String']['output'];
    slug: Scalars['String']['output'];
    stockLevel: Scalars['String']['output'];
    /** Name and ratio to base of the variant's default sales unit. */
    unitName?: Maybe<Scalars['String']['output']>;
    unitRatioToBase?: Maybe<Scalars['Float']['output']>;
};

export type SearchResultAsset = {
    focalPoint?: Maybe<Coordinate>;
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
    customFields?: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type SessionSummary = {
    createdAt: Scalars['DateTime']['output'];
    current: Scalars['Boolean']['output'];
    deviceLabel: Scalars['String']['output'];
    expires: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    userAgent?: Maybe<Scalars['String']['output']>;
};

export type SetCustomerForOrderResult =
    | AlreadyLoggedInError
    | EmailAddressConflictError
    | GuestCheckoutError
    | NoActiveOrderError
    | Order;

export type SetOrderShippingMethodResult =
    | IneligibleShippingMethodError
    | NoActiveOrderError
    | Order
    | OrderModificationError;

export type SettlementBalanceCard = {
    contractId?: Maybe<Scalars['String']['output']>;
    contractName?: Maybe<Scalars['String']['output']>;
    currency: Scalars['String']['output'];
    currentBalance: Scalars['Money']['output'];
    openingBalance: Scalars['Money']['output'];
    organizationId: Scalars['String']['output'];
    organizationName?: Maybe<Scalars['String']['output']>;
    overdue: Scalars['Money']['output'];
    unexplained: Scalars['Money']['output'];
};

export type SettlementDocumentFilter = {
    category?: InputMaybe<Scalars['String']['input']>;
    contractId?: InputMaybe<Scalars['String']['input']>;
    dateFrom?: InputMaybe<Scalars['String']['input']>;
    dateTo?: InputMaybe<Scalars['String']['input']>;
    organizationId?: InputMaybe<Scalars['String']['input']>;
    overdueOnly?: InputMaybe<Scalars['Boolean']['input']>;
    search?: InputMaybe<Scalars['String']['input']>;
    unpaidOnly?: InputMaybe<Scalars['Boolean']['input']>;
};

export type SettlementDocumentPage = {
    hiddenSummary: Array<SettlementHiddenSummary>;
    items: Array<SettlementDocumentRow>;
    totalItems: Scalars['Int']['output'];
};

export type SettlementDocumentRow = {
    amount: Scalars['Money']['output'];
    category: Scalars['String']['output'];
    contractId?: Maybe<Scalars['String']['output']>;
    contractName?: Maybe<Scalars['String']['output']>;
    currency: Scalars['String']['output'];
    date: Scalars['DateTime']['output'];
    documentType: Scalars['String']['output'];
    documentTypeLabel: Scalars['String']['output'];
    dueDate?: Maybe<Scalars['DateTime']['output']>;
    id: Scalars['ID']['output'];
    number: Scalars['String']['output'];
    /** Still owed on this entry (FIFO); null when the contract has no balance fact. */
    openAmount?: Maybe<Scalars['Money']['output']>;
    orders: Array<SettlementOrderRef>;
    organizationId: Scalars['String']['output'];
    organizationName?: Maybe<Scalars['String']['output']>;
    paymentStatus?: Maybe<Scalars['String']['output']>;
};

/** Aggregate of statement documents that are not listed; never carries anything per document. */
export type SettlementHiddenSummary = {
    count: Scalars['Int']['output'];
    currency: Scalars['String']['output'];
    netAmount: Scalars['Money']['output'];
};

export type SettlementOrderRef = {
    amount: Scalars['Money']['output'];
    orderCode?: Maybe<Scalars['String']['output']>;
    orderErpId: Scalars['String']['output'];
    orderId?: Maybe<Scalars['ID']['output']>;
};

export type ShippingLine = {
    customFields?: Maybe<Scalars['JSON']['output']>;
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
    customFields?: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    fulfillmentHandlerCode: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    translations: Array<ShippingMethodTranslation>;
    updatedAt: Scalars['DateTime']['output'];
};

export type ShippingMethodList = PaginatedList & {
    items: Array<ShippingMethod>;
    totalItems: Scalars['Int']['output'];
};

export type ShippingMethodQuote = {
    code: Scalars['String']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    /** Any optional metadata returned by the ShippingCalculator in the ShippingCalculationResult */
    metadata?: Maybe<Scalars['JSON']['output']>;
    name: Scalars['String']['output'];
    price: Scalars['Money']['output'];
    priceWithTax: Scalars['Money']['output'];
};

export type ShippingMethodTranslation = {
    createdAt: Scalars['DateTime']['output'];
    description: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    languageCode: LanguageCode;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ShopContract = {
    /** Whole currency units; the effective limit when computed, else the ERP limit. */
    creditLimit?: Maybe<Scalars['Float']['output']>;
    currency?: Maybe<Scalars['String']['output']>;
    debtDaysLimit?: Maybe<Scalars['Int']['output']>;
    id: Scalars['ID']['output'];
    name?: Maybe<Scalars['String']['output']>;
    paymentDelayDays?: Maybe<Scalars['Int']['output']>;
};

export type ShopContractFile = {
    contractId: Scalars['ID']['output'];
    contractName?: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    downloadUrl: Scalars['String']['output'];
    fileName: Scalars['String']['output'];
    kind: Scalars['String']['output'];
    uuid: Scalars['String']['output'];
};

export type ShopContractFilePage = {
    items: Array<ShopContractFile>;
    totalItems: Scalars['Int']['output'];
};

export type SignInCaptchaRequirement = {
    required: Scalars['Boolean']['output'];
    scriptUrl?: Maybe<Scalars['String']['output']>;
    siteKey?: Maybe<Scalars['String']['output']>;
    widgetGlobal?: Maybe<Scalars['String']['output']>;
};

export type SignInSettings = {
    newDeviceEmail: Scalars['Boolean']['output'];
};

/** The price value where the result has a single price */
export type SinglePrice = {
    value: Scalars['Money']['output'];
};

export enum SortOrder {
    Asc = 'ASC',
    Desc = 'DESC',
}

export type StartTwoFactorEnrolmentResult = TwoFactorEnrolment | TwoFactorError;

export type StartTwoFactorSignInResult = TwoFactorChallenge | TwoFactorError;

export type StringCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    length?: Maybe<Scalars['Int']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    options?: Maybe<Array<StringFieldOption>>;
    pattern?: Maybe<Scalars['String']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type StringFieldOption = {
    label?: Maybe<Array<LocalizedString>>;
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
    description?: Maybe<Array<LocalizedString>>;
    label?: Maybe<Array<LocalizedString>>;
    length?: Maybe<Scalars['Int']['output']>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    options?: Maybe<Array<StringFieldOption>>;
    pattern?: Maybe<Scalars['String']['output']>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type StructCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    fields: Array<StructFieldConfig>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type StructField = {
    description?: Maybe<Array<LocalizedString>>;
    label?: Maybe<Array<LocalizedString>>;
    list?: Maybe<Scalars['Boolean']['output']>;
    name: Scalars['String']['output'];
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type StructFieldConfig =
    | BooleanStructFieldConfig
    | DateTimeStructFieldConfig
    | FloatStructFieldConfig
    | IntStructFieldConfig
    | StringStructFieldConfig
    | TextStructFieldConfig;

export type Subscription = {
    /** Fires for the connected customer's own notifications only. */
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
    sku?: Maybe<Scalars['String']['output']>;
    taxLines: Array<TaxLine>;
    taxRate: Scalars['Float']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type Tag = Node & {
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    updatedAt: Scalars['DateTime']['output'];
    value: Scalars['String']['output'];
};

export type TagList = PaginatedList & {
    items: Array<Tag>;
    totalItems: Scalars['Int']['output'];
};

export type TaxCategory = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<TaxCategoryCustomFields>;
    id: Scalars['ID']['output'];
    isDefault: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type TaxCategoryCustomFields = {
    erpVatCode?: Maybe<Scalars['String']['output']>;
};

export type TaxLine = {
    description: Scalars['String']['output'];
    taxRate: Scalars['Float']['output'];
};

export type TaxRate = Node & {
    category: TaxCategory;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    customerGroup?: Maybe<CustomerGroup>;
    enabled: Scalars['Boolean']['output'];
    id: Scalars['ID']['output'];
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
    value: Scalars['Float']['output'];
    zone: Zone;
};

export type TaxRateList = PaginatedList & {
    items: Array<TaxRate>;
    totalItems: Scalars['Int']['output'];
};

export type TextCustomFieldConfig = CustomField & {
    deprecated?: Maybe<Scalars['Boolean']['output']>;
    deprecationReason?: Maybe<Scalars['String']['output']>;
    description?: Maybe<Array<LocalizedString>>;
    internal?: Maybe<Scalars['Boolean']['output']>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    nullable?: Maybe<Scalars['Boolean']['output']>;
    readonly?: Maybe<Scalars['Boolean']['output']>;
    requiresPermission?: Maybe<Array<Permission>>;
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export type TextStructFieldConfig = StructField & {
    description?: Maybe<Array<LocalizedString>>;
    label?: Maybe<Array<LocalizedString>>;
    list: Scalars['Boolean']['output'];
    name: Scalars['String']['output'];
    type: Scalars['String']['output'];
    ui?: Maybe<Scalars['JSON']['output']>;
};

export enum TierMetric {
    Amount = 'AMOUNT',
    Weight = 'WEIGHT',
}

export type TierProgress = {
    current: Scalars['Float']['output'];
    currentPercent?: Maybe<Scalars['Int']['output']>;
    facetName: Scalars['String']['output'];
    metric: TierMetric;
    nextPercent?: Maybe<Scalars['Int']['output']>;
    nextThreshold?: Maybe<Scalars['Float']['output']>;
};

export type TradingPoint = {
    address: Scalars['String']['output'];
    contacts: Array<ContactPerson>;
    customerOwned: Scalars['Boolean']['output'];
    customerStatus: Scalars['String']['output'];
    customerUsable: Scalars['Boolean']['output'];
    defects: Array<Scalars['String']['output']>;
    deliveryComment?: Maybe<Scalars['String']['output']>;
    erpId: Scalars['String']['output'];
    id: Scalars['ID']['output'];
    isActive: Scalars['Boolean']['output'];
    latitude?: Maybe<Scalars['Float']['output']>;
    longitude?: Maybe<Scalars['Float']['output']>;
    name: Scalars['String']['output'];
    pendingChange?: Maybe<TradingPointChange>;
    servicingBranchId?: Maybe<Scalars['String']['output']>;
    workingHours?: Maybe<Scalars['String']['output']>;
};

export type TradingPointChange = {
    address: Scalars['String']['output'];
    contactName?: Maybe<Scalars['String']['output']>;
    contactPhone?: Maybe<Scalars['String']['output']>;
    createdAt: Scalars['DateTime']['output'];
    id: Scalars['ID']['output'];
    latitude: Scalars['Float']['output'];
    longitude: Scalars['Float']['output'];
    name: Scalars['String']['output'];
    status: Scalars['String']['output'];
    tradingPointId: Scalars['ID']['output'];
    workingHours?: Maybe<Scalars['String']['output']>;
};

export type TransitionOrderToStateResult = Order | OrderStateTransitionError;

export type TwoFactorAuthInput = {
    challenge: Scalars['String']['input'];
    code: Scalars['String']['input'];
};

export type TwoFactorChallenge = {
    challenge?: Maybe<Scalars['String']['output']>;
    expiresAt?: Maybe<Scalars['DateTime']['output']>;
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

export enum TwoFactorFailure {
    ChallengeInvalid = 'CHALLENGE_INVALID',
    CodeRequired = 'CODE_REQUIRED',
    EnrolmentExpired = 'ENROLMENT_EXPIRED',
    InvalidCode = 'INVALID_CODE',
    InvalidCredentials = 'INVALID_CREDENTIALS',
    NotEnrolled = 'NOT_ENROLLED',
    PasswordInvalid = 'PASSWORD_INVALID',
    RecoveryLinkInvalid = 'RECOVERY_LINK_INVALID',
}

export type TwoFactorRecoveryRequested = {
    maskedEmailAddress: Scalars['String']['output'];
    success: Scalars['Boolean']['output'];
};

export enum TwoFactorStage {
    Enrol = 'ENROL',
    None = 'NONE',
    Verify = 'VERIFY',
}

export type TwoFactorStatus = {
    activatedAt?: Maybe<Scalars['DateTime']['output']>;
    enrolled: Scalars['Boolean']['output'];
    method?: Maybe<Scalars['String']['output']>;
    pendingEnrolment: Scalars['Boolean']['output'];
    required: Scalars['Boolean']['output'];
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

export type UpdateCustomerEmailAddressResult =
    | IdentifierChangeTokenExpiredError
    | IdentifierChangeTokenInvalidError
    | NativeAuthStrategyError
    | Success;

export type UpdateCustomerInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
    firstName?: InputMaybe<Scalars['String']['input']>;
    lastName?: InputMaybe<Scalars['String']['input']>;
    phoneNumber?: InputMaybe<Scalars['String']['input']>;
    title?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateCustomerPasswordResult =
    | InvalidCredentialsError
    | NativeAuthStrategyError
    | PasswordValidationError
    | Success;

/**
 * Returned when multiple items are added to an Order.
 * The errorResults array contains the errors that occurred for each item, if any.
 */
export type UpdateMultipleOrderItemsResult = {
    errorResults: Array<UpdateOrderItemErrorResult>;
    order: Order;
};

export type UpdateOrderInput = {
    customFields?: InputMaybe<Scalars['JSON']['input']>;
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

export type User = Node & {
    authenticationMethods: Array<AuthenticationMethod>;
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<UserCustomFields>;
    id: Scalars['ID']['output'];
    identifier: Scalars['String']['output'];
    lastLogin?: Maybe<Scalars['DateTime']['output']>;
    roles: Array<Role>;
    updatedAt: Scalars['DateTime']['output'];
    verified: Scalars['Boolean']['output'];
};

export type UserCustomFields = {
    passwordChangeRequired?: Maybe<Scalars['Boolean']['output']>;
};

/**
 * Returned if the verification token (used to verify a Customer's email address) is valid, but has
 * expired according to the `verificationTokenDuration` setting in the AuthOptions.
 */
export type VerificationTokenExpiredError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

/**
 * Returned if the verification token (used to verify a Customer's email address) is either
 * invalid or does not match any expected tokens.
 */
export type VerificationTokenInvalidError = ErrorResult & {
    errorCode: ErrorCode;
    message: Scalars['String']['output'];
};

export type VerifyCustomerAccountResult =
    | CurrentUser
    | MissingPasswordError
    | NativeAuthStrategyError
    | PasswordAlreadySetError
    | PasswordValidationError
    | VerificationTokenExpiredError
    | VerificationTokenInvalidError;

export type Zone = Node & {
    createdAt: Scalars['DateTime']['output'];
    customFields?: Maybe<Scalars['JSON']['output']>;
    id: Scalars['ID']['output'];
    members: Array<Region>;
    name: Scalars['String']['output'];
    updatedAt: Scalars['DateTime']['output'];
};

export type ConfirmEmailAddressMutationVariables = Exact<{
    token: Scalars['String']['input'];
}>;

export type ConfirmEmailAddressMutation = { confirmEmailAddress: boolean };

export type LegalDocumentQueryVariables = Exact<{
    kind: Scalars['String']['input'];
    locale?: InputMaybe<Scalars['String']['input']>;
}>;

export type LegalDocumentQuery = {
    legalDocument?: {
        kind: string;
        version: number;
        versionLabel: string;
        locale: string;
        title: string;
        body: string;
        effectiveDate: any;
    } | null;
};

export type LegalConsentOfferQueryVariables = Exact<{ [key: string]: never }>;

export type LegalConsentOfferQuery = {
    legalConsentOffer: Array<{
        kind: string;
        version: number;
        requiredVersion: number;
        required: boolean;
    }>;
};

export type LegalDocumentStatusQueryVariables = Exact<{ [key: string]: never }>;

export type LegalDocumentStatusQuery = {
    legalDocumentStatus: Array<{
        kind: string;
        version: number;
        required: boolean;
        accepted: boolean;
        pending: boolean;
    }>;
};

export type AcceptLegalDocumentsMutationVariables = Exact<{
    input: Array<LegalAcceptanceInput> | LegalAcceptanceInput;
    locale?: InputMaybe<Scalars['String']['input']>;
}>;

export type AcceptLegalDocumentsMutation = {
    acceptLegalDocuments: Array<{
        kind: string;
        version: number;
        required: boolean;
        accepted: boolean;
        pending: boolean;
    }>;
};

export type NotificationFieldsFragment = {
    id: string;
    kind: NotificationKind;
    sourceType: string;
    sourceId?: string | null;
    title: string;
    message: string;
    status: NotificationStatus;
    readAt?: any | null;
    resolvedAt?: any | null;
    resolution?: string | null;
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
            sourceId?: string | null;
            title: string;
            message: string;
            status: NotificationStatus;
            readAt?: any | null;
            resolvedAt?: any | null;
            resolution?: string | null;
            createdAt: any;
        }>;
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
        sourceId?: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt?: any | null;
        resolvedAt?: any | null;
        resolution?: string | null;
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
        sourceId?: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt?: any | null;
        resolvedAt?: any | null;
        resolution?: string | null;
        createdAt: any;
    };
};

export type NotificationReceivedSubscriptionVariables = Exact<{ [key: string]: never }>;

export type NotificationReceivedSubscription = {
    notificationReceived: {
        id: string;
        kind: NotificationKind;
        sourceType: string;
        sourceId?: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt?: any | null;
        resolvedAt?: any | null;
        resolution?: string | null;
        createdAt: any;
    };
};

export type CreateClientNotificationMutationVariables = Exact<{
    input: ClientNotificationInput;
}>;

export type CreateClientNotificationMutation = {
    createClientNotification?: {
        id: string;
        kind: NotificationKind;
        sourceType: string;
        sourceId?: string | null;
        title: string;
        message: string;
        status: NotificationStatus;
        readAt?: any | null;
        resolvedAt?: any | null;
        resolution?: string | null;
        createdAt: any;
    } | null;
};

export type MySessionsQueryVariables = Exact<{ [key: string]: never }>;

export type MySessionsQuery = {
    mySessions: Array<{
        id: string;
        userAgent?: string | null;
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

export type SignInCaptchaRequirementQueryVariables = Exact<{
    login: Scalars['String']['input'];
}>;

export type SignInCaptchaRequirementQuery = {
    signInCaptchaRequirement: {
        required: boolean;
        siteKey?: string | null;
        scriptUrl?: string | null;
        widgetGlobal?: string | null;
    };
};

export type SiteDefaultLanguageQueryVariables = Exact<{ [key: string]: never }>;

export type SiteDefaultLanguageQuery = { siteDefaultLanguage?: string | null };

export type TwoFactorStatusQueryVariables = Exact<{ [key: string]: never }>;

export type TwoFactorStatusQuery = {
    twoFactorStatus: {
        required: boolean;
        enrolled: boolean;
        activatedAt?: any | null;
        pendingEnrolment: boolean;
    };
};

export type StartTwoFactorSignInMutationVariables = Exact<{
    username: Scalars['String']['input'];
    password: Scalars['String']['input'];
}>;

export type StartTwoFactorSignInMutation = {
    startTwoFactorSignIn:
        | { __typename: 'TwoFactorChallenge'; stage: TwoFactorStage; challenge?: string | null }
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
        | { __typename: 'InvalidCredentialsError'; authenticationError: string }
        | { __typename: 'NotVerifiedError' };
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
              activatedAt?: any | null;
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

export type TwoFactorRequiredQueryVariables = Exact<{ [key: string]: never }>;

export type TwoFactorRequiredQuery = { twoFactorRequired: boolean };

export type CatalogSearchItemFragment = {
    productId: string;
    productVariantId: string;
    productName: string;
    galleryPreviews: Array<string>;
    slug: string;
    sku: string;
    currencyCode: CurrencyCode;
    stockLevel: string;
    unitName?: string | null;
    unitRatioToBase?: number | null;
    multiplicity?: number | null;
    facetValueIds: Array<string>;
    customerPrice?: number | null;
    compareAtPrice?: number | null;
    matchReasons?: Array<string> | null;
    manufacturer?: { name?: string | null } | null;
    priceWithTax: { min: any } | { value: any };
    packagingLevels: Array<{ name: string; ratioToBase: number }>;
    discountTiers: Array<{
        percent: number;
        minWeightKg?: number | null;
        minAmount?: number | null;
    }>;
};

export type CatalogProductsQueryVariables = Exact<{
    term?: InputMaybe<Scalars['String']['input']>;
    take: Scalars['Int']['input'];
    skip: Scalars['Int']['input'];
    collectionSlug?: InputMaybe<Scalars['String']['input']>;
    facetValueFilters?: InputMaybe<Array<FacetValueFilterInput> | FacetValueFilterInput>;
    characteristicFilters?: InputMaybe<
        Array<CharacteristicFilterInput> | CharacteristicFilterInput
    >;
    inStock?: InputMaybe<Scalars['Boolean']['input']>;
    priceRangeWithTax?: InputMaybe<PriceRangeInput>;
    sort?: InputMaybe<SearchResultSortParameter>;
}>;

export type CatalogProductsQuery = {
    search: {
        totalItems: number;
        skuMatches?: {
            total: number;
            items: Array<{
                productId: string;
                productVariantId: string;
                productName: string;
                galleryPreviews: Array<string>;
                slug: string;
                sku: string;
                currencyCode: CurrencyCode;
                stockLevel: string;
                unitName?: string | null;
                unitRatioToBase?: number | null;
                multiplicity?: number | null;
                facetValueIds: Array<string>;
                customerPrice?: number | null;
                compareAtPrice?: number | null;
                matchReasons?: Array<string> | null;
                manufacturer?: { name?: string | null } | null;
                priceWithTax: { min: any } | { value: any };
                packagingLevels: Array<{ name: string; ratioToBase: number }>;
                discountTiers: Array<{
                    percent: number;
                    minWeightKg?: number | null;
                    minAmount?: number | null;
                }>;
            }>;
        } | null;
        partNumberMatches?: {
            total: number;
            items: Array<{
                productId: string;
                productVariantId: string;
                productName: string;
                galleryPreviews: Array<string>;
                slug: string;
                sku: string;
                currencyCode: CurrencyCode;
                stockLevel: string;
                unitName?: string | null;
                unitRatioToBase?: number | null;
                multiplicity?: number | null;
                facetValueIds: Array<string>;
                customerPrice?: number | null;
                compareAtPrice?: number | null;
                matchReasons?: Array<string> | null;
                manufacturer?: { name?: string | null } | null;
                priceWithTax: { min: any } | { value: any };
                packagingLevels: Array<{ name: string; ratioToBase: number }>;
                discountTiers: Array<{
                    percent: number;
                    minWeightKg?: number | null;
                    minAmount?: number | null;
                }>;
            }>;
        } | null;
        manufacturerCodeMatches?: {
            total: number;
            items: Array<{
                productId: string;
                productVariantId: string;
                productName: string;
                galleryPreviews: Array<string>;
                slug: string;
                sku: string;
                currencyCode: CurrencyCode;
                stockLevel: string;
                unitName?: string | null;
                unitRatioToBase?: number | null;
                multiplicity?: number | null;
                facetValueIds: Array<string>;
                customerPrice?: number | null;
                compareAtPrice?: number | null;
                matchReasons?: Array<string> | null;
                manufacturer?: { name?: string | null } | null;
                priceWithTax: { min: any } | { value: any };
                packagingLevels: Array<{ name: string; ratioToBase: number }>;
                discountTiers: Array<{
                    percent: number;
                    minWeightKg?: number | null;
                    minAmount?: number | null;
                }>;
            }>;
        } | null;
        crossMatches?: {
            total: number;
            items: Array<{
                productId: string;
                productVariantId: string;
                productName: string;
                galleryPreviews: Array<string>;
                slug: string;
                sku: string;
                currencyCode: CurrencyCode;
                stockLevel: string;
                unitName?: string | null;
                unitRatioToBase?: number | null;
                multiplicity?: number | null;
                facetValueIds: Array<string>;
                customerPrice?: number | null;
                compareAtPrice?: number | null;
                matchReasons?: Array<string> | null;
                manufacturer?: { name?: string | null } | null;
                priceWithTax: { min: any } | { value: any };
                packagingLevels: Array<{ name: string; ratioToBase: number }>;
                discountTiers: Array<{
                    percent: number;
                    minWeightKg?: number | null;
                    minAmount?: number | null;
                }>;
            }>;
        } | null;
        prefixMatches?: {
            total: number;
            items: Array<{
                productId: string;
                productVariantId: string;
                productName: string;
                galleryPreviews: Array<string>;
                slug: string;
                sku: string;
                currencyCode: CurrencyCode;
                stockLevel: string;
                unitName?: string | null;
                unitRatioToBase?: number | null;
                multiplicity?: number | null;
                facetValueIds: Array<string>;
                customerPrice?: number | null;
                compareAtPrice?: number | null;
                matchReasons?: Array<string> | null;
                manufacturer?: { name?: string | null } | null;
                priceWithTax: { min: any } | { value: any };
                packagingLevels: Array<{ name: string; ratioToBase: number }>;
                discountTiers: Array<{
                    percent: number;
                    minWeightKg?: number | null;
                    minAmount?: number | null;
                }>;
            }>;
        } | null;
        items: Array<{
            productId: string;
            productVariantId: string;
            productName: string;
            galleryPreviews: Array<string>;
            slug: string;
            sku: string;
            currencyCode: CurrencyCode;
            stockLevel: string;
            unitName?: string | null;
            unitRatioToBase?: number | null;
            multiplicity?: number | null;
            facetValueIds: Array<string>;
            customerPrice?: number | null;
            compareAtPrice?: number | null;
            matchReasons?: Array<string> | null;
            manufacturer?: { name?: string | null } | null;
            priceWithTax: { min: any } | { value: any };
            packagingLevels: Array<{ name: string; ratioToBase: number }>;
            discountTiers: Array<{
                percent: number;
                minWeightKg?: number | null;
                minAmount?: number | null;
            }>;
        }>;
        facetValues: Array<{
            count: number;
            facetValue: {
                id: string;
                code: string;
                name: string;
                facet: { code: string; name: string };
            };
        }>;
    };
};

export type CatalogFacetsQueryVariables = Exact<{
    term?: InputMaybe<Scalars['String']['input']>;
    collectionSlug?: InputMaybe<Scalars['String']['input']>;
    inStock?: InputMaybe<Scalars['Boolean']['input']>;
    priceRangeWithTax?: InputMaybe<PriceRangeInput>;
}>;

export type CatalogFacetsQuery = {
    search: {
        collections: Array<{ count: number; collection: { slug: string } }>;
        characteristicKinds: Array<{
            key: string;
            kind: CharacteristicKind;
            count: number;
            min?: number | null;
            max?: number | null;
            trueCount?: number | null;
            falseCount?: number | null;
        }>;
        facetValues: Array<{
            count: number;
            facetValue: {
                id: string;
                code: string;
                name: string;
                facet: { code: string; name: string };
            };
        }>;
    };
};

export type SearchCapabilitiesQueryVariables = Exact<{ [key: string]: never }>;

export type SearchCapabilitiesQuery = {
    searchCapabilities: {
        sortKeys: Array<string>;
        priceRange: boolean;
        typedCharacteristicFilters: boolean;
    };
};

export type CatalogCollectionBySlugQueryVariables = Exact<{
    slug: Scalars['String']['input'];
}>;

export type CatalogCollectionBySlugQuery = { collection?: { id: string } | null };

export type CreditWarningPercentQueryVariables = Exact<{ [key: string]: never }>;

export type CreditWarningPercentQuery = { creditWarningPercent: number };

export type SearchSuggestionsQueryVariables = Exact<{
    term: Scalars['String']['input'];
    collectionSlug?: InputMaybe<Scalars['String']['input']>;
}>;

export type SearchSuggestionsQuery = {
    search: {
        skuMatches?: {
            items: Array<{
                productId: string;
                productName: string;
                slug: string;
                sku: string;
                manufacturer?: { name?: string | null } | null;
            }>;
        } | null;
        partNumberMatches?: {
            items: Array<{
                productId: string;
                productName: string;
                slug: string;
                sku: string;
                manufacturer?: { name?: string | null } | null;
            }>;
        } | null;
        manufacturerCodeMatches?: {
            items: Array<{
                productId: string;
                productName: string;
                slug: string;
                sku: string;
                manufacturer?: { name?: string | null } | null;
            }>;
        } | null;
        items: Array<{
            productId: string;
            productName: string;
            slug: string;
            sku: string;
            manufacturer?: { name?: string | null } | null;
        }>;
    };
};

export type VariantTierProgressQueryVariables = Exact<{
    ids?: InputMaybe<Array<Scalars['String']['input']> | Scalars['String']['input']>;
}>;

export type VariantTierProgressQuery = {
    products: {
        items: Array<{
            variants: Array<{
                id: string;
                tierProgress?: {
                    facetName: string;
                    metric: TierMetric;
                    current: number;
                    currentPercent?: number | null;
                    nextThreshold?: number | null;
                    nextPercent?: number | null;
                } | null;
            }>;
        }>;
    };
};

export type MultiplicityEnforcedQueryVariables = Exact<{ [key: string]: never }>;

export type MultiplicityEnforcedQuery = { multiplicityEnforced: boolean };

export type PackagesOnlySalesQueryVariables = Exact<{ [key: string]: never }>;

export type PackagesOnlySalesQuery = { packagesOnlySales: boolean };

export type ProductWidgetFieldsFragment = {
    id: string;
    name: string;
    slug: string;
    assets: Array<{ preview: string }>;
    manufacturer?: { name?: string | null } | null;
    variants: Array<{
        id: string;
        sku: string;
        price: any;
        customerPrice?: number | null;
        compareAtPrice?: number | null;
        currencyCode: CurrencyCode;
        stockLevel: string;
        discountTiers: Array<{
            percent: number;
            minWeightKg?: number | null;
            minAmount?: number | null;
        }>;
        customFields?: {
            unitName?: string | null;
            unitRatioToBase?: number | null;
            multiplicity?: number | null;
        } | null;
    }>;
    facetValues: Array<{ id: string; name: string; facet: { code: string; name: string } }>;
};

export type NewArrivalProductIdsQueryVariables = Exact<{ [key: string]: never }>;

export type NewArrivalProductIdsQuery = { newArrivalProductIds: Array<string> };

export type SaleProductIdsQueryVariables = Exact<{ [key: string]: never }>;

export type SaleProductIdsQuery = { saleProductIds: Array<string> };

export type PopularProductIdsQueryVariables = Exact<{ [key: string]: never }>;

export type PopularProductIdsQuery = { popularProductIds: Array<string> };

export type WidgetProductsQueryVariables = Exact<{
    ids: Array<Scalars['String']['input']> | Scalars['String']['input'];
    take: Scalars['Int']['input'];
}>;

export type WidgetProductsQuery = {
    products: {
        items: Array<{
            id: string;
            name: string;
            slug: string;
            assets: Array<{ preview: string }>;
            manufacturer?: { name?: string | null } | null;
            variants: Array<{
                id: string;
                sku: string;
                price: any;
                customerPrice?: number | null;
                compareAtPrice?: number | null;
                currencyCode: CurrencyCode;
                stockLevel: string;
                discountTiers: Array<{
                    percent: number;
                    minWeightKg?: number | null;
                    minAmount?: number | null;
                }>;
                customFields?: {
                    unitName?: string | null;
                    unitRatioToBase?: number | null;
                    multiplicity?: number | null;
                } | null;
            }>;
            facetValues: Array<{ id: string; name: string; facet: { code: string; name: string } }>;
        }>;
    };
};

export type MyContractsQueryVariables = Exact<{ [key: string]: never }>;

export type MyContractsQuery = {
    myContracts: Array<{
        id: string;
        name?: string | null;
        currency?: string | null;
        creditLimit?: number | null;
        paymentDelayDays?: number | null;
        debtDaysLimit?: number | null;
    }>;
};

export type IssueContractProformaInvoiceMutationVariables = Exact<{
    input: IssueContractProformaInvoiceInput;
}>;

export type IssueContractProformaInvoiceMutation = {
    issueContractProformaInvoice: { id: string; number: string };
};

export type ContractProformaDocumentQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type ContractProformaDocumentQuery = {
    proformaInvoice?: {
        id: string;
        document?: { status: string; pdfUrl?: string | null } | null;
    } | null;
};

export type SettingsProfileQueryVariables = Exact<{ [key: string]: never }>;

export type SettingsProfileQuery = {
    activeCustomer?: {
        id: string;
        firstName: string;
        lastName: string;
        phoneNumber?: string | null;
        emailAddress: string;
    } | null;
};

export type UpdateCustomerForSettingsMutationVariables = Exact<{
    input: UpdateCustomerInput;
}>;

export type UpdateCustomerForSettingsMutation = { updateCustomer: { id: string } };

export type UpdateCustomerPasswordForSettingsMutationVariables = Exact<{
    currentPassword: Scalars['String']['input'];
    newPassword: Scalars['String']['input'];
}>;

export type UpdateCustomerPasswordForSettingsMutation = {
    updateCustomerPassword:
        | { errorCode: ErrorCode; message: string }
        | { errorCode: ErrorCode; message: string }
        | { errorCode: ErrorCode; message: string }
        | { success: boolean };
};

export type ProductDetailQueryVariables = Exact<{
    slug: Scalars['String']['input'];
}>;

export type ProductDetailQuery = {
    packagesOnlySales: boolean;
    multiplicityEnforced: boolean;
    product?: {
        id: string;
        name: string;
        slug: string;
        description: string;
        packagingLevels: Array<{ name: string; ratioToBase: number }>;
        assets: Array<{ preview: string }>;
        customFields?: { fullName?: string | null; manufacturerPartNumber?: string | null } | null;
        variants: Array<{
            id: string;
            sku: string;
            price: any;
            customerPrice?: number | null;
            compareAtPrice?: number | null;
            currencyCode: CurrencyCode;
            stockLevel: string;
            customFields?: {
                multiplicity?: number | null;
                unitName?: string | null;
                unitRatioToBase?: number | null;
                weight?: number | null;
            } | null;
        }>;
        facetValues: Array<{ name: string; facet: { code: string; name: string } }>;
        manufacturer?: { name?: string | null } | null;
        collections: Array<{
            id: string;
            name: string;
            slug: string;
            breadcrumbs: Array<{ id: string; name: string; slug: string }>;
        }>;
    } | null;
};

export type CreditPreviewQueryVariables = Exact<{ [key: string]: never }>;

export type CreditPreviewQuery = {
    deferredCreditPreview: {
        exceeded: boolean;
        overdue: boolean;
        availableCredit: number;
        orderAmount: number;
        shippableAmount: number;
        limitControlled: boolean;
        allowExceedingCreditLimit: boolean;
        acknowledgementRequired: boolean;
        payableCardAmount: number;
        availableForms: Array<string>;
    };
};

export type MyTradingPointsForDeliverySelectorQueryVariables = Exact<{ [key: string]: never }>;

export type MyTradingPointsForDeliverySelectorQuery = {
    myTradingPoints: Array<{ id: string; name: string; address: string; isActive: boolean }>;
};

export type SetPreferredTradingPointForDeliverySelectorMutationVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type SetPreferredTradingPointForDeliverySelectorMutation = {
    setPreferredTradingPoint: boolean;
};

export type OrderCreatedQueryVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type OrderCreatedQuery = {
    orderByCode?: {
        id: string;
        code: string;
        orderPlacedAt?: any | null;
        payments?: Array<{ method: string; metadata?: any | null }> | null;
        shippingLines: Array<{ shippingMethod: { name: string } }>;
        customFields?: { tradingPointId?: string | null } | null;
    } | null;
    myTradingPoints: Array<{ id: string; name: string; address: string }>;
    myProformaInvoices: {
        items: Array<{
            id: string;
            number: string;
            version: number;
            status: string;
            document?: { status: string; pdfUrl?: string | null } | null;
        }>;
    };
};

export type OrderProformaInvoicesQueryVariables = Exact<{
    orderCode: Scalars['String']['input'];
}>;

export type OrderProformaInvoicesQuery = {
    myProformaInvoices: {
        items: Array<{
            id: string;
            number: string;
            version: number;
            status: string;
            displayStatus: string;
            amount: number;
            currencyCode: string;
            orderChangedDifference?: number | null;
            supersededBy?: { id: string; number: string; version: number } | null;
            document?: { status: string; pdfUrl?: string | null } | null;
        }>;
    };
};

export type RequestProformaInvoicesMutationVariables = Exact<{
    orderCode: Scalars['String']['input'];
}>;

export type RequestProformaInvoicesMutation = {
    requestProformaInvoices: Array<{
        id: string;
        number: string;
        version: number;
        status: string;
        displayStatus: string;
    }>;
};

export type PaymentResultOrderQueryVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type PaymentResultOrderQuery = {
    orderByCode?: {
        id: string;
        code: string;
        totalWithTax: any;
        currencyCode: CurrencyCode;
        customFields?: {
            isExternal?: boolean | null;
            erpRegistrationDocumentNumber?: string | null;
        } | null;
        payments?: Array<{
            id: string;
            method: string;
            amount: any;
            state: string;
            transactionId?: string | null;
            createdAt: any;
        }> | null;
    } | null;
};

export type MyContractFilesQueryVariables = Exact<{
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type MyContractFilesQuery = {
    myContractFiles: {
        totalItems: number;
        items: Array<{
            uuid: string;
            contractId: string;
            contractName?: string | null;
            kind: string;
            fileName: string;
            createdAt: any;
            downloadUrl: string;
        }>;
    };
};

export type MyDocumentsQueryVariables = Exact<{
    options?: InputMaybe<DocumentListOptions>;
}>;

export type MyDocumentsQuery = {
    myDocuments: {
        totalItems: number;
        items: Array<{
            id: string;
            type: string;
            number: string;
            issueDate: any;
            amount?: number | null;
            currencyCode?: string | null;
            status: string;
            orderId?: string | null;
            fileUrl?: string | null;
            pdfUrl?: string | null;
        }>;
    };
};

export type FavoriteProductsQueryVariables = Exact<{
    ids: Array<Scalars['String']['input']> | Scalars['String']['input'];
    take: Scalars['Int']['input'];
}>;

export type FavoriteProductsQuery = {
    products: {
        items: Array<{
            id: string;
            name: string;
            slug: string;
            assets: Array<{ preview: string }>;
            manufacturer?: { name?: string | null } | null;
            variants: Array<{
                id: string;
                sku: string;
                price: any;
                customerPrice?: number | null;
                compareAtPrice?: number | null;
                currencyCode: CurrencyCode;
                stockLevel: string;
                customFields?: { unitName?: string | null; unitRatioToBase?: number | null } | null;
            }>;
        }>;
    };
};

export type CancelOrderMutationVariables = Exact<{
    code: Scalars['String']['input'];
}>;

export type CancelOrderMutation = {
    cancelOrder:
        | { reason: OrderCancelRefusalReason; message: string }
        | { outcome: OrderCancelOutcome };
};

export type MyOrdersQueryVariables = Exact<{
    options?: InputMaybe<OrderListOptions>;
    search?: InputMaybe<Scalars['String']['input']>;
}>;

export type MyOrdersQuery = {
    myOrders: {
        totalItems: number;
        items: Array<{
            id: string;
            code: string;
            state: string;
            createdAt: any;
            totalWithTax: any;
            currencyCode: CurrencyCode;
            lines: Array<{
                id: string;
                quantity: number;
                discountedLinePriceWithTax: any;
                productVariant: {
                    id: string;
                    sku: string;
                    name: string;
                    customFields?: {
                        unitName?: string | null;
                        unitRatioToBase?: number | null;
                    } | null;
                    product: { name: string; slug: string };
                };
            }>;
            shippingAddress?: {
                fullName?: string | null;
                streetLine1?: string | null;
                city?: string | null;
            } | null;
            customFields?: {
                erpStatus?: string | null;
                erpStatusAt?: any | null;
                erpOrderStatus?: string | null;
                isExternal?: boolean | null;
                erpRegistrationDocumentNumber?: string | null;
            } | null;
        }>;
    };
};

export type OrderDetailQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type OrderDetailQuery = {
    order?: {
        id: string;
        code: string;
        state: string;
        cancellable: boolean;
        createdAt: any;
        totalWithTax: any;
        shippableAmount: any;
        subTotalWithTax: any;
        shippingWithTax: any;
        currencyCode: CurrencyCode;
        lines: Array<{
            id: string;
            quantity: number;
            shortOfStock: boolean;
            discountedUnitPriceWithTax: any;
            discountedLinePriceWithTax: any;
            reserved: boolean;
            reservedUntil?: any | null;
            productVariant: {
                id: string;
                sku: string;
                name: string;
                customFields?: { unitName?: string | null; unitRatioToBase?: number | null } | null;
                product: { name: string; slug: string };
            };
        }>;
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
            reference?: { name: string; description: string; customerVisible: boolean } | null;
        }>;
        shippingAddress?: {
            fullName?: string | null;
            streetLine1?: string | null;
            streetLine2?: string | null;
            city?: string | null;
            postalCode?: string | null;
            country?: string | null;
        } | null;
        customFields?: {
            cancelRequestStatus?: string | null;
            erpStatus?: string | null;
            erpStatusAt?: any | null;
            erpOrderStatus?: string | null;
            erpPaidAmount?: number | null;
            erpRegistrationStatus?: string | null;
            erpRegistrationDocumentNumber?: string | null;
            tradingPointId?: string | null;
        } | null;
    } | null;
    myTradingPoints: Array<{ id: string; name: string; address: string }>;
};

export type MyAdvanceBalanceQueryVariables = Exact<{ [key: string]: never }>;

export type MyAdvanceBalanceQuery = {
    myAdvanceBalance: Array<{ amount: number; currencyCode: string }>;
};

export type MyProformaInvoicesQueryVariables = Exact<{
    options?: InputMaybe<ProformaInvoiceListOptions>;
}>;

export type MyProformaInvoicesQuery = {
    myProformaInvoices: {
        totalItems: number;
        items: Array<{
            id: string;
            number: string;
            version: number;
            orderId?: string | null;
            organizationId: string;
            amount: number;
            currencyCode: string;
            displayStatus: string;
            kind: string;
            contractName?: string | null;
            issuedAt: any;
            dueDate: any;
            supersededBy?: { id: string; number: string; version: number } | null;
            document?: { status: string; pdfUrl?: string | null } | null;
            order?: { id: string; code: string } | null;
        }>;
    };
};

export type PayProformaInvoiceMutationVariables = Exact<{
    proformaInvoiceId: Scalars['ID']['input'];
    status: Scalars['String']['input'];
}>;

export type PayProformaInvoiceMutation = { payProformaInvoice: { id: string; status: string } };

export type PaymentStubAvailableQueryVariables = Exact<{ [key: string]: never }>;

export type PaymentStubAvailableQuery = { paymentStubAvailable: boolean };

export type ProformaInvoiceDetailQueryVariables = Exact<{
    id: Scalars['ID']['input'];
}>;

export type ProformaInvoiceDetailQuery = {
    proformaInvoice?: {
        id: string;
        number: string;
        version: number;
        orderId?: string | null;
        organizationId: string;
        amount: number;
        currencyCode: string;
        displayStatus: string;
        issuedAt: any;
        dueDate: any;
        kind: string;
        contractName?: string | null;
        salesInvoiceNumber?: string | null;
        orderChangedDifference?: number | null;
        supersedes?: { id: string; number: string; version: number } | null;
        supersededBy?: { id: string; number: string; version: number } | null;
        seller?: {
            legalName: string;
            inn?: string | null;
            kpp?: string | null;
            legalAddress?: string | null;
            bankName?: string | null;
            bankAccount?: string | null;
            bankBik?: string | null;
            correspondentAccount?: string | null;
        } | null;
        document?: { status: string; pdfUrl?: string | null } | null;
        order?: { id: string; code: string } | null;
        lines: Array<{
            quantity: number;
            unitPriceWithTax: number;
            linePriceWithTax: number;
            productVariant: { name: string; sku: string };
        }>;
    } | null;
};

export type SettlementDocumentsQueryVariables = Exact<{
    filter?: InputMaybe<SettlementDocumentFilter>;
    skip?: InputMaybe<Scalars['Int']['input']>;
    take?: InputMaybe<Scalars['Int']['input']>;
}>;

export type SettlementDocumentsQuery = {
    settlementDocuments: {
        totalItems: number;
        items: Array<{
            id: string;
            documentType: string;
            documentTypeLabel: string;
            category: string;
            number: string;
            date: any;
            organizationId: string;
            organizationName?: string | null;
            contractId?: string | null;
            contractName?: string | null;
            currency: string;
            amount: any;
            dueDate?: any | null;
            paymentStatus?: string | null;
            openAmount?: any | null;
            orders: Array<{
                orderId?: string | null;
                orderCode?: string | null;
                orderErpId: string;
            }>;
        }>;
        hiddenSummary: Array<{ currency: string; count: number; netAmount: any }>;
    };
};

export type SettlementBalancesQueryVariables = Exact<{
    contractId?: InputMaybe<Scalars['String']['input']>;
    organizationId?: InputMaybe<Scalars['String']['input']>;
}>;

export type SettlementBalancesQuery = {
    settlementBalances: Array<{
        organizationId: string;
        organizationName?: string | null;
        contractId?: string | null;
        contractName?: string | null;
        currency: string;
        openingBalance: any;
        currentBalance: any;
        overdue: any;
        unexplained: any;
    }>;
};

export type ExchangeActingTicketMutationVariables = Exact<{
    ticket: Scalars['String']['input'];
}>;

export type ExchangeActingTicketMutation = {
    exchangeActingTicket: {
        token: string;
        expiresAt: any;
        administratorId: string;
        administratorName: string;
        counterpartyId: string;
        tradingPointId?: string | null;
    };
};

export type FinishActingSessionMutationVariables = Exact<{ [key: string]: never }>;

export type FinishActingSessionMutation = { finishActingSession: boolean };

export type ActiveCustomerForAuthQueryVariables = Exact<{ [key: string]: never }>;

export type ActiveCustomerForAuthQuery = {
    activeCustomer?: {
        id: string;
        firstName: string;
        lastName: string;
        emailAddress: string;
        customFields?: {
            portalRole?: string | null;
            preferredTradingPointId?: string | null;
        } | null;
        counterparty?: {
            id: string;
            erpId: string;
            fullName?: string | null;
            inn?: string | null;
            creditLimit: number;
            creditBalance: number;
            paymentDelayDays: number;
            priceType: string;
        } | null;
        preferredTradingPoint?: {
            id: string;
            name: string;
            address: string;
            workingHours?: string | null;
            deliveryComment?: string | null;
        } | null;
        user?: { customFields?: { passwordChangeRequired?: boolean | null } | null } | null;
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
        | { __typename: 'NativeAuthStrategyError' }
        | { __typename: 'NotVerifiedError' };
};

export type ResetPasswordFromAuthStoreMutationVariables = Exact<{
    token: Scalars['String']['input'];
    password: Scalars['String']['input'];
}>;

export type ResetPasswordFromAuthStoreMutation = {
    resetPassword:
        | { __typename: 'CurrentUser'; id: string }
        | { __typename: 'NativeAuthStrategyError'; errorCode: ErrorCode }
        | { __typename: 'NotVerifiedError'; errorCode: ErrorCode }
        | { __typename: 'PasswordResetTokenExpiredError'; errorCode: ErrorCode }
        | { __typename: 'PasswordResetTokenInvalidError'; errorCode: ErrorCode }
        | { __typename: 'PasswordValidationError'; errorCode: ErrorCode };
};

export type VerifyAccountFromAuthStoreMutationVariables = Exact<{
    token: Scalars['String']['input'];
    password: Scalars['String']['input'];
}>;

export type VerifyAccountFromAuthStoreMutation = {
    verifyCustomerAccount:
        | { __typename: 'CurrentUser'; id: string }
        | { __typename: 'MissingPasswordError'; errorCode: ErrorCode }
        | { __typename: 'NativeAuthStrategyError'; errorCode: ErrorCode }
        | { __typename: 'PasswordAlreadySetError'; errorCode: ErrorCode }
        | { __typename: 'PasswordValidationError'; errorCode: ErrorCode }
        | { __typename: 'VerificationTokenExpiredError'; errorCode: ErrorCode }
        | { __typename: 'VerificationTokenInvalidError'; errorCode: ErrorCode };
};

export type LogoutFromAuthStoreMutationVariables = Exact<{ [key: string]: never }>;

export type LogoutFromAuthStoreMutation = { logout: { success: boolean } };

export type ActiveOrderQueryVariables = Exact<{ [key: string]: never }>;

export type ActiveOrderQuery = {
    activeOrder?: {
        id: string;
        code: string;
        state: string;
        totalWithTax: any;
        subTotalWithTax: any;
        lines: Array<{
            id: string;
            quantity: number;
            shortOfStock: boolean;
            discountedLinePrice: any;
            discountedLinePriceWithTax: any;
            discountedUnitPriceWithTax: any;
            compareAtPrice?: number | null;
            featuredAsset?: { preview: string } | null;
            tierProgress?: {
                facetName: string;
                metric: TierMetric;
                current: number;
                currentPercent?: number | null;
                nextThreshold?: number | null;
                nextPercent?: number | null;
            } | null;
            productVariant: {
                id: string;
                sku: string;
                name: string;
                price: any;
                currencyCode: CurrencyCode;
                stockLevel: string;
                availableForOrder: boolean;
                customFields?: {
                    weight?: number | null;
                    unitName?: string | null;
                    unitRatioToBase?: number | null;
                    unitWeightKg?: number | null;
                    unitVolumeM3?: number | null;
                } | null;
                product: {
                    id: string;
                    name: string;
                    slug: string;
                    manufacturer?: { name?: string | null } | null;
                    packagingLevels: Array<{ name: string; ratioToBase: number }>;
                };
            };
        }>;
    } | null;
};

export type AddToCartMutationVariables = Exact<{
    variantId: Scalars['ID']['input'];
    qty: Scalars['Int']['input'];
}>;

export type AddToCartMutation = {
    addItemToOrder:
        | {
              __typename: 'InsufficientStockError';
              errorCode: ErrorCode;
              message: string;
              quantityAvailable: number;
          }
        | { __typename: 'NegativeQuantityError'; errorCode: ErrorCode; message: string }
        | {
              __typename: 'Order';
              id: string;
              totalWithTax: any;
              lines: Array<{
                  id: string;
                  quantity: number;
                  discountedUnitPriceWithTax: any;
                  compareAtPrice?: number | null;
                  productVariant: {
                      id: string;
                      product: { manufacturer?: { name?: string | null } | null };
                  };
              }>;
          }
        | { __typename: 'OrderInterceptorError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderLimitError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderModificationError'; errorCode: ErrorCode; message: string };
};

export type ResumeAddingItemsMutationVariables = Exact<{ [key: string]: never }>;

export type ResumeAddingItemsMutation = {
    transitionOrderToState?:
        | { __typename: 'Order' }
        | { __typename: 'OrderStateTransitionError' }
        | null;
};

export type AdjustCartLineMutationVariables = Exact<{
    lineId: Scalars['ID']['input'];
    qty: Scalars['Int']['input'];
}>;

export type AdjustCartLineMutation = {
    adjustOrderLine:
        | {
              __typename: 'InsufficientStockError';
              errorCode: ErrorCode;
              message: string;
              quantityAvailable: number;
          }
        | { __typename: 'NegativeQuantityError'; errorCode: ErrorCode; message: string }
        | {
              __typename: 'Order';
              id: string;
              totalWithTax: any;
              lines: Array<{ id: string; quantity: number }>;
          }
        | { __typename: 'OrderInterceptorError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderLimitError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderModificationError'; errorCode: ErrorCode; message: string };
};

export type RemoveCartLineMutationVariables = Exact<{
    lineId: Scalars['ID']['input'];
}>;

export type RemoveCartLineMutation = {
    removeOrderLine:
        | {
              __typename: 'Order';
              id: string;
              totalWithTax: any;
              lines: Array<{ id: string; quantity: number }>;
          }
        | { __typename: 'OrderInterceptorError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderModificationError'; errorCode: ErrorCode; message: string };
};

export type RemoveAllCartLinesMutationVariables = Exact<{ [key: string]: never }>;

export type RemoveAllCartLinesMutation = {
    removeAllOrderLines:
        | { __typename: 'Order'; id: string; totalWithTax: any }
        | { __typename: 'OrderInterceptorError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderModificationError'; errorCode: ErrorCode; message: string };
};

export type EligibleShippingMethodsForCheckoutQueryVariables = Exact<{ [key: string]: never }>;

export type EligibleShippingMethodsForCheckoutQuery = {
    eligibleShippingMethods: Array<{ id: string; code: string }>;
};

export type SetOrderShippingMethodForCheckoutMutationVariables = Exact<{
    id: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
}>;

export type SetOrderShippingMethodForCheckoutMutation = {
    setOrderShippingMethod:
        | { __typename: 'IneligibleShippingMethodError'; errorCode: ErrorCode; message: string }
        | { __typename: 'NoActiveOrderError'; errorCode: ErrorCode; message: string }
        | { __typename: 'Order' }
        | { __typename: 'OrderModificationError'; errorCode: ErrorCode; message: string };
};

export type TransitionToArrangingPaymentMutationVariables = Exact<{ [key: string]: never }>;

export type TransitionToArrangingPaymentMutation = {
    transitionOrderToState?:
        | { __typename: 'Order' }
        | { __typename: 'OrderStateTransitionError'; errorCode: ErrorCode; message: string }
        | null;
};

export type CompleteOrderPaymentMutationVariables = Exact<{
    method: Scalars['String']['input'];
    metadata: Scalars['JSON']['input'];
}>;

export type CompleteOrderPaymentMutation = {
    addPaymentToOrder:
        | { __typename: 'CouponRemovedDuringCheckoutError'; errorCode: ErrorCode; message: string }
        | { __typename: 'IneligiblePaymentMethodError'; errorCode: ErrorCode; message: string }
        | { __typename: 'NoActiveOrderError'; errorCode: ErrorCode; message: string }
        | { __typename: 'Order'; id: string; code: string }
        | { __typename: 'OrderPaymentStateError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderStateTransitionError'; errorCode: ErrorCode; message: string }
        | {
              __typename: 'PaymentDeclinedError';
              errorCode: ErrorCode;
              message: string;
              paymentErrorMessage: string;
          }
        | { __typename: 'PaymentFailedError'; errorCode: ErrorCode; message: string };
};

export type CompleteOnlinePaymentMutationVariables = Exact<{
    status: Scalars['JSON']['input'];
}>;

export type CompleteOnlinePaymentMutation = {
    addPaymentToOrder:
        | { __typename: 'CouponRemovedDuringCheckoutError'; errorCode: ErrorCode; message: string }
        | { __typename: 'IneligiblePaymentMethodError'; errorCode: ErrorCode; message: string }
        | { __typename: 'NoActiveOrderError'; errorCode: ErrorCode; message: string }
        | { __typename: 'Order' }
        | { __typename: 'OrderPaymentStateError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderStateTransitionError'; errorCode: ErrorCode; message: string }
        | {
              __typename: 'PaymentDeclinedError';
              errorCode: ErrorCode;
              message: string;
              paymentErrorMessage: string;
          }
        | { __typename: 'PaymentFailedError'; errorCode: ErrorCode; message: string };
};

export type RemoveCartLineInBatchMutationVariables = Exact<{
    lineId: Scalars['ID']['input'];
}>;

export type RemoveCartLineInBatchMutation = {
    removeOrderLine:
        | { __typename: 'Order' }
        | { __typename: 'OrderInterceptorError'; errorCode: ErrorCode; message: string }
        | { __typename: 'OrderModificationError'; errorCode: ErrorCode; message: string };
};

export type CatalogCollectionsQueryVariables = Exact<{
    skip: Scalars['Int']['input'];
    take: Scalars['Int']['input'];
}>;

export type CatalogCollectionsQuery = {
    collections: {
        totalItems: number;
        items: Array<{
            id: string;
            name: string;
            slug: string;
            featuredAsset?: { preview: string } | null;
            breadcrumbs: Array<{ id: string; name: string; slug: string }>;
        }>;
    };
};

export type DefaultCurrencyQueryVariables = Exact<{ [key: string]: never }>;

export type DefaultCurrencyQuery = { activeChannel: { defaultCurrencyCode: CurrencyCode } };

export type GeoConfigQueryVariables = Exact<{ [key: string]: never }>;

export type GeoConfigQuery = {
    geoConfig: {
        defaultProvider?: string | null;
        defaultLatitude?: number | null;
        defaultLongitude?: number | null;
        defaultZoom?: number | null;
        providers: Array<{ key: string; publicKey?: string | null; params?: string | null }>;
    };
};

export type SearchAddressQueryVariables = Exact<{
    query: Scalars['String']['input'];
    biasLatitude?: InputMaybe<Scalars['Float']['input']>;
    biasLongitude?: InputMaybe<Scalars['Float']['input']>;
    provider?: InputMaybe<Scalars['String']['input']>;
}>;

export type SearchAddressQuery = {
    searchAddress: Array<{ address: string; latitude?: number | null; longitude?: number | null }>;
};

export type ReverseGeocodeQueryVariables = Exact<{
    latitude: Scalars['Float']['input'];
    longitude: Scalars['Float']['input'];
    provider?: InputMaybe<Scalars['String']['input']>;
}>;

export type ReverseGeocodeQuery = { reverseGeocode?: string | null };

export type OrderStatusesQueryVariables = Exact<{ [key: string]: never }>;

export type OrderStatusesQuery = {
    orderStatuses: Array<{
        code: string;
        name: string;
        description: string;
        customerGroup: string;
        terminal: boolean;
        cancelled: boolean;
        rejected: boolean;
        customerVisible: boolean;
    }>;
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
export const CatalogSearchItemFragmentDoc = new TypedDocumentString(
    `
    fragment CatalogSearchItem on SearchResult {
  productId
  productVariantId
  productName
  manufacturer {
    name
  }
  galleryPreviews
  slug
  sku
  priceWithTax {
    ... on SinglePrice {
      value
    }
    ... on PriceRange {
      min
    }
  }
  currencyCode
  stockLevel
  unitName
  unitRatioToBase
  multiplicity
  packagingLevels {
    name
    ratioToBase
  }
  facetValueIds
  customerPrice
  compareAtPrice
  discountTiers {
    percent
    minWeightKg
    minAmount
  }
  matchReasons
}
    `,
    { fragmentName: 'CatalogSearchItem' },
) as unknown as TypedDocumentString<CatalogSearchItemFragment, unknown>;
export const ProductWidgetFieldsFragmentDoc = new TypedDocumentString(
    `
    fragment ProductWidgetFields on Product {
  id
  name
  slug
  assets {
    preview
  }
  manufacturer {
    name
  }
  variants {
    id
    sku
    price
    customerPrice
    compareAtPrice
    discountTiers {
      percent
      minWeightKg
      minAmount
    }
    currencyCode
    stockLevel
    customFields {
      unitName
      unitRatioToBase
      multiplicity
    }
  }
  facetValues {
    id
    name
    facet {
      code
      name
    }
  }
}
    `,
    { fragmentName: 'ProductWidgetFields' },
) as unknown as TypedDocumentString<ProductWidgetFieldsFragment, unknown>;
export const ConfirmEmailAddressDocument = new TypedDocumentString(`
    mutation ConfirmEmailAddress($token: String!) {
  confirmEmailAddress(token: $token)
}
    `) as unknown as TypedDocumentString<
    ConfirmEmailAddressMutation,
    ConfirmEmailAddressMutationVariables
>;
export const LegalDocumentDocument = new TypedDocumentString(`
    query LegalDocument($kind: String!, $locale: String) {
  legalDocument(kind: $kind, locale: $locale) {
    kind
    version
    versionLabel
    locale
    title
    body
    effectiveDate
  }
}
    `) as unknown as TypedDocumentString<LegalDocumentQuery, LegalDocumentQueryVariables>;
export const LegalConsentOfferDocument = new TypedDocumentString(`
    query LegalConsentOffer {
  legalConsentOffer {
    kind
    version
    requiredVersion
    required
  }
}
    `) as unknown as TypedDocumentString<LegalConsentOfferQuery, LegalConsentOfferQueryVariables>;
export const LegalDocumentStatusDocument = new TypedDocumentString(`
    query LegalDocumentStatus {
  legalDocumentStatus {
    kind
    version
    required
    accepted
    pending
  }
}
    `) as unknown as TypedDocumentString<
    LegalDocumentStatusQuery,
    LegalDocumentStatusQueryVariables
>;
export const AcceptLegalDocumentsDocument = new TypedDocumentString(`
    mutation AcceptLegalDocuments($input: [LegalAcceptanceInput!]!, $locale: String) {
  acceptLegalDocuments(input: $input, locale: $locale) {
    kind
    version
    required
    accepted
    pending
  }
}
    `) as unknown as TypedDocumentString<
    AcceptLegalDocumentsMutation,
    AcceptLegalDocumentsMutationVariables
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
export const TwoFactorRequiredDocument = new TypedDocumentString(`
    query TwoFactorRequired {
  twoFactorRequired
}
    `) as unknown as TypedDocumentString<TwoFactorRequiredQuery, TwoFactorRequiredQueryVariables>;
export const CatalogProductsDocument = new TypedDocumentString(`
    query CatalogProducts($term: String, $take: Int!, $skip: Int!, $collectionSlug: String, $facetValueFilters: [FacetValueFilterInput!], $characteristicFilters: [CharacteristicFilterInput!], $inStock: Boolean, $priceRangeWithTax: PriceRangeInput, $sort: SearchResultSortParameter) {
  search(
    input: {term: $term, take: $take, skip: $skip, groupByProduct: true, collectionSlug: $collectionSlug, facetValueFilters: $facetValueFilters, characteristicFilters: $characteristicFilters, inStock: $inStock, priceRangeWithTax: $priceRangeWithTax, sort: $sort}
  ) {
    totalItems
    skuMatches {
      total
      items {
        ...CatalogSearchItem
      }
    }
    partNumberMatches {
      total
      items {
        ...CatalogSearchItem
      }
    }
    manufacturerCodeMatches {
      total
      items {
        ...CatalogSearchItem
      }
    }
    crossMatches {
      total
      items {
        ...CatalogSearchItem
      }
    }
    prefixMatches {
      total
      items {
        ...CatalogSearchItem
      }
    }
    items {
      ...CatalogSearchItem
    }
    facetValues {
      facetValue {
        id
        code
        name
        facet {
          code
          name
        }
      }
      count
    }
  }
}
    fragment CatalogSearchItem on SearchResult {
  productId
  productVariantId
  productName
  manufacturer {
    name
  }
  galleryPreviews
  slug
  sku
  priceWithTax {
    ... on SinglePrice {
      value
    }
    ... on PriceRange {
      min
    }
  }
  currencyCode
  stockLevel
  unitName
  unitRatioToBase
  multiplicity
  packagingLevels {
    name
    ratioToBase
  }
  facetValueIds
  customerPrice
  compareAtPrice
  discountTiers {
    percent
    minWeightKg
    minAmount
  }
  matchReasons
}`) as unknown as TypedDocumentString<CatalogProductsQuery, CatalogProductsQueryVariables>;
export const CatalogFacetsDocument = new TypedDocumentString(`
    query CatalogFacets($term: String, $collectionSlug: String, $inStock: Boolean, $priceRangeWithTax: PriceRangeInput) {
  search(
    input: {term: $term, take: 0, skip: 0, groupByProduct: true, collectionSlug: $collectionSlug, inStock: $inStock, priceRangeWithTax: $priceRangeWithTax}
  ) {
    collections {
      collection {
        slug
      }
      count
    }
    characteristicKinds {
      key
      kind
      count
      min
      max
      trueCount
      falseCount
    }
    facetValues {
      facetValue {
        id
        code
        name
        facet {
          code
          name
        }
      }
      count
    }
  }
}
    `) as unknown as TypedDocumentString<CatalogFacetsQuery, CatalogFacetsQueryVariables>;
export const SearchCapabilitiesDocument = new TypedDocumentString(`
    query SearchCapabilities {
  searchCapabilities {
    sortKeys
    priceRange
    typedCharacteristicFilters
  }
}
    `) as unknown as TypedDocumentString<SearchCapabilitiesQuery, SearchCapabilitiesQueryVariables>;
export const CatalogCollectionBySlugDocument = new TypedDocumentString(`
    query CatalogCollectionBySlug($slug: String!) {
  collection(slug: $slug) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    CatalogCollectionBySlugQuery,
    CatalogCollectionBySlugQueryVariables
>;
export const CreditWarningPercentDocument = new TypedDocumentString(`
    query CreditWarningPercent {
  creditWarningPercent
}
    `) as unknown as TypedDocumentString<
    CreditWarningPercentQuery,
    CreditWarningPercentQueryVariables
>;
export const SearchSuggestionsDocument = new TypedDocumentString(`
    query SearchSuggestions($term: String!, $collectionSlug: String) {
  search(
    input: {term: $term, take: 5, skip: 0, groupByProduct: true, collectionSlug: $collectionSlug}
  ) {
    skuMatches {
      items {
        productId
        productName
        manufacturer {
          name
        }
        slug
        sku
      }
    }
    partNumberMatches {
      items {
        productId
        productName
        manufacturer {
          name
        }
        slug
        sku
      }
    }
    manufacturerCodeMatches {
      items {
        productId
        productName
        manufacturer {
          name
        }
        slug
        sku
      }
    }
    items {
      productId
      productName
      manufacturer {
        name
      }
      slug
      sku
    }
  }
}
    `) as unknown as TypedDocumentString<SearchSuggestionsQuery, SearchSuggestionsQueryVariables>;
export const VariantTierProgressDocument = new TypedDocumentString(`
    query VariantTierProgress($ids: [String!]) {
  products(options: {take: 100, filter: {id: {in: $ids}}}) {
    items {
      variants {
        id
        tierProgress {
          facetName
          metric
          current
          currentPercent
          nextThreshold
          nextPercent
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    VariantTierProgressQuery,
    VariantTierProgressQueryVariables
>;
export const MultiplicityEnforcedDocument = new TypedDocumentString(`
    query MultiplicityEnforced {
  multiplicityEnforced
}
    `) as unknown as TypedDocumentString<
    MultiplicityEnforcedQuery,
    MultiplicityEnforcedQueryVariables
>;
export const PackagesOnlySalesDocument = new TypedDocumentString(`
    query PackagesOnlySales {
  packagesOnlySales
}
    `) as unknown as TypedDocumentString<PackagesOnlySalesQuery, PackagesOnlySalesQueryVariables>;
export const NewArrivalProductIdsDocument = new TypedDocumentString(`
    query NewArrivalProductIds {
  newArrivalProductIds(take: 12, sinceDays: 7)
}
    `) as unknown as TypedDocumentString<
    NewArrivalProductIdsQuery,
    NewArrivalProductIdsQueryVariables
>;
export const SaleProductIdsDocument = new TypedDocumentString(`
    query SaleProductIds {
  saleProductIds(take: 40)
}
    `) as unknown as TypedDocumentString<SaleProductIdsQuery, SaleProductIdsQueryVariables>;
export const PopularProductIdsDocument = new TypedDocumentString(`
    query PopularProductIds {
  popularProductIds(take: 12)
}
    `) as unknown as TypedDocumentString<PopularProductIdsQuery, PopularProductIdsQueryVariables>;
export const WidgetProductsDocument = new TypedDocumentString(`
    query WidgetProducts($ids: [String!]!, $take: Int!) {
  products(options: {take: $take, filter: {id: {in: $ids}}}) {
    items {
      ...ProductWidgetFields
    }
  }
}
    fragment ProductWidgetFields on Product {
  id
  name
  slug
  assets {
    preview
  }
  manufacturer {
    name
  }
  variants {
    id
    sku
    price
    customerPrice
    compareAtPrice
    discountTiers {
      percent
      minWeightKg
      minAmount
    }
    currencyCode
    stockLevel
    customFields {
      unitName
      unitRatioToBase
      multiplicity
    }
  }
  facetValues {
    id
    name
    facet {
      code
      name
    }
  }
}`) as unknown as TypedDocumentString<WidgetProductsQuery, WidgetProductsQueryVariables>;
export const MyContractsDocument = new TypedDocumentString(`
    query MyContracts {
  myContracts {
    id
    name
    currency
    creditLimit
    paymentDelayDays
    debtDaysLimit
  }
}
    `) as unknown as TypedDocumentString<MyContractsQuery, MyContractsQueryVariables>;
export const IssueContractProformaInvoiceDocument = new TypedDocumentString(`
    mutation IssueContractProformaInvoice($input: IssueContractProformaInvoiceInput!) {
  issueContractProformaInvoice(input: $input) {
    id
    number
  }
}
    `) as unknown as TypedDocumentString<
    IssueContractProformaInvoiceMutation,
    IssueContractProformaInvoiceMutationVariables
>;
export const ContractProformaDocumentDocument = new TypedDocumentString(`
    query ContractProformaDocument($id: ID!) {
  proformaInvoice(id: $id) {
    id
    document {
      status
      pdfUrl
    }
  }
}
    `) as unknown as TypedDocumentString<
    ContractProformaDocumentQuery,
    ContractProformaDocumentQueryVariables
>;
export const SettingsProfileDocument = new TypedDocumentString(`
    query SettingsProfile {
  activeCustomer {
    id
    firstName
    lastName
    phoneNumber
    emailAddress
  }
}
    `) as unknown as TypedDocumentString<SettingsProfileQuery, SettingsProfileQueryVariables>;
export const UpdateCustomerForSettingsDocument = new TypedDocumentString(`
    mutation UpdateCustomerForSettings($input: UpdateCustomerInput!) {
  updateCustomer(input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<
    UpdateCustomerForSettingsMutation,
    UpdateCustomerForSettingsMutationVariables
>;
export const UpdateCustomerPasswordForSettingsDocument = new TypedDocumentString(`
    mutation UpdateCustomerPasswordForSettings($currentPassword: String!, $newPassword: String!) {
  updateCustomerPassword(
    currentPassword: $currentPassword
    newPassword: $newPassword
  ) {
    ... on Success {
      success
    }
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<
    UpdateCustomerPasswordForSettingsMutation,
    UpdateCustomerPasswordForSettingsMutationVariables
>;
export const ProductDetailDocument = new TypedDocumentString(`
    query ProductDetail($slug: String!) {
  packagesOnlySales
  multiplicityEnforced
  product(slug: $slug) {
    id
    name
    slug
    description
    packagingLevels {
      name
      ratioToBase
    }
    assets {
      preview
    }
    customFields {
      fullName
      manufacturerPartNumber
    }
    variants {
      id
      sku
      price
      customerPrice
      compareAtPrice
      currencyCode
      stockLevel
      customFields {
        multiplicity
        unitName
        unitRatioToBase
        weight
      }
    }
    facetValues {
      name
      facet {
        code
        name
      }
    }
    manufacturer {
      name
    }
    collections {
      id
      name
      slug
      breadcrumbs {
        id
        name
        slug
      }
    }
  }
}
    `) as unknown as TypedDocumentString<ProductDetailQuery, ProductDetailQueryVariables>;
export const CreditPreviewDocument = new TypedDocumentString(`
    query CreditPreview {
  deferredCreditPreview {
    exceeded
    overdue
    availableCredit
    orderAmount
    shippableAmount
    limitControlled
    allowExceedingCreditLimit
    acknowledgementRequired
    payableCardAmount
    availableForms
  }
}
    `) as unknown as TypedDocumentString<CreditPreviewQuery, CreditPreviewQueryVariables>;
export const MyTradingPointsForDeliverySelectorDocument = new TypedDocumentString(`
    query MyTradingPointsForDeliverySelector {
  myTradingPoints {
    id
    name
    address
    isActive
  }
}
    `) as unknown as TypedDocumentString<
    MyTradingPointsForDeliverySelectorQuery,
    MyTradingPointsForDeliverySelectorQueryVariables
>;
export const SetPreferredTradingPointForDeliverySelectorDocument = new TypedDocumentString(`
    mutation SetPreferredTradingPointForDeliverySelector($id: ID!) {
  setPreferredTradingPoint(tradingPointId: $id)
}
    `) as unknown as TypedDocumentString<
    SetPreferredTradingPointForDeliverySelectorMutation,
    SetPreferredTradingPointForDeliverySelectorMutationVariables
>;
export const OrderCreatedDocument = new TypedDocumentString(`
    query OrderCreated($code: String!) {
  orderByCode(code: $code) {
    id
    code
    orderPlacedAt
    payments {
      method
      metadata
    }
    shippingLines {
      shippingMethod {
        name
      }
    }
    customFields {
      tradingPointId
    }
  }
  myTradingPoints {
    id
    name
    address
  }
  myProformaInvoices(options: {orderCode: $code, take: 50}) {
    items {
      id
      number
      version
      status
      document {
        status
        pdfUrl
      }
    }
  }
}
    `) as unknown as TypedDocumentString<OrderCreatedQuery, OrderCreatedQueryVariables>;
export const OrderProformaInvoicesDocument = new TypedDocumentString(`
    query OrderProformaInvoices($orderCode: String!) {
  myProformaInvoices(options: {orderCode: $orderCode, take: 50}) {
    items {
      id
      number
      version
      status
      displayStatus
      amount
      currencyCode
      orderChangedDifference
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
}
    `) as unknown as TypedDocumentString<
    OrderProformaInvoicesQuery,
    OrderProformaInvoicesQueryVariables
>;
export const RequestProformaInvoicesDocument = new TypedDocumentString(`
    mutation RequestProformaInvoices($orderCode: String!) {
  requestProformaInvoices(orderCode: $orderCode) {
    id
    number
    version
    status
    displayStatus
  }
}
    `) as unknown as TypedDocumentString<
    RequestProformaInvoicesMutation,
    RequestProformaInvoicesMutationVariables
>;
export const PaymentResultOrderDocument = new TypedDocumentString(`
    query PaymentResultOrder($code: String!) {
  orderByCode(code: $code) {
    id
    code
    totalWithTax
    currencyCode
    customFields {
      isExternal
      erpRegistrationDocumentNumber
    }
    payments {
      id
      method
      amount
      state
      transactionId
      createdAt
    }
  }
}
    `) as unknown as TypedDocumentString<PaymentResultOrderQuery, PaymentResultOrderQueryVariables>;
export const MyContractFilesDocument = new TypedDocumentString(`
    query MyContractFiles($skip: Int, $take: Int) {
  myContractFiles(skip: $skip, take: $take) {
    items {
      uuid
      contractId
      contractName
      kind
      fileName
      createdAt
      downloadUrl
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<MyContractFilesQuery, MyContractFilesQueryVariables>;
export const MyDocumentsDocument = new TypedDocumentString(`
    query MyDocuments($options: DocumentListOptions) {
  myDocuments(options: $options) {
    items {
      id
      type
      number
      issueDate
      amount
      currencyCode
      status
      orderId
      fileUrl
      pdfUrl
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<MyDocumentsQuery, MyDocumentsQueryVariables>;
export const FavoriteProductsDocument = new TypedDocumentString(`
    query FavoriteProducts($ids: [String!]!, $take: Int!) {
  products(options: {take: $take, filter: {id: {in: $ids}}}) {
    items {
      id
      name
      slug
      assets {
        preview
      }
      manufacturer {
        name
      }
      variants {
        id
        sku
        price
        customerPrice
        compareAtPrice
        currencyCode
        stockLevel
        customFields {
          unitName
          unitRatioToBase
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<FavoriteProductsQuery, FavoriteProductsQueryVariables>;
export const CancelOrderDocument = new TypedDocumentString(`
    mutation CancelOrder($code: String!) {
  cancelOrder(code: $code) {
    ... on OrderCancelSuccess {
      outcome
    }
    ... on OrderCancelRefused {
      reason
      message
    }
  }
}
    `) as unknown as TypedDocumentString<CancelOrderMutation, CancelOrderMutationVariables>;
export const MyOrdersDocument = new TypedDocumentString(`
    query MyOrders($options: OrderListOptions, $search: String) {
  myOrders(options: $options, search: $search) {
    items {
      id
      code
      state
      createdAt
      totalWithTax
      currencyCode
      lines {
        id
        quantity
        discountedLinePriceWithTax
        productVariant {
          id
          customFields {
            unitName
            unitRatioToBase
          }
          sku
          name
          product {
            name
            slug
          }
        }
      }
      shippingAddress {
        fullName
        streetLine1
        city
      }
      customFields {
        erpStatus
        erpStatusAt
        erpOrderStatus
        isExternal
        erpRegistrationDocumentNumber
      }
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<MyOrdersQuery, MyOrdersQueryVariables>;
export const OrderDetailDocument = new TypedDocumentString(`
    query OrderDetail($id: ID!) {
  order(id: $id) {
    id
    code
    state
    cancellable
    createdAt
    totalWithTax
    shippableAmount
    subTotalWithTax
    shippingWithTax
    currencyCode
    lines {
      id
      quantity
      shortOfStock
      discountedUnitPriceWithTax
      discountedLinePriceWithTax
      reserved
      reservedUntil
      productVariant {
        id
        customFields {
          unitName
          unitRatioToBase
        }
        sku
        name
        product {
          name
          slug
        }
      }
    }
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
        customerVisible
      }
    }
    shippingAddress {
      fullName
      streetLine1
      streetLine2
      city
      postalCode
      country
    }
    customFields {
      cancelRequestStatus
      erpStatus
      erpStatusAt
      erpOrderStatus
      erpPaidAmount
      erpRegistrationStatus
      erpRegistrationDocumentNumber
      tradingPointId
    }
  }
  myTradingPoints {
    id
    name
    address
  }
}
    `) as unknown as TypedDocumentString<OrderDetailQuery, OrderDetailQueryVariables>;
export const MyAdvanceBalanceDocument = new TypedDocumentString(`
    query MyAdvanceBalance {
  myAdvanceBalance {
    amount
    currencyCode
  }
}
    `) as unknown as TypedDocumentString<MyAdvanceBalanceQuery, MyAdvanceBalanceQueryVariables>;
export const MyProformaInvoicesDocument = new TypedDocumentString(`
    query MyProformaInvoices($options: ProformaInvoiceListOptions) {
  myProformaInvoices(options: $options) {
    items {
      id
      number
      version
      supersededBy {
        id
        number
        version
      }
      orderId
      organizationId
      amount
      currencyCode
      displayStatus
      kind
      contractName
      issuedAt
      dueDate
      document {
        status
        pdfUrl
      }
      order {
        id
        code
      }
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<MyProformaInvoicesQuery, MyProformaInvoicesQueryVariables>;
export const PayProformaInvoiceDocument = new TypedDocumentString(`
    mutation PayProformaInvoice($proformaInvoiceId: ID!, $status: String!) {
  payProformaInvoice(proformaInvoiceId: $proformaInvoiceId, status: $status) {
    id
    status
  }
}
    `) as unknown as TypedDocumentString<
    PayProformaInvoiceMutation,
    PayProformaInvoiceMutationVariables
>;
export const PaymentStubAvailableDocument = new TypedDocumentString(`
    query PaymentStubAvailable {
  paymentStubAvailable
}
    `) as unknown as TypedDocumentString<
    PaymentStubAvailableQuery,
    PaymentStubAvailableQueryVariables
>;
export const ProformaInvoiceDetailDocument = new TypedDocumentString(`
    query ProformaInvoiceDetail($id: ID!) {
  proformaInvoice(id: $id) {
    id
    number
    version
    orderId
    organizationId
    amount
    currencyCode
    displayStatus
    issuedAt
    dueDate
    kind
    contractName
    salesInvoiceNumber
    orderChangedDifference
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
    seller {
      legalName
      inn
      kpp
      legalAddress
      bankName
      bankAccount
      bankBik
      correspondentAccount
    }
    document {
      status
      pdfUrl
    }
    order {
      id
      code
    }
    lines {
      quantity
      unitPriceWithTax
      linePriceWithTax
      productVariant {
        name
        sku
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    ProformaInvoiceDetailQuery,
    ProformaInvoiceDetailQueryVariables
>;
export const SettlementDocumentsDocument = new TypedDocumentString(`
    query SettlementDocuments($filter: SettlementDocumentFilter, $skip: Int, $take: Int) {
  settlementDocuments(filter: $filter, skip: $skip, take: $take) {
    items {
      id
      documentType
      documentTypeLabel
      category
      number
      date
      organizationId
      organizationName
      contractId
      contractName
      currency
      amount
      dueDate
      paymentStatus
      openAmount
      orders {
        orderId
        orderCode
        orderErpId
      }
    }
    totalItems
    hiddenSummary {
      currency
      count
      netAmount
    }
  }
}
    `) as unknown as TypedDocumentString<
    SettlementDocumentsQuery,
    SettlementDocumentsQueryVariables
>;
export const SettlementBalancesDocument = new TypedDocumentString(`
    query SettlementBalances($contractId: String, $organizationId: String) {
  settlementBalances(contractId: $contractId, organizationId: $organizationId) {
    organizationId
    organizationName
    contractId
    contractName
    currency
    openingBalance
    currentBalance
    overdue
    unexplained
  }
}
    `) as unknown as TypedDocumentString<SettlementBalancesQuery, SettlementBalancesQueryVariables>;
export const ExchangeActingTicketDocument = new TypedDocumentString(`
    mutation ExchangeActingTicket($ticket: String!) {
  exchangeActingTicket(ticket: $ticket) {
    token
    expiresAt
    administratorId
    administratorName
    counterpartyId
    tradingPointId
  }
}
    `) as unknown as TypedDocumentString<
    ExchangeActingTicketMutation,
    ExchangeActingTicketMutationVariables
>;
export const FinishActingSessionDocument = new TypedDocumentString(`
    mutation FinishActingSession {
  finishActingSession
}
    `) as unknown as TypedDocumentString<
    FinishActingSessionMutation,
    FinishActingSessionMutationVariables
>;
export const ActiveCustomerForAuthDocument = new TypedDocumentString(`
    query ActiveCustomerForAuth {
  activeCustomer {
    id
    firstName
    lastName
    emailAddress
    customFields {
      portalRole
      preferredTradingPointId
    }
    counterparty {
      id
      erpId
      fullName
      inn
      creditLimit
      creditBalance
      paymentDelayDays
      priceType
    }
    preferredTradingPoint {
      id
      name
      address
      workingHours
      deliveryComment
    }
    user {
      customFields {
        passwordChangeRequired
      }
    }
  }
}
    `) as unknown as TypedDocumentString<
    ActiveCustomerForAuthQuery,
    ActiveCustomerForAuthQueryVariables
>;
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
export const ResetPasswordFromAuthStoreDocument = new TypedDocumentString(`
    mutation ResetPasswordFromAuthStore($token: String!, $password: String!) {
  resetPassword(token: $token, password: $password) {
    __typename
    ... on CurrentUser {
      id
    }
    ... on ErrorResult {
      errorCode
    }
  }
}
    `) as unknown as TypedDocumentString<
    ResetPasswordFromAuthStoreMutation,
    ResetPasswordFromAuthStoreMutationVariables
>;
export const VerifyAccountFromAuthStoreDocument = new TypedDocumentString(`
    mutation VerifyAccountFromAuthStore($token: String!, $password: String!) {
  verifyCustomerAccount(token: $token, password: $password) {
    __typename
    ... on CurrentUser {
      id
    }
    ... on ErrorResult {
      errorCode
    }
  }
}
    `) as unknown as TypedDocumentString<
    VerifyAccountFromAuthStoreMutation,
    VerifyAccountFromAuthStoreMutationVariables
>;
export const LogoutFromAuthStoreDocument = new TypedDocumentString(`
    mutation LogoutFromAuthStore {
  logout {
    success
  }
}
    `) as unknown as TypedDocumentString<
    LogoutFromAuthStoreMutation,
    LogoutFromAuthStoreMutationVariables
>;
export const ActiveOrderDocument = new TypedDocumentString(`
    query ActiveOrder {
  activeOrder {
    id
    code
    state
    totalWithTax
    subTotalWithTax
    lines {
      id
      quantity
      shortOfStock
      featuredAsset {
        preview
      }
      discountedLinePrice
      discountedLinePriceWithTax
      discountedUnitPriceWithTax
      compareAtPrice
      tierProgress {
        facetName
        metric
        current
        currentPercent
        nextThreshold
        nextPercent
      }
      productVariant {
        id
        sku
        name
        price
        currencyCode
        stockLevel
        availableForOrder
        customFields {
          weight
          unitName
          unitRatioToBase
          unitWeightKg
          unitVolumeM3
        }
        product {
          id
          name
          slug
          manufacturer {
            name
          }
          packagingLevels {
            name
            ratioToBase
          }
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<ActiveOrderQuery, ActiveOrderQueryVariables>;
export const AddToCartDocument = new TypedDocumentString(`
    mutation AddToCart($variantId: ID!, $qty: Int!) {
  addItemToOrder(productVariantId: $variantId, quantity: $qty) {
    __typename
    ... on Order {
      id
      totalWithTax
      lines {
        id
        quantity
        discountedUnitPriceWithTax
        compareAtPrice
        productVariant {
          id
          product {
            manufacturer {
              name
            }
          }
        }
      }
    }
    ... on InsufficientStockError {
      errorCode
      message
      quantityAvailable
    }
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<AddToCartMutation, AddToCartMutationVariables>;
export const ResumeAddingItemsDocument = new TypedDocumentString(`
    mutation ResumeAddingItems {
  transitionOrderToState(state: "AddingItems") {
    __typename
  }
}
    `) as unknown as TypedDocumentString<
    ResumeAddingItemsMutation,
    ResumeAddingItemsMutationVariables
>;
export const AdjustCartLineDocument = new TypedDocumentString(`
    mutation AdjustCartLine($lineId: ID!, $qty: Int!) {
  adjustOrderLine(orderLineId: $lineId, quantity: $qty) {
    __typename
    ... on Order {
      id
      totalWithTax
      lines {
        id
        quantity
      }
    }
    ... on InsufficientStockError {
      errorCode
      message
      quantityAvailable
    }
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<AdjustCartLineMutation, AdjustCartLineMutationVariables>;
export const RemoveCartLineDocument = new TypedDocumentString(`
    mutation RemoveCartLine($lineId: ID!) {
  removeOrderLine(orderLineId: $lineId) {
    __typename
    ... on Order {
      id
      totalWithTax
      lines {
        id
        quantity
      }
    }
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<RemoveCartLineMutation, RemoveCartLineMutationVariables>;
export const RemoveAllCartLinesDocument = new TypedDocumentString(`
    mutation RemoveAllCartLines {
  removeAllOrderLines {
    __typename
    ... on Order {
      id
      totalWithTax
    }
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<
    RemoveAllCartLinesMutation,
    RemoveAllCartLinesMutationVariables
>;
export const EligibleShippingMethodsForCheckoutDocument = new TypedDocumentString(`
    query EligibleShippingMethodsForCheckout {
  eligibleShippingMethods {
    id
    code
  }
}
    `) as unknown as TypedDocumentString<
    EligibleShippingMethodsForCheckoutQuery,
    EligibleShippingMethodsForCheckoutQueryVariables
>;
export const SetOrderShippingMethodForCheckoutDocument = new TypedDocumentString(`
    mutation SetOrderShippingMethodForCheckout($id: [ID!]!) {
  setOrderShippingMethod(shippingMethodId: $id) {
    __typename
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<
    SetOrderShippingMethodForCheckoutMutation,
    SetOrderShippingMethodForCheckoutMutationVariables
>;
export const TransitionToArrangingPaymentDocument = new TypedDocumentString(`
    mutation TransitionToArrangingPayment {
  transitionOrderToState(state: "ArrangingPayment") {
    __typename
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<
    TransitionToArrangingPaymentMutation,
    TransitionToArrangingPaymentMutationVariables
>;
export const CompleteOrderPaymentDocument = new TypedDocumentString(`
    mutation CompleteOrderPayment($method: String!, $metadata: JSON!) {
  addPaymentToOrder(input: {method: $method, metadata: $metadata}) {
    __typename
    ... on ErrorResult {
      errorCode
      message
    }
    ... on PaymentDeclinedError {
      paymentErrorMessage
    }
    ... on Order {
      id
      code
    }
  }
}
    `) as unknown as TypedDocumentString<
    CompleteOrderPaymentMutation,
    CompleteOrderPaymentMutationVariables
>;
export const CompleteOnlinePaymentDocument = new TypedDocumentString(`
    mutation CompleteOnlinePayment($status: JSON!) {
  addPaymentToOrder(input: {method: "online-stub", metadata: $status}) {
    __typename
    ... on ErrorResult {
      errorCode
      message
    }
    ... on PaymentDeclinedError {
      paymentErrorMessage
    }
  }
}
    `) as unknown as TypedDocumentString<
    CompleteOnlinePaymentMutation,
    CompleteOnlinePaymentMutationVariables
>;
export const RemoveCartLineInBatchDocument = new TypedDocumentString(`
    mutation RemoveCartLineInBatch($lineId: ID!) {
  removeOrderLine(orderLineId: $lineId) {
    __typename
    ... on ErrorResult {
      errorCode
      message
    }
  }
}
    `) as unknown as TypedDocumentString<
    RemoveCartLineInBatchMutation,
    RemoveCartLineInBatchMutationVariables
>;
export const CatalogCollectionsDocument = new TypedDocumentString(`
    query CatalogCollections($skip: Int!, $take: Int!) {
  collections(options: {skip: $skip, take: $take}) {
    items {
      id
      name
      slug
      featuredAsset {
        preview
      }
      breadcrumbs {
        id
        name
        slug
      }
    }
    totalItems
  }
}
    `) as unknown as TypedDocumentString<CatalogCollectionsQuery, CatalogCollectionsQueryVariables>;
export const DefaultCurrencyDocument = new TypedDocumentString(`
    query DefaultCurrency {
  activeChannel {
    defaultCurrencyCode
  }
}
    `) as unknown as TypedDocumentString<DefaultCurrencyQuery, DefaultCurrencyQueryVariables>;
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
export const OrderStatusesDocument = new TypedDocumentString(`
    query OrderStatuses {
  orderStatuses {
    code
    name
    description
    customerGroup
    terminal
    cancelled
    rejected
    customerVisible
  }
}
    `) as unknown as TypedDocumentString<OrderStatusesQuery, OrderStatusesQueryVariables>;
