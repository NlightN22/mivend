import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

import { isolateFromBrokers } from '../../scripts/partner-sweeps-env';

describe('partner sweeps broker isolation', () => {
    it('switches the broker consumers off in the environment', () => {
        const env: NodeJS.ProcessEnv = {
            INTEGRATION_KAFKA_ENABLED: 'true',
            RABBITMQ_URL: 'amqp://x',
            EXTERNAL_APPROVALS_KAFKA_BROKERS: 'b:9092',
            KEEP: '1',
        };
        isolateFromBrokers(env);
        expect(env).toEqual({ INTEGRATION_KAFKA_ENABLED: 'false', KEEP: '1' });
    });

    it('the entry file isolates the environment before it loads the config', () => {
        const source = readFileSync(
            path.resolve(__dirname, '../../scripts/partner-sweeps.ts'),
            'utf8',
        );
        expect(source).not.toMatch(/^import .*vendure-config/m);
        expect(source.indexOf('isolateFromBrokers(process.env)')).toBeGreaterThan(-1);
        expect(source.indexOf('isolateFromBrokers(process.env)')).toBeLessThan(
            source.indexOf("import('../vendure-config')"),
        );
        expect(source).toContain("activeQueues: ['send-email']");
    });
});
