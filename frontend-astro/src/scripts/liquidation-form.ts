import { money } from '../lib/format';
import { liquidationAmounts, liquidationPrice } from '../lib/resources/liquidaciones';

const form = document.querySelector<HTMLFormElement>('[data-liquidation-form]');
if (form) {
  const lines = [...form.querySelectorAll<HTMLElement>('[data-liquidation-line]')].map((card) => ({
    card,
    delivered: Number(card.dataset.delivered),
    publicPrice: Number(card.dataset.publicPrice),
    returned: card.querySelector<HTMLInputElement>('[name="devuelta"]')!,
    rate: card.querySelector<HTMLInputElement>('[name="tasa"]')!,
    price: card.querySelector<HTMLInputElement>('[name="precio"]')!,
    previousRate: card.querySelector<HTMLInputElement>('[name="tasaAnterior"]')!,
    sold: card.querySelector<HTMLElement>('[data-sold]')!,
    percent: card.querySelector<HTMLElement>('[data-sold-percent]')!,
    subtotal: card.querySelector<HTMLElement>('[data-subtotal]')!,
  }));
  const total = form.querySelector<HTMLElement>('[data-total]')!;

  for (const line of lines) {
    line.rate.addEventListener('input', () => {
      line.price.value = liquidationPrice(line.publicPrice, Number(line.rate.value));
      line.previousRate.value = line.rate.value;
    });
  }

  function recalculateTotals() {
    let sum = 0;
    for (const line of lines) {
      const { sold, percent, subtotal } = liquidationAmounts(line.delivered, Number(line.returned.value), Number(line.price.value));
      line.sold.textContent = Number.isFinite(sold) ? String(sold) : '—';
      line.percent.textContent = Number.isFinite(sold) ? percent : '—';
      line.subtotal.textContent = line.price.value && Number.isFinite(subtotal) ? money(subtotal) : '—';
      sum += Number.isFinite(subtotal) ? subtotal : 0;
    }
    total.textContent = money(sum);
  }

  form.addEventListener('input', recalculateTotals);
  form.addEventListener('click', (event) => {
    if (!(event.target instanceof HTMLButtonElement) || !event.target.value.startsWith('quitar:')) return;
    const index = lines.findIndex(({ card }) => card.contains(event.target as HTMLButtonElement));
    if (index < 0) return;
    event.preventDefault();
    const [line] = lines.splice(index, 1);
    line.card.remove();
    recalculateTotals();
    form.querySelector<HTMLButtonElement>('[value="guardar"]')!.disabled = lines.length === 0;
    if (lines.length === 0) {
      form.querySelector<HTMLElement>('[data-no-lines]')!.textContent = 'Quitaste todos los productos. Agrega al menos uno para continuar.';
    }
  });
}
