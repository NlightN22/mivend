import { Injectable } from '@nestjs/common';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    Contract,
    ContractFileConfirmService,
    ContractService,
    CounterpartyService,
    localIsoDay,
} from '@mivend/plugin-counterparty';
import { OrganizationRequisites } from '@mivend/plugin-documents';
import { ctxQuery, findBounded } from 'shared';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';
import { In } from 'typeorm';

import { SettingErp } from '../entities/setting-erp.entity';
import { StorageLocationAssignment } from '../entities/storage-location-assignment.entity';
import { UnitRecord } from '../entities/unit-record.entity';
import { StockOrganizationReadService } from '../stock-organization-read.service';
import type { ContractTerm, OrderCheckData } from './order-check-data';
import { LIST_READ_CEILING } from '../read-ceilings';

// ERP setting code (SettingChanged.code example); true = the ERP skips the organization stock check for all.
export const ORGANIZATION_STOCK_IGNORE_SETTING = 'ignoreOrganizationStockCheckForAll';

@Injectable()
export class OrderCheckDataService {
    constructor(
        private connection: TransactionalConnection,
        private stockRead: StockOrganizationReadService,
        private counterparties: CounterpartyService,
        private contracts: ContractService,
        private contractFiles: ContractFileConfirmService,
    ) {}

    async load(ctx: RequestContext, subject: OrderCheckSubject): Promise<OrderCheckData> {
        const productErpIds = [
            ...new Set(subject.lines.map(l => l.productErpId).filter((id): id is string => !!id)),
        ];
        const storageOrganizations = await this.storageOrganizations(
            ctx,
            productErpIds,
            subject.warehouseErpId,
        );
        const contracts = await this.buyerContracts(ctx, subject.buyerCounterpartyId);
        const contractOrganizations = new Set(contracts.map(c => c.organizationId));
        const contractTerms = new Map<string, ContractTerm[]>();
        for (const c of contracts) {
            const terms = contractTerms.get(c.organizationId) ?? [];
            terms.push({
                erpId: c.erpId,
                validFrom: c.validFrom,
                validTo: c.validTo,
                isActive: c.isActive,
            });
            contractTerms.set(c.organizationId, terms);
        }
        const stockAll = await this.stockRead.getOrganizationStockByProduct(ctx, [
            ...storageOrganizations.keys(),
        ]);
        const stockByProduct = new Map<string, Map<string, number>>();
        for (const productErpId of storageOrganizations.keys()) {
            stockByProduct.set(productErpId, stockAll.get(productErpId) ?? new Map());
        }
        const organizationIds = new Set<string>(contractOrganizations);
        for (const line of subject.lines) {
            if (line.organizationErpId) organizationIds.add(line.organizationErpId);
        }
        for (const ids of storageOrganizations.values()) ids.forEach(id => organizationIds.add(id));
        const organizations = await this.organizations(ctx, [...organizationIds]);
        return {
            storageOrganizations,
            contractOrganizations,
            contractTerms,
            ...(await this.orderFacts(ctx, subject.orderId)),
            stockByProduct,
            organizationNames: new Map(organizations.map(r => [r.erpId, r.legalName])),
            organizationControlsStock: new Map(organizations.map(r => [r.erpId, r.controlsStock])),
            storageUnitRatios: await this.storageUnitRatios(ctx, productErpIds),
            organizationStockIgnoredGlobally: await this.ignoredGlobally(ctx),
        };
    }

    // Rows without a warehouse cannot be placed at the order warehouse, so they are not counted.
    private async storageOrganizations(
        ctx: RequestContext,
        productErpIds: string[],
        warehouseErpId: string | null,
    ): Promise<Map<string, string[]>> {
        const result = new Map<string, string[]>();
        if (productErpIds.length === 0 || !warehouseErpId) return result;
        const rows = await findBounded(
            this.connection.getRepository(ctx, StorageLocationAssignment),
            { where: { productId: In(productErpIds), warehouseId: warehouseErpId } },
            LIST_READ_CEILING,
        );
        for (const row of rows) {
            const ids = result.get(row.productId) ?? [];
            if (!ids.includes(row.organizationErpId)) ids.push(row.organizationErpId);
            result.set(row.productId, ids);
        }
        return result;
    }

    // Matched on the buyer's counterparty id: the customer-contract flag alone also covers employee contracts.
    private async buyerContracts(
        ctx: RequestContext,
        counterpartyId: string | null,
    ): Promise<Contract[]> {
        if (!counterpartyId) return [];
        const contracts = await findBounded(this.connection.getRepository(ctx, Contract), {
            where: { counterpartyId, isActive: true, isCustomerContract: true },
        });
        return contracts.filter(c => c.organizationId.length > 0);
    }

    // The contract the order is registered under: its selection, else the shared fallback rule.
    private async orderFacts(
        ctx: RequestContext,
        orderId: string,
    ): Promise<
        Pick<OrderCheckData, 'orderDay' | 'orderContractErpId' | 'orderContractSignedCopyVerified'>
    > {
        const order = await this.connection.getRepository(ctx, Order).findOne({
            where: { id: orderId },
            select: {
                id: true,
                customerId: true,
                orderPlacedAt: true,
                customFields: { selectedContractId: true },
            },
        });
        const counterparty = order?.customerId
            ? await this.counterparties.getForCustomer(ctx, order.customerId)
            : null;
        const contract = counterparty
            ? await this.contracts.resolveOrderContract(
                  ctx,
                  counterparty,
                  order?.customFields?.selectedContractId,
              )
            : null;
        return {
            orderDay: localIsoDay(order?.orderPlacedAt ?? new Date()),
            orderContractErpId: contract?.erpId ?? null,
            orderContractSignedCopyVerified: contract
                ? await this.contractFiles.hasVerifiedSignedCopy(ctx, Number(contract.id))
                : null,
        };
    }

    private async organizations(
        ctx: RequestContext,
        erpIds: string[],
    ): Promise<OrganizationRequisites[]> {
        if (erpIds.length === 0) return [];
        return this.connection
            .getRepository(ctx, OrganizationRequisites)
            .find({ where: { erpId: In(erpIds) } });
    }

    private async storageUnitRatios(
        ctx: RequestContext,
        productErpIds: string[],
    ): Promise<Map<string, number>> {
        if (productErpIds.length === 0) return new Map();
        const rows = await ctxQuery<Array<{ productErpId: string; storageUnitId: string }>>(
            this.connection,
            ctx,
            `SELECT p."customFieldsExternalid" AS "productErpId",
                    p."customFieldsErpstorageunitid" AS "storageUnitId"
               FROM product p
              WHERE p."customFieldsExternalid" = ANY($1)
                AND p."customFieldsErpstorageunitid" IS NOT NULL`,
            [productErpIds],
        );
        if (rows.length === 0) return new Map();
        const units = await findBounded(this.connection.getRepository(ctx, UnitRecord), {
            where: { entityId: In([...new Set(rows.map(r => r.storageUnitId))]) },
        });
        const ratioByUnit = new Map(units.map(u => [u.entityId, u.ratioToBase]));
        return new Map(
            rows.flatMap(r => {
                const ratio = ratioByUnit.get(r.storageUnitId);
                return ratio === undefined ? [] : [[r.productErpId, ratio] as const];
            }),
        );
    }

    private async ignoredGlobally(ctx: RequestContext): Promise<boolean> {
        const setting = await this.connection.getRepository(ctx, SettingErp).findOne({
            where: { code: ORGANIZATION_STOCK_IGNORE_SETTING, isDeleted: false },
        });
        return setting?.boolValue === true;
    }
}
