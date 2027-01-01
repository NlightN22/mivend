import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHART_LIBRARIES = [
    'chart.js',
    'vue-chartjs',
    'echarts',
    'vue-echarts',
    'apexcharts',
    'vue3-apexcharts',
    'd3',
    'highcharts',
    'highcharts-vue',
    'recharts',
    'plotly.js',
    'vue-plotly',
    'uplot',
    '@amcharts/amcharts5',
];
const sourceRoots = ['../../../../storefront/src', '../../../../manager/src'];
const manifests = [
    '../../../../../package.json',
    '../../../../storefront/package.json',
    '../../../../manager/package.json',
    '../../../../shared/package.json',
];
const inLibrary = (spec: string): boolean =>
    CHART_LIBRARIES.some(lib => spec === lib || spec.startsWith(`${lib}/`));

function sources(dir: string): string[] {
    return readdirSync(dir).flatMap(entry => {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) return entry === 'generated' ? [] : sources(path);
        return /\.(vue|ts)$/.test(path) && !path.includes('/__tests__/') ? [path] : [];
    });
}

describe('chart libraries', () => {
    it('are imported only inside packages/ui-kit', () => {
        const offenders = sourceRoots
            .flatMap(root => sources(join(__dirname, root)))
            .filter(file =>
                [
                    ...readFileSync(file, 'utf8').matchAll(
                        /(?:from\s+|import\s*\(\s*|import\s+|require\(\s*)['"]([^'"]+)['"]/g,
                    ),
                ].some(match => inLibrary(match[1])),
            );
        expect(offenders).toEqual([]);
    });

    it('are not dependencies of a portal or the workspace root', () => {
        const declared = manifests.flatMap(file => {
            const manifest = JSON.parse(readFileSync(join(__dirname, file), 'utf8')) as Record<
                string,
                Record<string, string> | undefined
            >;
            return ['dependencies', 'devDependencies'].flatMap(section =>
                Object.keys(manifest[section] ?? {}).filter(inLibrary),
            );
        });
        expect(declared).toEqual([]);
    });
});
