import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { clampSkip, clampTake, ctxQuery, ctxQueryBounded, getPageAndCount, likeTerm } from 'shared';

import { CounterpartyService } from '../counterparty.service';
import { Contract } from '../entities/contract.entity';
import { ContractFile } from '../entities/contract-file.entity';
import { TradingPointService } from '../trading-point.service';
import { AMENDMENT_KIND, SCAN_KIND } from './contract-file-sql';
import { ContractFileStorageService } from './contract-file-storage.service';

export interface ContractFileRow {
    id: string;
    uuid: string;
    contractId: string;
    contractName: string | null;
    amendmentId: string | null;
    kind: string;
    subjectType: string | null;
    subjectUuid: string | null;
    fileName: string;
    sizeBytes: number;
    uploadedBy: string | null;
    createdAt: Date;
    sha256: string | null;
    origin: string | null;
    signedOn: string | null;
    confirmedAt: Date | null;
    confirmedBy: string | null;
    verificationStatus: string | null;
    verifiedAt: Date | null;
    verificationFacts: Record<string, unknown> | null;
    mismatchAcknowledged: boolean;
}

export interface ContractListInput {
    search?: string | null;
    withoutScan?: boolean | null;
    skip?: number | null;
    take?: number | null;
}

export interface ContractRow {
    id: string;
    erpId: string | null;
    name: string | null;
    isActive: boolean;
    currency: string | null;
    hasScan: boolean;
    hasVerifiedSignedCopy: boolean;
    files: ContractFileRow[];
}

const FILE_SELECT = `SELECT f.id::text AS id, f.uuid::text AS uuid, f."contractId"::text AS "contractId",
    k.name AS "contractName", f."amendmentId"::text AS "amendmentId", f.kind, f."subjectType", f."subjectUuid"::text AS "subjectUuid", f."fileName",
    f."sizeBytes", f."createdAt", f.sha256, f.origin, to_char(f."signedOn", 'YYYY-MM-DD') AS "signedOn", f."confirmedAt",
    f."verificationStatus", f."verifiedAt", f."verificationFacts", f."mismatchAcknowledged",
    NULLIF(trim(concat(a."firstName", ' ', a."lastName")), '') AS "uploadedBy",
    NULLIF(trim(concat(c."firstName", ' ', c."lastName")), '') AS "confirmedBy"
    FROM contract_file f JOIN contract k ON k.id = f."contractId"
    LEFT JOIN administrator a ON a.id::text = f."uploadedByAdministratorId"
    LEFT JOIN administrator c ON c.id::text = f."confirmedByAdministratorId"`;

@Injectable()
export class ContractFileReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly tradingPoints: TradingPointService,
        private readonly storage: ContractFileStorageService,
    ) {}

    // Customer contracts (and portal-created ones still awaiting the ERP) of one visible counterparty, active first.
    async contractsOf(
        ctx: RequestContext,
        counterpartyId: string,
        input: ContractListInput = {},
    ): Promise<{ items: ContractRow[]; totalItems: number }> {
        if (!(await this.counterparties.findOneVisible(ctx, counterpartyId, true))) {
            return { items: [], totalItems: 0 };
        }
        const qb = this.connection
            .getRepository(ctx, Contract)
            .createQueryBuilder('k')
            .where(
                `k.counterpartyId = :counterpartyId
                    AND (k.isCustomerContract = true OR k.erpId IS NULL)`,
                { counterpartyId },
            )
            .orderBy('k.isActive', 'DESC')
            .addOrderBy('k.name', 'ASC')
            .addOrderBy('k.id', 'ASC');
        const term = input.search?.trim();
        if (term) {
            qb.andWhere('(k.name ILIKE :term OR k.erpId ILIKE :term OR k.number ILIKE :term)', {
                term: likeTerm(term),
            });
        }
        if (input.withoutScan) {
            qb.andWhere(
                `k.isActive = true AND k.isCustomerContract = true AND NOT EXISTS (SELECT 1 FROM contract_file f
                    WHERE f."contractId" = k.id AND f.kind = :scanKind)`,
                { scanKind: SCAN_KIND },
            );
        }
        const { items: contracts, totalItems } = await getPageAndCount(
            qb,
            clampTake(input.take ?? undefined),
            clampSkip(input.skip ?? undefined),
        );
        const files = await this.filesOfContracts(
            ctx,
            contracts.map(c => Number(c.id)),
        );
        return {
            items: contracts.map(c => {
                const own = files.filter(f => f.contractId === String(c.id));
                return {
                    id: String(c.id),
                    erpId: c.erpId,
                    name: c.name,
                    isActive: c.isActive,
                    currency: c.currency,
                    hasScan: own.some(f => f.kind === SCAN_KIND),
                    hasVerifiedSignedCopy: own.some(
                        f => f.kind === SCAN_KIND && f.confirmedAt !== null,
                    ),
                    files: own,
                };
            }),
            totalItems,
        };
    }

    // The contract's own files; the files of its amendments are read through filesOfAmendments.
    async filesOfContracts(
        ctx: RequestContext,
        contractIds: number[],
        withAmendmentFiles = false,
    ): Promise<ContractFileRow[]> {
        if (!contractIds.length) return [];
        return ctxQuery<ContractFileRow[]>(
            this.connection,
            ctx,
            `${FILE_SELECT} WHERE f."contractId" = ANY($1::int[])
                ${withAmendmentFiles ? '' : 'AND f."amendmentId" IS NULL'}
                ORDER BY f."createdAt" DESC, f.id DESC`,
            [contractIds],
        );
    }

    // The caller checks the contract is visible before showing the row.
    async findByUuid(ctx: RequestContext, uuid: string): Promise<ContractFileRow | null> {
        const rows = await ctxQuery<ContractFileRow[]>(
            this.connection,
            ctx,
            `${FILE_SELECT} WHERE f.uuid::text = $1`,
            [uuid],
        );
        return rows[0] ?? null;
    }

    // One query for the whole contract, grouped by amendment id; the caller has checked the contract is visible.
    async filesOfAmendments(
        ctx: RequestContext,
        contractId: number | string,
    ): Promise<Map<string, ContractFileRow[]>> {
        const rows = await ctxQueryBounded<ContractFileRow>(
            this.connection,
            ctx,
            `${FILE_SELECT} WHERE f."contractId" = $1 AND f."amendmentId" IS NOT NULL
                ORDER BY f."createdAt" DESC, f.id DESC`,
            [Number(contractId)],
        );
        const byAmendment = new Map<string, ContractFileRow[]>();
        for (const row of rows) {
            const key = row.amendmentId as string;
            byAmendment.set(key, [...(byAmendment.get(key) ?? []), row]);
        }
        return byAmendment;
    }

    // The customer's own counterparty only; files of every contract, newest first.
    async myFiles(
        ctx: RequestContext,
        input: { skip?: number | null; take?: number | null } = {},
    ): Promise<{ items: ContractFileRow[]; totalItems: number }> {
        const counterpartyId = await this.tradingPoints.getCounterpartyIdForUser(ctx);
        if (!counterpartyId) return { items: [], totalItems: 0 };
        const scope = `WHERE k."counterpartyId" = $1 AND f."amendmentId" IS NULL`;
        const [{ count }] = await ctxQuery<Array<{ count: string }>>(
            this.connection,
            ctx,
            `SELECT count(*)::text AS count FROM contract_file f JOIN contract k ON k.id = f."contractId" ${scope}`,
            [String(counterpartyId)],
        );
        const take = clampTake(input.take ?? undefined);
        if (take === 0) return { items: [], totalItems: Number(count) };
        const items = await ctxQuery<ContractFileRow[]>(
            this.connection,
            ctx,
            `${FILE_SELECT} ${scope} ORDER BY f."createdAt" DESC, f.id DESC LIMIT $2 OFFSET $3`,
            [String(counterpartyId), take, clampSkip(input.skip ?? undefined)],
        );
        return { items, totalItems: Number(count) };
    }

    // Staff with ReadCounterparty see files of visible counterparties, anyone else only their own.
    async readForDownload(
        ctx: RequestContext,
        uuid: string,
    ): Promise<{ fileName: string; mimeType: string; data: Buffer } | null> {
        const file = await this.connection
            .getRepository(ctx, ContractFile)
            .findOne({ where: { uuid } });
        if (!file) return null;
        const contract = await this.connection
            .getRepository(ctx, Contract)
            .findOne({ where: { id: file.contractId } });
        if (!contract || !(await this.canSee(ctx, contract.counterpartyId, file.kind))) return null;
        const data = await this.storage.read(file.uuid);
        if (!data) return null;
        return { fileName: file.fileName, mimeType: file.mimeType, data };
    }

    private async canSee(
        ctx: RequestContext,
        counterpartyId: string,
        kind: string,
    ): Promise<boolean> {
        if (!ctx.activeUserId) return false;
        if (ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission])) {
            return (await this.counterparties.findOneVisible(ctx, counterpartyId, true)) !== null;
        }
        if (kind === AMENDMENT_KIND) return false;
        const own = await this.tradingPoints.getCounterpartyIdForUser(ctx);
        return own !== null && String(own) === counterpartyId;
    }
}
