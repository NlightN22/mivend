// A watched group covers its whole subtree; UNION (not ALL) stops a parent cycle from looping.
export const CONTROL_TREE_SQL = `(WITH RECURSIVE sub("root", "gid", "channelId") AS (
    SELECT tc."groupErpId", tc."groupErpId", tc."channelId" FROM "territory_control" tc
    UNION
    SELECT sub."root", g."erpId", sub."channelId" FROM sub
      JOIN "counterparty_group_erp" g ON g."parentId" = sub."gid")
  SELECT "root", "gid", "channelId" FROM sub)`;

export const CONTROLLED_GROUPS_SQL = `(SELECT DISTINCT "gid" AS "groupErpId", "channelId" FROM ${CONTROL_TREE_SQL} t)`;
