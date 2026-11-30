export function options(select, list) {
    const chosen = select.value;
    select.replaceChildren(...list.map((item) => {
        const option = document.createElement('option');
        option.value = item.key;
        option.textContent = typeof item.text === 'string' ? item.text : '';
        return option;
    }));
    select.value = chosen;
}
// Opt-in draft controls use compiled class tokens, not application JavaScript. The select remains
// the authoritative value sent by Aegis; the datalist only helps a person find that value.
const enhanced = new WeakSet();
const formatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
export function enhance(host) {
    for (const select of host.querySelectorAll('select.aegis-searchable')) {
        if (enhanced.has(select))
            continue;
        enhanced.add(select);
        const search = document.createElement('input');
        const list = document.createElement('datalist');
        const id = `aegis-choice-${crypto.randomUUID()}`;
        search.id = `${id}-input`;
        search.className = select.className.replace('aegis-searchable', '').trim();
        search.type = 'search';
        search.autocomplete = 'off';
        search.setAttribute('list', id);
        search.setAttribute('aria-label', select.getAttribute('aria-label') ?? select.name);
        search.placeholder = select.options[0]?.value === '0' ? select.options[0]?.textContent ?? '' : '';
        list.id = id;
        const refresh = () => {
            list.replaceChildren(...[...select.options].filter((option) => option.value).map((option) => {
                const choice = document.createElement('option');
                choice.value = `${option.value} · ${option.textContent ?? ''}`;
                return choice;
            }));
            const chosen = select.selectedOptions[0];
            if (chosen?.value && chosen.value !== '0' && !search.matches(':focus'))
                search.value = `${chosen.value} · ${chosen.textContent ?? ''}`;
        };
        refresh();
        const label = select.id ? host.querySelector(`label[for="${CSS.escape(select.id)}"]`) : null;
        if (label)
            label.htmlFor = search.id;
        select.hidden = true;
        select.tabIndex = -1;
        select.setAttribute('aria-hidden', 'true');
        select.before(search, list);
        search.addEventListener('input', () => {
            const value = [...list.options].find((option) => option.value === search.value)?.value.split(' · ')[0] ?? '';
            if (select.value !== value) {
                select.value = value;
                if (value)
                    select.dispatchEvent(new Event('change', { bubbles: true }));
            }
        });
        // The server may replace the option list after a dependent choice changes.
        new MutationObserver(refresh).observe(select, { childList: true });
    }
    if (host.querySelector('.aegis-draft') && !drafts.has(host)) {
        drafts.add(host);
        host.addEventListener('input', (event) => {
            const target = event.target;
            if (target.closest('.aegis-draft')) {
                totals(host);
                if (target.getAttribute('aria-invalid') === 'true' && !problem(target))
                    showProblem(target, null);
            }
        });
        host.addEventListener('change', (event) => {
            const target = event.target;
            if (target.closest('.aegis-draft'))
                totals(host);
            if (target instanceof HTMLSelectElement && target.classList.contains('aegis-required-choice') && target.value !== '0')
                showProblem(target, null);
            if (target.matches('select.aegis-dependent-choice'))
                host.querySelector('button.aegis-dependent-action')?.click();
        });
        host.addEventListener('focusout', (event) => {
            const target = event.target;
            if (target instanceof HTMLInputElement && target.closest('.aegis-draft') && target.value) {
                showProblem(target, problem(target));
            }
        });
        host.addEventListener('submit', (event) => {
            const form = event.target;
            if (!(form instanceof HTMLFormElement) || !form.classList.contains('aegis-draft'))
                return;
            if (event.submitter instanceof HTMLButtonElement &&
                event.submitter.formNoValidate)
                return;
            let first = null;
            for (const control of form.querySelectorAll('input,select')) {
                const message = problem(control);
                showProblem(control, message);
                if (message && !first)
                    first = control.hidden
                        ? control.previousElementSibling?.previousElementSibling : control;
            }
            if (first) {
                event.preventDefault();
                event.stopImmediatePropagation();
                first.focus();
            }
        }, true);
    }
    totals(host);
}
const drafts = new WeakSet();
function problem(control) {
    if (control.classList.contains('aegis-required-choice') && (control.value === '0' || !control.value))
        return 'Choose an option.';
    if (control.required && !control.value.trim())
        return 'This field is required.';
    if (!control.value.trim())
        return null;
    if (control.classList.contains('aegis-calc-qty') && (!/^\d{1,6}$/.test(control.value) || Number(control.value) < 1))
        return 'Enter a whole quantity greater than zero.';
    if (control.classList.contains('aegis-calc-price') && decimal(control.value) === null)
        return 'Enter a nonnegative amount with at most two decimals.';
    if (control.classList.contains('aegis-calc-rate') && (decimal(control.value) === null || Number(control.value) > 100))
        return 'Enter a percentage from 0 to 100.';
    if (!control.validity.valid)
        return 'Check this value.';
    return null;
}
function showProblem(control, message) {
    const id = control.id || (control.id = `aegis-field-${crypto.randomUUID()}`);
    const errorId = `${id}-error`;
    let error = document.getElementById(errorId);
    const visible = control.hidden ? control.previousElementSibling?.previousElementSibling : null;
    if (!message) {
        control.removeAttribute('aria-invalid');
        control.removeAttribute('aria-describedby');
        visible?.removeAttribute('aria-invalid');
        visible?.removeAttribute('aria-describedby');
        error?.remove();
        return;
    }
    if (!error) {
        error = document.createElement('span');
        error.id = errorId;
        error.className = 'aegis-field-error';
        error.setAttribute('role', 'alert');
        control.after(error);
    }
    error.textContent = message;
    control.setAttribute('aria-invalid', 'true');
    control.setAttribute('aria-describedby', errorId);
    visible?.setAttribute('aria-invalid', 'true');
    visible?.setAttribute('aria-describedby', errorId);
}
function decimal(value) {
    const parts = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(value);
    return parts ? BigInt(parts[1]) * 100n + BigInt((parts[2] ?? '').padEnd(2, '0') || '0') : null;
}
function format(value) {
    return `${formatter.format(value / 100n)}.${(value % 100n).toString().padStart(2, '0')}`;
}
function totals(host) {
    for (const form of host.querySelectorAll('.aegis-draft')) {
        let sum = 0n;
        for (const row of form.querySelectorAll('[data-key]')) {
            const quantityValue = row.querySelector('.aegis-calc-qty')?.value ?? '';
            const quantity = /^\d{1,6}$/.test(quantityValue) ? BigInt(quantityValue) : null;
            const price = decimal(row.querySelector('.aegis-calc-price')?.value ?? '');
            const rate = decimal(row.querySelector('.aegis-calc-rate')?.value ?? '');
            const subtotal = quantity !== null && price !== null && quantity > 0n ? quantity * price : null;
            const agency = subtotal !== null && rate !== null && rate <= 10000n
                ? (subtotal * rate + 5000n) / 10000n : null;
            const output = row.querySelector('.aegis-calc-subtotal');
            const agencyOutput = row.querySelector('.aegis-calc-agency');
            if (output)
                output.textContent = subtotal === null ? '—' : format(subtotal);
            if (agencyOutput)
                agencyOutput.textContent = agency === null ? '—' : format(agency);
            if (agency !== null)
                sum += agency;
        }
        const total = form.querySelector('.aegis-calc-total');
        if (total)
            total.textContent = format(sum);
    }
}
//# sourceMappingURL=forms.js.map