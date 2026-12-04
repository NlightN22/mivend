import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export const ROOT = resolve(__dirname, '../../../../..');

const SKIP_DIRS = new Set(['node_modules', 'dist', '__tests__', 'testing', 'e2e', '.e2e-stack']);
const NAME = '[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*';
// Set by Vite itself, not by a deployment.
const VITE_BUILT_INS = new Set(['MODE', 'DEV', 'PROD', 'BASE_URL', 'SSR']);

const DIRECT_READS = [
    // Both names passed to the REST surface gate, which reads them.
    new RegExp(`isRestSurfaceEnabled\\(\\s*'(${NAME})'`, 'g'),
    new RegExp(`\\benv\\??\\.(${NAME})\\b`, 'g'),
    new RegExp(`\\benv\\[\\s*['"](${NAME})['"]\\s*\\]`, 'g'),
];
// A quoted name in a file that handles the environment: helper arguments and lists of required names.
const QUOTED_NAME = /['"]([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)['"]/g;
const HANDLES_ENV = /process\.env|NodeJS\.ProcessEnv|\btype Env\b|SEARCH_API_KEY_ENV/;
const COMPUTED_READ = /\benv\[(?!\s*['"])|Object\.entries\(process\.env\)/;

// Quoted upper-case literals in those files that are not variables.
const NOT_VARIABLES = new Set([
    'END_USER_BLOCKED',
    'OFFSET_TOO_LARGE',
    'NOTIFICATION_PUB_SUB',
    'OBJECT_STORE',
]);

export const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

function walk(dir: string, out: string[]): string[] {
    for (const name of readdirSync(join(ROOT, dir))) {
        if (SKIP_DIRS.has(name)) continue;
        const path = `${dir}/${name}`;
        if (statSync(join(ROOT, path)).isDirectory()) walk(path, out);
        else if (/\.(ts|vue)$/.test(name) && !/\.(test|spec|stories|d)\.ts$/.test(name))
            out.push(path);
    }
    return out;
}

export function productionSources(): string[] {
    const packages = ['packages', 'packages/plugins']
        .flatMap(parent => readdirSync(join(ROOT, parent)).map(name => `${parent}/${name}`))
        .filter(path => path !== 'packages/plugins' && path !== 'packages/e2e')
        .filter(path => statSync(join(ROOT, path)).isDirectory());
    const files = walk('apps/server/src', []);
    for (const dir of packages) walk(dir, files);
    return files.map(path => relative(ROOT, join(ROOT, path)));
}

export interface CodeReads {
    names: Map<string, string>;
    computed: string[];
}

export function codeReads(): CodeReads {
    const names = new Map<string, string>();
    const computed: string[] = [];
    for (const path of productionSources()) {
        const source = read(path).replace(/^\s*(\/\/|\*).*$/gm, '');
        const patterns = HANDLES_ENV.test(source) ? [...DIRECT_READS, QUOTED_NAME] : DIRECT_READS;
        for (const pattern of patterns) {
            for (const [, name] of source.matchAll(pattern)) {
                if (!VITE_BUILT_INS.has(name) && !NOT_VARIABLES.has(name)) names.set(name, path);
            }
        }
        if (COMPUTED_READ.test(source)) computed.push(path);
    }
    return { names, computed: computed.sort() };
}

// Files outside TypeScript that consume variables: compose, images, nginx, Makefile and host scripts.
export const INFRA_CONSUMERS = [
    'Makefile',
    '.npmrc',
    'apps/server/Dockerfile',
    'infrastructure/docker/docker-compose.yml',
    'infrastructure/docker/docker-compose.dev.yml',
    'infrastructure/docker/pg-maintenance.sh',
    'infrastructure/docker/postgres/entrypoint.sh',
    'infrastructure/docker/nginx/15-site-identity.envsh',
    'infrastructure/backup/docker-compose.yml',
    'infrastructure/backup/backup.sh',
    'infrastructure/backup/config/prod.yaml',
    ...['storefront', 'manager', 'dashboard'].flatMap(name => [
        `packages/${name}/Dockerfile`,
        `packages/${name}/nginx.conf.template`,
    ]),
];

export function interpolated(path: string): Set<string> {
    const source = read(path).replace(/^\s*#.*$/gm, '');
    const found = source.matchAll(new RegExp(`(?<![$\\\\])\\$[{(]?(${NAME})\\b`, 'g'));
    return new Set([...found].map(match => match[1]));
}
