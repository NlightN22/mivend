// The participant limit is per partner per program: what the partner's other participations took is spent.
// Per participation the larger of accrued and settled, as in the program budget. Arguments are SQL expressions.
export const partnerTakenSql = (program: string, partner: string, except: string): string =>
    `(SELECT COALESCE(SUM(GREATEST(accrued, settled)), 0) FROM (
        SELECT SUM(accrued) AS accrued, SUM(settled) AS settled FROM (
            SELECT "agreementUuid" AS basis, "amountAccrued" AS accrued, 0 AS settled
              FROM rebate_accrual_slice WHERE "programUuid" = ${program}
            UNION ALL
            SELECT "agreementUuid", 0, amount + "adjustmentAmount"
              FROM rebate_settlement WHERE "programUuid" = ${program}
        ) booked JOIN rebate_program_participation prior ON prior.uuid = booked.basis
         WHERE prior."partnerUuid" = ${partner} AND prior.uuid <> ${except}
         GROUP BY booked.basis
    ) per_participation)`;
