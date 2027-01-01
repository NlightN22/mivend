export interface ChartSeries {
    key: string;
    label: string;
    // One value per category; null is a gap (nothing is drawn, a line breaks).
    values: Array<number | null>;
    legendLabel?: string;
}

export interface ChartBox {
    width: number;
    height: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
}

// Round the maximum up to 1, 2, 2.5 or 5 times a power of ten so the axis ticks are readable.
export function niceMax(value: number): number {
    if (!Number.isFinite(value) || value <= 0) return 1;
    const power = 10 ** Math.floor(Math.log10(value));
    const unit = value / power;
    const step = [1, 2, 2.5, 5, 10].find(s => unit <= s) ?? 10;
    return step * power;
}

export function chartRange(series: Array<ChartSeries | TrendChartLine>): {
    min: number;
    max: number;
} {
    const all = series.flatMap(s => s.values).filter((v): v is number => v !== null);
    const high = Math.max(0, ...all);
    const low = Math.min(0, ...all);
    return { min: low < 0 ? -niceMax(-low) : 0, max: high > 0 ? niceMax(high) : low < 0 ? 0 : 1 };
}

export const scaleY = (
    value: number,
    range: { min: number; max: number },
    box: ChartBox,
): number => {
    const span = range.max - range.min || 1;
    return box.top + ((range.max - value) / span) * (box.height - box.top - box.bottom);
};

export const bandX = (index: number, count: number, box: ChartBox): number => {
    const inner = box.width - box.left - box.right;
    return box.left + (inner / Math.max(count, 1)) * (index + 0.5);
};

export const ticks = (range: { min: number; max: number }, intervals = 4): number[] => {
    const step = (range.max - range.min) / intervals;
    return Array.from({ length: intervals + 1 }, (_, i) => range.min + step * i);
};

// Index of the category under a horizontal position inside the drawing, null outside the plot.
export function categoryAt(x: number, count: number, box: ChartBox): number | null {
    const inner = box.width - box.left - box.right;
    if (count === 0 || x < box.left || x > box.left + inner) return null;
    return Math.min(count - 1, Math.floor(((x - box.left) / inner) * count));
}

// Path of one series; a null value ends the current segment.
export function linePath(
    values: Array<number | null>,
    range: { min: number; max: number },
    box: ChartBox,
): string {
    let path = '';
    let open = false;
    values.forEach((value, index) => {
        if (value === null) {
            open = false;
            return;
        }
        const x = bandX(index, values.length, box).toFixed(1);
        const y = scaleY(value, range, box).toFixed(1);
        path += `${open ? 'L' : 'M'}${x} ${y} `;
        open = true;
    });
    return path.trim();
}

// A thin overlay line (for example the year-ago comparison) over the same categories.
export interface TrendChartLine {
    label: string;
    values: Array<number | null>;
    legendLabel?: string;
    // Tooltip label per category (for example the real year of each compared month).
    pointLabels?: string[];
}

export function dotPoints(
    series: ChartSeries,
    count: number,
    range: { min: number; max: number },
    box: ChartBox,
): Array<{ x: number; y: number }> {
    return series.values.flatMap((value, index) =>
        value === null ? [] : [{ x: bandX(index, count, box), y: scaleY(value, range, box) }],
    );
}

// Closed area under each contiguous run of values, down to the baseline.
export function areaPath(
    values: Array<number | null>,
    range: { min: number; max: number },
    box: ChartBox,
): string {
    const base = scaleY(Math.max(range.min, 0), range, box).toFixed(1);
    const runs: number[][] = [[]];
    values.forEach((value, index) => {
        if (value === null) {
            if (runs[runs.length - 1].length) runs.push([]);
        } else runs[runs.length - 1].push(index);
    });
    return runs
        .filter(run => run.length > 1)
        .map(run => {
            const point = (i: number): string =>
                `${bandX(i, values.length, box).toFixed(1)} ${scaleY(values[i] as number, range, box).toFixed(1)}`;
            const first = bandX(run[0], values.length, box).toFixed(1);
            const last = bandX(run[run.length - 1], values.length, box).toFixed(1);
            return `M${first} ${base} ${run.map(i => `L${point(i)}`).join(' ')} L${last} ${base} Z`;
        })
        .join(' ');
}

export const lastIndexOf = (values: Array<number | null>): number | null => {
    for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null) return i;
    return null;
};
