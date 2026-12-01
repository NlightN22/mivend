// A chosen counterparty group means the group and every subgroup; UNION stops a parent cycle from looping.
export function groupSubtreeSql(arrayExpr: string): string {
    return `(WITH RECURSIVE sub("gid") AS (
        SELECT CAST(v AS text) FROM unnest(${arrayExpr}) v
        UNION
        SELECT g."erpId" FROM sub JOIN "counterparty_group_erp" g ON g."parentId" = sub."gid")
      SELECT "gid" FROM sub)`;
}
