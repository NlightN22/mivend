export interface ChartSeries {
    key: string;
    label: string;
    // One value per category; null is a gap (a bar is not drawn, a line breaks).
    values: Array<number | null>;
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

export function chartRange(series: ChartSeries[]): { min: number; max: number } {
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

export const ticks = (range: { min: number; max: number }): number[] => {
    const step = (range.max - range.min) / 4;
    return [0, 1, 2, 3, 4].map(i => range.min + step * i);
};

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
