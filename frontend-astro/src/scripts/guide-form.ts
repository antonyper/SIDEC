import { money } from '../lib/format';
import { editLineAmounts, guideTotals } from '../lib/resources/guias';

const form = document.querySelector<HTMLFormElement>('[data-guide-form]');
if (form) {
  const editing = form.dataset.lockedTotal !== undefined;
  const lockedTotal = Number(form.dataset.lockedTotal ?? 0);
  const lines = [...form.querySelectorAll<HTMLElement>('.guide-lines .guide-line-card')].map((card) => ({
    product: card.querySelector<HTMLInputElement | HTMLSelectElement>('[name="producto"]')!,
    quantity: card.querySelector<HTMLInputElement>('.luxel-calc-qty')!,
    price: card.querySelector<HTMLInputElement>('.luxel-calc-price')!,
    rate: card.querySelector<HTMLInputElement>('.luxel-calc-rate')!,
    previousProduct: card.querySelector<HTMLInputElement>('[name="productoAnterior"]')!,
    subtotal: card.querySelector<HTMLElement>('.luxel-calc-subtotal')!,
    unit: card.querySelector<HTMLElement>('.guide-line-unit')!,
    agency: card.querySelector<HTMLElement>('.luxel-calc-agency')!,
  }));
  const total = form.querySelector<HTMLElement>('.luxel-calc-total')!;

  function recalculate() {
    let sum = lockedTotal;
    for (const line of lines) {
      if (editing) {
        const amount = editLineAmounts(line.quantity.value, line.price.value, line.rate.value);
        line.subtotal.textContent = amount.subtotal;
        line.agency.textContent = amount.agency;
        line.unit.textContent = amount.unit;
        sum += amount.amount;
        continue;
      }
      const amount = guideTotals(line.product.value, line.quantity.value, line.price.value, line.rate.value);
      line.subtotal.textContent = amount ? money(amount.subtotal) : '—';
      line.agency.textContent = amount ? money(amount.agency) : '—';
      line.unit.textContent = amount ? money(amount.agency / Number(line.quantity.value)) : '—';
      sum += amount?.agency ?? 0;
    }
    total.textContent = sum.toFixed(2);
  }

  for (const line of lines) {
    if (!(line.product instanceof HTMLSelectElement)) continue;
    const product = line.product;
    product.addEventListener('change', () => {
      line.price.value = product.selectedOptions[0]?.dataset.price ?? '';
      line.previousProduct.value = line.product.value;
      recalculate();
    });
  }
  form.querySelector('.guide-lines')?.addEventListener('input', recalculate);
}
