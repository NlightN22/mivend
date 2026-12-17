import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

const MESSAGE = 'Lost at a worker restart';

// A job still RUNNING that an earlier process started can never settle: the worker that ran it is gone.
// The CTE keeps the answer a plain row list: TypeORM wraps a bare UPDATE ... RETURNING as [rows, count].
export const FAIL_LOST_JOBS_SQL = `
    WITH lost AS (
        UPDATE job_record
           SET state = 'FAILED', "isSettled" = true, "settledAt" = now() AT TIME ZONE 'UTC', error = $3
         WHERE "queueName" = $1 AND state = 'RUNNING'
           AND "startedAt" < ($2::timestamptz AT TIME ZONE 'UTC')
        RETURNING id)
    SELECT id FROM lost`;

export async function failLostJobs(
    connection: TransactionalConnection,
    ctx: RequestContext,
    queueName: string,
    startedBefore: Date,
): Promise<string[]> {
    const rows = await ctxQuery<Array<{ id: number | string }>>(
        connection,
        ctx,
        FAIL_LOST_JOBS_SQL,
        [queueName, startedBefore.toISOString(), MESSAGE],
    );
    return rows.map(r => String(r.id));
}
