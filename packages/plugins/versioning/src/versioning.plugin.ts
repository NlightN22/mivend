import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import gql from 'graphql-tag';
import { AccessControlPlugin } from '@mivend/plugin-access-control';

import { EntityVersion } from './entities/entity-version.entity';
import { EntityVersionScopeRegistry } from './entity-version-scope.registry';
import { VersioningResolver } from './versioning.resolver';
import { VersioningService } from './versioning.service';

const adminApiSchema = gql`
    type EntityVersion {
        id: ID!
        entityName: String!
        entityId: String!
        action: String!
        changedFields: String
        administratorId: String
        comment: String
        createdAt: DateTime!
    }

    input EntityRefInput {
        entityName: String!
        entityId: ID!
    }

    type EntityVersionList {
        items: [EntityVersion!]!
        totalItems: Int!
    }

    input EntityVersionListOptions {
        take: Int
        skip: Int
        actions: [String!]
        excludeActions: [String!]
        entityNames: [String!]
        excludeEntityNames: [String!]
        "The empty string stands for system-initiated changes (no administrator)."
        administratorIds: [ID!]
        excludeAdministratorIds: [ID!]
        createdAfter: DateTime
        createdBefore: DateTime
        "Case-insensitive match on the changed fields or the comment"
        search: String
    }

    extend type Query {
        entityVersions(entityName: String!, entityId: ID!): [EntityVersion!]!
        entityVersionsForEntities(
            refs: [EntityRefInput!]!
            options: EntityVersionListOptions
        ): EntityVersionList!
    }
`;

@VendurePlugin({
    imports: [PluginCommonModule, AccessControlPlugin],
    entities: [EntityVersion],
    providers: [VersioningService, EntityVersionScopeRegistry],
    exports: [VersioningService, EntityVersionScopeRegistry],
    adminApiExtensions: {
        schema: adminApiSchema,
        resolvers: [VersioningResolver],
    },
    compatibility: '>0.0.0',
})
export class VersioningPlugin {}
