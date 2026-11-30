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
//# sourceMappingURL=forms.js.map