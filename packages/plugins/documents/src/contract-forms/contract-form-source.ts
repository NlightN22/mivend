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
        `SELECT COALESCE("fullName", "shortName") AS "legalName", inn, "legalAddress"
           FROM counterparty WHERE id = $1`,
        [Number(contract.counterpartyId)],
    );
    return row ?? { legalName: null, inn: null, legalAddress: null };
}

export async function loadOrganization(
    connection: TransactionalConnection,
    ctx: RequestContext,
    contract: Contract,
): Promise<FormOrganization | null> {
    const [row] = await ctxQuery<FormOrganization[]>(
        connection,
        ctx,
        `SELECT "legalName", inn, "legalAddress", "bankName", "bankAccount", "bankBik", "correspondentAccount"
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
