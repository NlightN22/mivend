import { limitContractSql } from '@mivend/plugin-counterparty';
import { partnerOwnerSql } from 'shared';

// A limit string that is not a plain positive number carries no limit.
const CARRIES_LIMIT = `("k"."creditLimit" ~ '^[0-9]+(\\.[0-9]+)?$' AND "k"."creditLimit"::numeric > 0)`;

export interface CreditTermGapScope {
    owned: boolean;
    visibleSql: string | null;
}

// One row per gap; the SQL twin of contractTermGaps and hasNoDistribution. Columns: id, gapCode, partner, counterparty, contract and the three term figures.
export function creditTermGapRowsSql(scope: CreditTermGapScope): string {
    const seen = scope.visibleSql ? ` AND "l"."counterpartyId"::text IN (${scope.visibleSql})` : '';
    const owners = scope.owned ? ` AND ${partnerOwnerSql('"p"."id"')} IN (:...gapOwners)` : '';
    const live = `"p"."retiredIntoPartnerId" IS NULL AND "p"."status" = 'active' AND "p"."creditLimitAmount" > 0${owners}`;
    const cols = (code: string, noContract = false): string =>
        `concat('${code}:', "p"."id", ':', ${noContract ? "''" : '"k"."id"'}) AS "id", '${code}' AS "gapCode",
        "p"."id" AS "partnerId", "p"."number" AS "partnerNumber", "p"."name" AS "partnerName",
        ${noContract ? 'NULL::int' : '"c"."id"'} AS "counterpartyId", ${noContract ? 'NULL::text' : '"c"."shortName"'} AS "counterpartyName",
        ${noContract ? 'NULL::text' : '"k"."id"::text'} AS "contractId", ${noContract ? 'NULL::text' : '"k"."number"'} AS "contractNumber",
        ${noContract ? 'NULL::int' : '"k"."debtDaysLimit"'} AS "contractDays", ${noContract ? 'NULL::int' : '"c"."paymentDelayDays"'} AS "counterpartyDays",
        "p"."creditTermDays" AS "partnerDays"`;
    const contracts = `FROM "partner" "p"
        JOIN "partner_counterparty" "l" ON "l"."partnerId" = "p"."id" AND "l"."validTo" IS NULL${seen}
        JOIN "counterparty" "c" ON "c"."id" = "l"."counterpartyId"
        JOIN "contract" "k" ON "k"."counterpartyId" = "c"."id"::text AND "k"."isActive" AND ${limitContractSql('k')}
        WHERE ${live}`;
    const distributed = `EXISTS (SELECT 1 FROM "partner_counterparty" "l"
        JOIN "contract" "k" ON "k"."counterpartyId" = "l"."counterpartyId"::text AND "k"."isActive" AND ${limitContractSql('k')}
        WHERE "l"."partnerId" = "p"."id" AND "l"."validTo" IS NULL AND (${CARRIES_LIMIT} OR coalesce("k"."debtDaysLimit", 0) > 0))`;
    const parts = [
        `SELECT ${cols('days-empty')} ${contracts} AND coalesce("k"."debtDaysLimit", 0) = 0`,
        `SELECT ${cols('main-over-counterparty')} ${contracts} AND "k"."erpId" = "c"."mainContractId" AND coalesce("k"."debtDaysLimit", 0) > "c"."paymentDelayDays"`,
        `SELECT ${cols('days-over-partner')} ${contracts} AND "p"."creditTermDays" IS NOT NULL AND coalesce("k"."debtDaysLimit", 0) > "p"."creditTermDays"`,
    ];
    // A partner-wide fact: only a caller who sees every partner and counterparty gets it.
    if (!scope.owned && !scope.visibleSql)
        parts.push(
            `SELECT ${cols('no-distribution', true)} FROM "partner" "p" WHERE ${live} AND NOT ${distributed}`,
        );
    return `(${parts.join(' UNION ALL ')})`;
}
