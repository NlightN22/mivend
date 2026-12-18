import {
    LanguageCode,
    PluginCommonModule,
    RuntimeVendureConfig,
    VendurePlugin,
} from '@vendure/core';
import { CustomerPricingPlugin } from '@mivend/plugin-customer-pricing';
import { departmentBranchBundle } from './department-branch.bundle';
import { visibilityGrantBundle } from './visibility-grant.bundle';
import { HiddenCategoryFacetValuesService } from './hidden-category-facet-values.service';
import { HiddenCategoryProductsService } from './hidden-category-products.service';
import { HiddenCategoryOrderInterceptor } from './hidden-category-order.interceptor';
import { HiddenCategoryOrderProcess } from './hidden-category-order.process';
import {
    ShopCollectionVisibleVariantsResolver,
    ShopVisibleProductsResolver,
} from './shop-visible-products.resolver';
import {
    ShopProductFacetValuesResolver,
    ShopVariantFacetValuesResolver,
} from './shop-entity-facet-values.resolver';
import { ShopCollectionBreadcrumbsLoader } from './shop-collection-breadcrumbs.loader';
import { ShopCollectionBreadcrumbsResolver } from './shop-collection-breadcrumbs.resolver';
import { adminApiSchema } from './access-control.schema';
import { SystemHealthResolver } from './system-health.resolver';
import { SystemHealthService } from './system-health.service';

import {
    AccessControlResolver,
    AdministratorStatusResolver,
    BranchFieldResolver,
} from './access-control.resolver';
import { AccessScopeService } from './access-scope.service';
import { TeamAdministratorService } from './team-administrator.service';
import { TeamDirectoryResolver } from './team-directory.resolver';
import { TeamDirectoryService } from './team-directory.service';
import { AdministratorActivationService } from './administrator-activation.service';
import { AdministratorProvisioningService } from './administrator-provisioning.service';
import { AdministratorRolesResolver } from './administrator-roles.resolver';
import { AdministratorRolesService } from './administrator-roles.service';
import { BranchService } from './branch.service';
import { DefaultBranchBootstrapService } from './default-branch-bootstrap.service';
import { DefaultChannelCurrencyBootstrapService } from './default-channel-currency-bootstrap.service';
import { CustomerPriceTypeResolver, PriceTypeAdminResolver } from './price-type-admin.resolver';
import { PriceTypeAccessService } from './price-type-access.service';
import { BranchSettingsService } from './branch-settings.service';
import { CreditTermLimitService } from './credit-term-limit.service';
import { DepartmentService } from './department.service';
import { EmployeeService } from './employee.service';
import { ErpUserResolver } from './erp-user.resolver';
import { ErpUserService } from './erp-user.service';
import { UserEnrichmentService } from './user-enrichment.service';
import { Branch } from './entities/branch.entity';
import { BranchSettings } from './entities/branch-settings.entity';
import { CreditTermLimit } from './entities/credit-term-limit.entity';
import { Department } from './entities/department.entity';
import { EmployeeManager } from './entities/employee-manager.entity';
import { ErpPosition } from './entities/erp-position.entity';
import { PositionRoleDefault } from './entities/position-role-default.entity';
import { PositionRoleDefaultResolver } from './position-role-default.resolver';
import { PositionRoleDefaultService } from './position-role-default.service';
import { PositionService } from './position.service';
import { ReportingHierarchyService } from './hierarchy/reporting-hierarchy.service';
import { ReportingGapsResolver } from './hierarchy/reporting-gaps.resolver';
import { ReportingGapsService } from './hierarchy/reporting-gaps.service';
import { ErpUser } from './entities/erp-user.entity';
import { RoleAccessScope } from './entities/role-access-scope.entity';
import { RoleDefaultGrant } from './entities/role-default-grant.entity';
import { RoleProvisioningService } from './role-provisioning.service';
import { RoleScopeConfigService } from './role-scope-config.service';
import { ACCESS_CONTROL_PLUGIN_OPTIONS, AccessControlPluginOptions } from './types';
import { Warehouse } from './entities/warehouse.entity';
import { WarehouseService } from './warehouse.service';

@VendurePlugin({
    imports: [PluginCommonModule, CustomerPricingPlugin],
    entities: [
        RoleAccessScope,
        RoleDefaultGrant,
        Department,
        ErpPosition,
        EmployeeManager,
        Branch,
        Warehouse,
        BranchSettings,
        CreditTermLimit,
        ErpUser,
        PositionRoleDefault,
        ...departmentBranchBundle.entities,
        ...visibilityGrantBundle.entities,
    ],
    providers: [
        ShopCollectionBreadcrumbsLoader,
        ...departmentBranchBundle.providers,
        ...visibilityGrantBundle.providers,
        AccessScopeService,
        HiddenCategoryFacetValuesService,
        HiddenCategoryProductsService,
        TeamAdministratorService,
        TeamDirectoryService,
        RoleScopeConfigService,
        DepartmentService,
        PositionService,
        ReportingHierarchyService,
        ReportingGapsService,
        BranchService,
        WarehouseService,
        BranchSettingsService,
        PriceTypeAccessService,
        EmployeeService,
        CreditTermLimitService,
        UserEnrichmentService,
        ErpUserService,
        PositionRoleDefaultService,
        AdministratorActivationService,
        AdministratorProvisioningService,
        AdministratorRolesService,
        SystemHealthService,
        RoleProvisioningService,
        DefaultBranchBootstrapService,
        DefaultChannelCurrencyBootstrapService,
        {
            provide: ACCESS_CONTROL_PLUGIN_OPTIONS,
            useFactory: (): AccessControlPluginOptions => AccessControlPlugin.options,
        },
    ],
    exports: [
        HiddenCategoryFacetValuesService,
        HiddenCategoryProductsService,
        ...departmentBranchBundle.providers,
        ...visibilityGrantBundle.providers,
        AccessScopeService,
        TeamAdministratorService,
        RoleScopeConfigService,
        DepartmentService,
        PositionService,
        ReportingHierarchyService,
        BranchService,
        WarehouseService,
        BranchSettingsService,
        PriceTypeAccessService,
        EmployeeService,
        CreditTermLimitService,
        UserEnrichmentService,
        ErpUserService,
        AdministratorActivationService,
        AdministratorProvisioningService,
    ],
    adminApiExtensions: {
        schema: adminApiSchema,
        resolvers: [
            AccessControlResolver,
            TeamDirectoryResolver,
            AdministratorStatusResolver,
            BranchFieldResolver,
            ErpUserResolver,
            AdministratorRolesResolver,
            PositionRoleDefaultResolver,
            PriceTypeAdminResolver,
            SystemHealthResolver,
            ReportingGapsResolver,
            ...departmentBranchBundle.resolvers,
            CustomerPriceTypeResolver,
        ],
    },
    shopApiExtensions: {
        resolvers: [
            ShopCollectionBreadcrumbsResolver,
            ShopProductFacetValuesResolver,
            ShopVariantFacetValuesResolver,
            ShopVisibleProductsResolver,
            ShopCollectionVisibleVariantsResolver,
        ],
    },
    configuration: (config: RuntimeVendureConfig) => {
        config.orderOptions.orderInterceptors = [
            ...(config.orderOptions.orderInterceptors ?? []),
            new HiddenCategoryOrderInterceptor(),
        ];
        config.orderOptions.process = [
            ...(config.orderOptions.process ?? []),
            new HiddenCategoryOrderProcess(),
        ];
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            ...departmentBranchBundle.scheduledTasks(),
        ];
        // System-managed: hand edits break the correlation/sync that owns each field.
        // readonly only filters the GraphQL input; direct AdministratorService.update/create() bypasses it.
        config.customFields.Administrator = [
            ...(config.customFields.Administrator ?? []),
            {
                // Informational only; must never gate visibility (see docs/access-control.md).
                name: 'departmentId',
                type: 'string' as const,
                nullable: true,
                readonly: true,
                label: [{ languageCode: LanguageCode.en, value: 'Department ID' }],
            },
            {
                // Resolved from the ERP department id to a Branch.id; the real access-scope filter axis.
                name: 'branchId',
                type: 'string' as const,
                nullable: true,
                readonly: true,
                label: [{ languageCode: LanguageCode.en, value: 'Branch ID' }],
            },
            {
                // Owned by @mivend/plugin-sync; declared here so it can be read without a package dependency.
                // Branch-only: correlates the replica with its Central record; always null on Central.
                name: 'sourceAdministratorId',
                type: 'string' as const,
                nullable: true,
                readonly: true,
                label: [{ languageCode: LanguageCode.en, value: 'Source Administrator ID' }],
            },
            {
                // Anchored once at creation, never re-derived or hand-edited; erpId is the identity, not email.
                // unique: true is a real DB-level constraint (CustomFieldConfig), not just an app-level check.
                name: 'erpId',
                type: 'string' as const,
                nullable: true,
                unique: true,
                readonly: true,
                label: [{ languageCode: LanguageCode.en, value: 'ERP User ID' }],
            },
        ];
        config.customFields.GlobalSettings = [
            ...(config.customFields.GlobalSettings ?? []),
            {
                // Fallback for managers/counterparties with no branchId or no BranchSettings configured yet.
                // Deliberately a bare id, not a copied settings blob, so settings have one source of truth.
                name: 'defaultBranchId',
                type: 'string' as const,
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'Default Branch ID' }],
            },
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class AccessControlPlugin {
    static options: AccessControlPluginOptions = {};

    static init(options: AccessControlPluginOptions): typeof AccessControlPlugin {
        this.options = options;
        return this;
    }
}
