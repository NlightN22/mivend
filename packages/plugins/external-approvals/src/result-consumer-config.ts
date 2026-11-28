import { readFile } from 'fs/promises';

export interface ResultConsumerOptions {
    brokers?: string[];
    topic?: string;
    groupId?: string;
    ssl?: boolean;
    caFile?: string;
    saslMechanism?: string;
    saslUsername?: string;
    saslPassword?: string;
    saslPasswordFile?: string;
}

export const DEFAULT_RESULT_GROUP_ID = 'mivend-hub-approvals';
const MECHANISMS = ['plain', 'scram-sha-256', 'scram-sha-512'] as const;

export interface ResolvedConsumerConfig {
    brokers: string[];
    topic: string;
    groupId: string;
    ssl: boolean | { ca: string[] };
    sasl?: { mechanism: (typeof MECHANISMS)[number]; username: string; password: string };
}

export type ConfigResult =
    | { ok: true; config: ResolvedConsumerConfig }
    | { ok: false; error: string };

async function readTrimmed(path: string, what: string): Promise<string> {
    try {
        return (await readFile(path, 'utf8')).trim();
    } catch {
        throw new Error(`${what} file is not readable`);
    }
}

// Files are read on every attempt so a secret provisioned later is picked up by the retry loop.
export async function resolveConsumerConfig(options: ResultConsumerOptions): Promise<ConfigResult> {
    const brokers = (options.brokers ?? []).filter(Boolean);
    if (brokers.length === 0)
        return { ok: false, error: 'EXTERNAL_APPROVALS_KAFKA_BROKERS is not set' };
    if (!options.topic) return { ok: false, error: 'EXTERNAL_APPROVALS_KAFKA_TOPIC is not set' };
    try {
        const ssl = options.ssl
            ? options.caFile
                ? { ca: [await readTrimmed(options.caFile, 'CA')] }
                : true
            : false;
        const config: ResolvedConsumerConfig = {
            brokers,
            topic: options.topic,
            groupId: options.groupId || DEFAULT_RESULT_GROUP_ID,
            ssl,
        };
        if (!options.saslMechanism) return { ok: true, config };
        const mechanism = MECHANISMS.find(m => m === options.saslMechanism?.toLowerCase());
        if (!mechanism)
            return { ok: false, error: 'EXTERNAL_APPROVALS_KAFKA_SASL_MECHANISM is not supported' };
        const password = options.saslPassword
            ? options.saslPassword
            : options.saslPasswordFile
              ? await readTrimmed(options.saslPasswordFile, 'SASL password')
              : '';
        if (!options.saslUsername || !password) {
            return { ok: false, error: 'SASL username or password is not set' };
        }
        return {
            ok: true,
            config: { ...config, sasl: { mechanism, username: options.saslUsername, password } },
        };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'configuration error' };
    }
}
