import type { OrderDetailLine } from '../api/orderDetail';
import { discountPercent } from './orderLineRows';

// Discounts only: the reference price is the effective price grossed up by the column's percent, so a surcharge counts 0.
export function totalDiscountMinor(lines: OrderDetailLine[]): number {
    return lines.reduce((sum, line) => {
        const percent = discountPercent(line.unitPriceWithTax, line.discountedUnitPriceWithTax);
        if (percent === null || percent >= 100) return sum;
        const unit = line.discountedUnitPriceWithTax;
        return sum + Math.round((unit * percent) / (100 - percent)) * line.quantity;
    }, 0);
}
