import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { DiscountRegistryEntry } from '../discount-registry-entry.entity';
import type { FormSource } from './special-terms-form-values';

const toDay = (value: Date | null): string | null =>
    value ? value.toISOString().slice(0, 10) : null;

// The sources of the form: the registry row, its commitment and contract, the named counterparties and our organization.
export async function loadFormSource(
    connection: TransactionalConnection,
    ctx: RequestContext,
    entry: DiscountRegistryEntry,
): Promise<FormSource> {
    const ids = entry.counterpartyIds ?? [];
    const counterparties = ids.length
        ? await ctxQuery<Array<{ name: string; inn: string | null }>>(
              connection,
              ctx,
              `SELECT COALESCE(NULLIF("legalName", ''), "shortName") AS name, inn FROM counterparty
                WHERE id = ANY($1::int[]) ORDER BY id LIMIT 200`,
              [ids.map(Number)],
          )
        : [];
    const [commitment] =
        entry.contractCommitmentId === null
            ? []
            : await ctxQuery<
                  Array<{
                      number: string;
                      kind: string;
                      target: string;
                      currency: string | null;
                      validTo: string | null;
                  }>
              >(
                  connection,
                  ctx,
                  `SELECT cc.number, cc.kind, cc.target::text AS target, c.currency, to_char(COALESCE(cc."validTo", c."validTo"), 'YYYY-MM-DD') AS "validTo"
                     FROM contract_commitment cc JOIN contract c ON c.id = cc."contractId" WHERE cc.id = $1`,
                  [entry.contractCommitmentId],
              );
    const [organization] = await ctxQuery<
        Array<{ legalName: string; inn: string | null; legalAddress: string | null }>
    >(
        connection,
        ctx,
        `SELECT "legalName", inn, "legalAddress" FROM organization_requisites WHERE "isActive" ORDER BY id LIMIT 1`,
    );
    return {
        number: entry.number,
        issueDate: new Date().toISOString().slice(0, 10),
        title: entry.title,
        validFrom: toDay(entry.validFrom),
        validTo: toDay(entry.validTo),
        benefitType: entry.benefitType,
        percent: entry.percent,
        fixedPrice: entry.fixedPrice,
        currencyCode: entry.currencyCode,
        goods: goodsOf(entry),
        counterpartyNames: counterparties.map(c => c.name),
        partnerName: entry.partnerNames,
        partnerTaxId: counterparties.find(c => c.inn)?.inn ?? null,
        contractNumber: entry.contractNumber,
        commitment: commitment ?? null,
        commitmentExceptionReason: entry.commitmentExceptionReason,
        missAction: entry.commitmentMissAction ?? null,
        organization: organization ?? null,
    };
}

function goodsOf(entry: DiscountRegistryEntry): { ru: string; en: string } {
    const count = entry.productIds?.length ?? 0;
    if (count > 0)
        return { ru: `выбранные товары (${count})`, en: `the chosen products (${count})` };
    if (entry.facetValueCode) return { ru: entry.facetValueCode, en: entry.facetValueCode };
    return { ru: 'весь ассортимент', en: 'the whole range' };
}
