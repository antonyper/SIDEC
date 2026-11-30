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
const enhanced = new WeakMap();
const normalized = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
/** An opt-in searchable view of a select. The select keeps the value sent to the server. */
export function enhance(host) {
    for (const select of host.querySelectorAll('select.aegis-searchable')) {
        const previous = enhanced.get(select);
        if (previous) {
            previous();
            continue;
        }
        const wrapper = document.createElement('div');
        const search = document.createElement('input');
        const list = document.createElement('div');
        const id = `aegis-choice-${crypto.randomUUID()}`;
        const placeholder = select.options[0]?.value ?? '';
        wrapper.className = 'aegis-combobox';
        search.type = 'search';
        search.id = `${id}-input`;
        search.className = select.className.replace(/\baegis-searchable\b/g, '').trim();
        search.autocomplete = 'off';
        search.placeholder = select.options[0]?.textContent ?? '';
        search.setAttribute('role', 'combobox');
        search.setAttribute('aria-autocomplete', 'list');
        search.setAttribute('aria-controls', id);
        search.setAttribute('aria-expanded', 'false');
        list.id = id;
        list.className = 'aegis-combobox-list';
        list.setAttribute('role', 'listbox');
        list.hidden = true;
        const label = select.id ? host.querySelector(`label[for="${CSS.escape(select.id)}"]`) : null;
        if (label)
            label.htmlFor = search.id;
        else
            search.setAttribute('aria-label', select.getAttribute('aria-label') ?? select.name);
        select.hidden = true;
        select.tabIndex = -1;
        select.setAttribute('aria-hidden', 'true');
        wrapper.append(search, list);
        select.before(wrapper);
        let active = -1;
        let matches = [];
        const close = () => {
            list.hidden = true;
            active = -1;
            search.setAttribute('aria-expanded', 'false');
            search.removeAttribute('aria-activedescendant');
        };
        const render = () => {
            const current = select.selectedOptions[0];
            const query = search.value === current?.textContent ? '' : normalized(search.value.trim());
            matches = [...select.options].filter((option) => option.value !== placeholder &&
                (normalized(option.textContent ?? '').includes(query) || normalized(option.value).includes(query)));
            list.replaceChildren(...matches.map((option, index) => {
                const row = document.createElement('div');
                row.id = `${id}-option-${index}`;
                row.className = 'aegis-combobox-option';
                row.setAttribute('role', 'option');
                row.setAttribute('aria-selected', option.value === select.value ? 'true' : 'false');
                row.dataset['value'] = option.value;
                row.textContent = option.textContent;
                return row;
            }));
            if (!matches.length && select.dataset['aegisEmptyLabel']) {
                const empty = document.createElement('p');
                empty.className = 'aegis-combobox-empty';
                empty.textContent = select.dataset['aegisEmptyLabel'];
                list.append(empty);
            }
            active = -1;
            list.hidden = false;
            search.setAttribute('aria-expanded', 'true');
            search.removeAttribute('aria-activedescendant');
        };
        const restore = () => {
            const current = select.selectedOptions[0];
            search.value = current && current.value !== placeholder ? current.textContent ?? '' : '';
            close();
        };
        const choose = (key) => {
            const option = [...select.options].find((item) => item.value === key);
            if (!option)
                return;
            const changed = select.value !== key;
            select.value = key;
            search.value = option.textContent ?? '';
            close();
            if (changed) {
                select.dispatchEvent(new Event('change', { bubbles: true }));
            }
        };
        const move = (direction) => {
            if (list.hidden)
                render();
            if (!matches.length)
                return;
            if (active >= 0)
                list.children[active]?.classList.remove('aegis-combobox-active');
            active = (active + direction + matches.length) % matches.length;
            const row = list.children[active];
            row.classList.add('aegis-combobox-active');
            search.setAttribute('aria-activedescendant', row.id);
            row.scrollIntoView({ block: 'nearest' });
        };
        search.addEventListener('focus', render);
        search.addEventListener('input', render);
        search.addEventListener('change', (event) => event.stopPropagation());
        search.addEventListener('keydown', (event) => {
            if (event.isComposing)
                return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                move(event.key === 'ArrowDown' ? 1 : -1);
            }
            else if (event.key === 'Enter' && !list.hidden) {
                event.preventDefault();
                const option = active >= 0 ? matches[active] : matches.length === 1 ? matches[0] : undefined;
                if (option)
                    choose(option.value);
            }
            else if (event.key === 'Escape') {
                event.preventDefault();
                restore();
            }
            else if (event.key === 'Tab')
                close();
        });
        search.addEventListener('blur', restore);
        list.addEventListener('pointerdown', (event) => {
            const row = event.target.closest('[role="option"]');
            if (!row?.dataset['value'])
                return;
            event.preventDefault();
            choose(row.dataset['value']);
        });
        const sync = () => {
            if (!search.matches(':focus'))
                restore();
            else if (!list.hidden)
                render();
        };
        enhanced.set(select, sync);
        sync();
    }
}
//# sourceMappingURL=forms.js.map