import { money } from '../lib/format';
import { guideTotals } from '../lib/resources/guias';

const form = document.querySelector<HTMLFormElement>('[data-guide-form]');
if (form) {
  const lines = [...form.querySelectorAll<HTMLElement>('.guide-line-card')].map((card) => ({
    product: card.querySelector<HTMLSelectElement>('select[name="producto"]')!,
    quantity: card.querySelector<HTMLInputElement>('.luxel-calc-qty')!,
    price: card.querySelector<HTMLInputElement>('.luxel-calc-price')!,
    rate: card.querySelector<HTMLInputElement>('.luxel-calc-rate')!,
    previousProduct: card.querySelector<HTMLInputElement>('[name="productoAnterior"]')!,
    subtotal: card.querySelector<HTMLElement>('.luxel-calc-subtotal')!,
    agency: card.querySelector<HTMLElement>('.luxel-calc-agency')!,
  }));
  const total = form.querySelector<HTMLElement>('.luxel-calc-total')!;

  function recalculate() {
    let sum = 0;
    for (const line of lines) {
      const amount = guideTotals(line.product.value, line.quantity.value, line.price.value, line.rate.value);
      line.subtotal.textContent = amount ? money(amount.subtotal) : '—';
      line.agency.textContent = amount ? money(amount.agency) : '—';
      sum += amount?.agency ?? 0;
    }
    total.textContent = money(sum);
  }

  for (const line of lines) {
    line.product.addEventListener('change', () => {
      line.price.value = line.product.selectedOptions[0]?.dataset.price ?? '';
      line.previousProduct.value = line.product.value;
      recalculate();
    });
  }
  form.querySelector('.guide-lines')?.addEventListener('input', recalculate);
}
