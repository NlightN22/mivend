import { partnerOwnerSql } from 'shared';

export interface VisibleCounterpartySql {
    sql: string;
    params: Record<string, unknown>;
}

// Which partners a caller reaches: `owners` narrows by account owner (null: no narrowing); `linked` reaches a partner through
// an open link to a counterparty the caller sees (visible null: any counterparty).
export interface PartnerReach {
    owners: string[] | null;
    linked?: { visible: VisibleCounterpartySql | null };
}

export const REACH_ALL: PartnerReach = { owners: null };

const NAMED_PARAMETER = /(?<!:):(\.\.\.)?([A-Za-z_]\w*)/g;

// TypeORM binds `:name` and `:...name`; the raw runner wants `$n`.
function positional(clause: VisibleCounterpartySql, values: unknown[]): string {
    return clause.sql.replace(NAMED_PARAMETER, (_all, spread: string | undefined, name: string) => {
        const value = clause.params[name];
        const list = spread ? (Array.isArray(value) ? value : [value]) : [value];
        return list
            .map(item => {
                values.push(item);
                return `$${values.length}`;
            })
            .join(', ');
    });
}

// A SQL condition on the partner id expression; appends its parameters to `values`. Null: no condition.
export function reachSql(
    reach: PartnerReach,
    partnerIdSql: string,
    values: unknown[],
): string | null {
    const parts: string[] = [];
    if (reach.owners) {
        if (reach.owners.length === 0) return 'false';
        values.push(reach.owners);
        parts.push(`${partnerOwnerSql(partnerIdSql)}::text = ANY($${values.length}::text[])`);
    }
    if (reach.linked) {
        const visible = reach.linked.visible;
        const seen = visible
            ? ` AND "vl"."counterpartyId"::text IN (${positional(visible, values)})`
            : '';
        parts.push(
            `EXISTS (SELECT 1 FROM "partner_counterparty" "vl" WHERE "vl"."partnerId" = ${partnerIdSql} AND "vl"."validFrom" <= current_date AND ("vl"."validTo" IS NULL OR "vl"."validTo" > current_date)${seen})`,
        );
    }
    return parts.length ? parts.join(' AND ') : null;
}
