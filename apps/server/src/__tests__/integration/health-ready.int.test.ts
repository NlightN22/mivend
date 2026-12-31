import { Client, type ClientConfig } from 'pg';
import { testDataSourceConnectionOptions } from 'shared';
import { describe, expect, it } from 'vitest';

import { ReadinessProbe } from '../../health/readiness-probe';

function options(): ClientConfig {
    const o = testDataSourceConnectionOptions();
    return {
        host: o.host,
        port: o.port,
        user: o.username,
        password: o.password,
        database: o.database,
        connectionTimeoutMillis: 1000,
    };
}

describe('ReadinessProbe (real Postgres)', () => {
    it('is ready with a live database connection', async () => {
        const db = new Client(options());
        await db.connect();
        try {
            expect(await new ReadinessProbe(db).isReady()).toBe(true);
        } finally {
            await db.end();
        }
    });

    it('is not ready once the connection is closed', async () => {
        const db = new Client(options());
        await db.connect();
        await db.end();
        expect(await new ReadinessProbe(db).isReady()).toBe(false);
    });
});
