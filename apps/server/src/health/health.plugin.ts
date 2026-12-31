import { MiddlewareConsumer, NestModule } from '@nestjs/common';
import {
    PluginCommonModule,
    RequestContext,
    Session,
    TransactionalConnection,
    VendurePlugin,
} from '@vendure/core';

import { createHealthMiddleware } from './health.middleware';
import { ReadinessProbe } from './readiness-probe';

// Kept outside packages/plugins/*: registered by path in vendure-config.ts. Standard: docs/health-endpoints.md.
@VendurePlugin({ imports: [PluginCommonModule], compatibility: '^3.0.0' })
export class HealthPlugin implements NestModule {
    constructor(private readonly connection: TransactionalConnection) {}

    configure(consumer: MiddlewareConsumer): void {
        const probe = new ReadinessProbe(
            this.connection.getRepository(RequestContext.empty(), Session),
        );
        consumer.apply(createHealthMiddleware(probe)).forRoutes('health/live', 'health/ready');
    }
}
