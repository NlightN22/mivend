// Config reads these at module load: call before importing vendure-config so no broker consumer starts here.
export function isolateFromBrokers(env: NodeJS.ProcessEnv): void {
    env.INTEGRATION_KAFKA_ENABLED = 'false';
    delete env.RABBITMQ_URL;
    delete env.EXTERNAL_APPROVALS_KAFKA_BROKERS;
}
