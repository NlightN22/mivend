// Running programs the partner $1 is neither in nor waiting for; an exited or declined one is offered as a rejoin.
export const OPEN_PROGRAM = `p.status = 'active' AND p."periodTo" >= current_date
    AND NOT EXISTS (SELECT 1 FROM rebate_program_participation x WHERE x."programUuid" = p.uuid AND x."partnerUuid" = $1
        AND x.status IN ('joined', 'approval'))`;

export const AVAILABLE_PROGRAMS_SQL = `SELECT p.uuid AS "programUuid", p.number, p.currency, p."periodFrom"::text AS "periodFrom",
        p."periodTo"::text AS "periodTo", p.scale, p."goalKind", p."goalAmount"::float8 AS "goalAmount",
        EXISTS (SELECT 1 FROM rebate_program_participation x
                 WHERE x."programUuid" = p.uuid AND x."partnerUuid" = $1) AS rejoin
    FROM rebate_program p WHERE ${OPEN_PROGRAM} ORDER BY p."periodTo", p.id LIMIT $2`;
