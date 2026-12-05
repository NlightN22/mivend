import { AutoIncrementIdStrategy } from '@vendure/core';
import { GraphqlValueTransformer } from '@vendure/core/dist/api/common/graphql-value-transformer';
import { IdCodec } from '@vendure/core/dist/api/common/id-codec';
import type * as GraphQL from 'graphql';
import type { GraphQLSchema, OperationDefinitionNode } from 'graphql';
import { createRequire } from 'module';

import { adminApiExtensions } from '../api/admin.schema';

// Vendure loads the CommonJS build of graphql; a second instance of the library is refused.
const { buildASTSchema, parse, visit } = createRequire(__filename)('graphql') as typeof GraphQL;

// Types other plugins define are stood in for by scalars; only the argument and input types matter here.
function fullSchema(): GraphQLSchema {
    const own = adminApiExtensions.definitions;
    const known = new Set(['ID', 'String', 'Int', 'Float', 'Boolean', 'Query', 'Mutation']);
    for (const d of own) if ('name' in d && d.name) known.add(d.name.value);
    const missing = new Set<string>();
    visit(adminApiExtensions, {
        NamedType: node => {
            if (!known.has(node.name.value)) missing.add(node.name.value);
        },
    });
    const base = parse(
        ['type Query', 'type Mutation', ...[...missing].map(name => `scalar ${name}`)].join('\n'),
    );
    return buildASTSchema(
        { ...base, definitions: [...base.definitions, ...own] },
        { assumeValid: true, assumeValidSDL: true },
    );
}

const transformer = new GraphqlValueTransformer(fullSchema());
const codec = new IdCodec(new AutoIncrementIdStrategy());

// What Vendure's IdInterceptor does to the arguments before a resolver sees them: every `ID` is decoded.
export function asGraphql<T extends Record<string, unknown>>(operation: string, args: T): T {
    const definition = parse(operation).definitions[0] as OperationDefinitionNode;
    const copy = structuredClone(args);
    transformer.transformValues(transformer.getInputTypeTree(definition), copy, (value, type) =>
        type?.name === 'ID' ? codec.decode(value as string) : value,
    );
    return copy;
}
