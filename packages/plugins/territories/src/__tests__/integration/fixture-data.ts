import type { DataSource } from 'typeorm';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';

import { SalesChannel } from '../../entities/sales-channel.entity';
import { Territory } from '../../entities/territory.entity';
import { TerritoryControl } from '../../entities/territory-control.entity';
import { PRODUCT_MANUFACTURER_COLUMN } from '../../product/product-rule-sql';
import type { Fixture } from './fixture-types';

type Seeders = Pick<
    Fixture,
    'product' | 'collection' | 'facetValue' | 'counterparty' | 'watch' | 'channel' | 'territory'
>;

export function fixtureSeeders(dataSource: DataSource): Seeders {
    let sequence = 0;
    let collectionSeq = 0;
    let facetSeq = 0;
    const channelOf = async (name: string): Promise<SalesChannel> => {
        const repo = dataSource.getRepository(SalesChannel);
        return (
            (await repo.findOneBy({ name })) ?? repo.save(new SalesChannel({ name, active: true }))
        );
    };
    return {
        product: async (name, manufacturerId) => {
            const [{ id }] = await dataSource.query(
                `INSERT INTO "product" ("${PRODUCT_MANUFACTURER_COLUMN}") VALUES ($1) RETURNING id`,
                [manufacturerId ?? null],
            );
            await dataSource.query(
                `INSERT INTO "product_translation" ("baseId", "name") VALUES ($1, $2)`,
                [id, name],
            );
            await dataSource.query(`INSERT INTO "product_variant" ("productId") VALUES ($1)`, [id]);
            return id as number;
        },
        collection: async productIds => {
            collectionSeq += 1;
            await dataSource.query(
                `INSERT INTO "collection_product_variants_product_variant" ("collectionId", "productVariantId")
                 SELECT $1, id FROM "product_variant" WHERE "productId" = ANY($2::int[])`,
                [collectionSeq, productIds],
            );
            return collectionSeq;
        },
        facetValue: async productIds => {
            facetSeq += 1;
            await dataSource.query(
                `INSERT INTO "product_facet_values_facet_value" ("productId", "facetValueId") SELECT unnest($1::int[]), $2`,
                [productIds, facetSeq],
            );
            return facetSeq;
        },
        counterparty: (isActive, departmentId, groupErpId = 'grp-1', managerId) => {
            sequence += 1;
            return dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: `cp-${sequence}`,
                    legalName: `Legal ${sequence}`,
                    shortName: `Short ${sequence}`,
                    isActive,
                    departmentId: departmentId ?? null,
                    managerErpId: managerId ? `erp-${managerId}` : null,
                    erpGroupLabel: groupErpId,
                } as never),
            );
        },
        watch: async (groupErpId, channelName) => {
            const channel = await channelOf(channelName);
            const groups = dataSource.getRepository(CounterpartyGroupErp);
            if (!(await groups.findOneBy({ erpId: groupErpId }))) {
                await groups.save(
                    Object.assign(new CounterpartyGroupErp(), {
                        erpId: groupErpId,
                        name: `Group ${groupErpId}`,
                    }),
                );
            }
            await dataSource
                .getRepository(TerritoryControl)
                .save(new TerritoryControl({ groupErpId, channelId: Number(channel.id) }));
        },
        channel: async (name, active = true) => {
            const channel = await channelOf(name);
            if (channel.active === active) return channel;
            channel.active = active;
            return dataSource.getRepository(SalesChannel).save(channel);
        },
        territory: async (name, departmentErpId, channelName, headId = '1', type = 'primary') => {
            const channel = await channelOf(channelName);
            return dataSource.getRepository(Territory).save(
                new Territory({
                    name,
                    departmentErpId,
                    channelId: Number(channel.id),
                    headAdministratorId: headId,
                    type,
                }),
            );
        },
    };
}
