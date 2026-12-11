import type { CodegenConfig } from '@graphql-codegen/cli';

// Reads the committed Shop API snapshot (make schema-snapshot refreshes it), so no server is needed.
const config: CodegenConfig = {
    schema: './schema/shop-api.graphql',
    documents: 'src/**/*.graphql',
    ignoreNoDocuments: true,
    generates: {
        './src/api/generated/graphql.ts': {
            plugins: ['typescript', 'typescript-operations', 'typed-document-node'],
            config: {
                documentMode: 'string',
                skipTypename: true,
            },
        },
    },
};

export default config;
