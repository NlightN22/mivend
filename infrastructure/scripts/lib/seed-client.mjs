// The seed scripts' shared way in: legacy-shaped batches go through the gateway to the product (see seed-gateway.mjs).
import { createGateway } from './seed-gateway.mjs';

export const gateway = createGateway({
    baseUrl: `http://localhost:${process.env.PORT ?? '3000'}`,
    adminUser: process.env.ADMIN_USER ?? 'superadmin',
    adminPass: process.env.ADMIN_PASS ?? 'superadmin',
});

export const postBatch = gateway.postBatch;
