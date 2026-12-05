import { Pipe, PipeTransform } from '@angular/core';

const INR_INTEGER_FORMATTER = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0
});

const INR_DECIMAL_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

export function formatInrAmount(value: number | string | null | undefined, showDecimals = false): string {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return showDecimals ? '₹0.00' : '₹0';
  }
  const absFormatted = showDecimals
    ? INR_DECIMAL_FORMATTER.format(Math.abs(num))
    : INR_INTEGER_FORMATTER.format(Math.round(Math.abs(num)));
  return num < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`;
}

@Pipe({
  name: 'inr',
  standalone: true
})
export class InrPipe implements PipeTransform {
  transform(value: number | string | null | undefined, decimals = false): string {
    return formatInrAmount(value, decimals);
  }
}
