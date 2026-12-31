export function unitSuffix(weight: boolean, symbol: string, kg: string): string {
    return weight ? kg : symbol;
}
