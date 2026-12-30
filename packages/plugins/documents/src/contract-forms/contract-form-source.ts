import { RequestContext, TransactionalConnection } from '@vendure/core';
import type { Contract, ContractCommitment } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import type { FormCommitment, FormOrganization, FormParty } from './contract-form-values';

export async function loadCounterparty(
    connection: TransactionalConnection,
    ctx: RequestContext,
    contract: Contract,
): Promise<FormParty> {
    const [row] = await ctxQuery<
        Array<{ legalName: string | null } & Omit<FormParty, 'legalName'>>
    >(
        connection,
        ctx,
        `SELECT COALESCE(c."fullName", c."shortName") AS "legalName", c.inn, c."legalAddress", c.kpp, c."edoId",
                c."officialEmail" AS email, b.name AS "bankName", a."accountNumber" AS "bankAccount",
                b.bik AS "bankBik", b."correspondentAccount"
           FROM counterparty c
           LEFT JOIN bank_account_record a ON a."entityId" = c."mainBankAccountId" AND a."isDeleted" = false
           LEFT JOIN bank_record b ON b."entityId" = a."bankId" AND b."isDeleted" = false
          WHERE c.id = $1`,
        [Number(contract.counterpartyId)],
    );
    return row ?? { legalName: null, inn: null, legalAddress: null };
}

export async function loadPriceTypeName(
    connection: TransactionalConnection,
    ctx: RequestContext,
    contract: Contract,
): Promise<string | null> {
    const [row] = await ctxQuery<Array<{ name: string }>>(
        connection,
        ctx,
        `SELECT name FROM price_type WHERE "externalId" = $1 LIMIT 1`,
        [contract.priceTypeId],
    );
    return row?.name ?? null;
}

export async function loadOrganization(
    connection: TransactionalConnection,
    ctx: RequestContext,
    contract: Contract,
): Promise<FormOrganization | null> {
    const [row] = await ctxQuery<FormOrganization[]>(
        connection,
        ctx,
        `SELECT "legalName", inn, "legalAddress", "bankName", "bankAccount", "bankBik", "correspondentAccount", "edoId",
                kpp, email, "signerBasis", signatories, "signatoryName", "signatoryTitle"
           FROM organization_requisites WHERE "erpId" = $1`,
        [contract.organizationId],
    );
    return row ?? null;
}

// Brand and category names for the commitments that name one; an unknown id keeps its id.
export async function withScopeNames(
    connection: TransactionalConnection,
    ctx: RequestContext,
    rows: ContractCommitment[],
): Promise<FormCommitment[]> {
    const out: FormCommitment[] = [];
    for (const row of rows) {
        let scopeName: string | null = null;
        if (row.scope === 'brand' && row.brandManufacturerId) {
            const [m] = await ctxQuery<Array<{ name: string }>>(
                connection,
                ctx,
                `SELECT COALESCE("name", "externalId") AS name FROM manufacturer WHERE "externalId" = $1`,
                [row.brandManufacturerId],
            );
            scopeName = m?.name ?? null;
        } else if (row.scope === 'category' && row.productCategoryId) {
            const [c] = await ctxQuery<Array<{ name: string }>>(
                connection,
                ctx,
                `SELECT name FROM collection_translation WHERE slug = 'cat-' || $1 ORDER BY id LIMIT 1`,
                [row.productCategoryId],
            );
            scopeName = c?.name ?? null;
        }
        out.push({ row, scopeName });
    }
    return out;
}
