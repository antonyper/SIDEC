export function defineConfig(config) {
    return config;
}
/** Text the server formats (a summary, a name…). */
export const text = () => ({ type: 'text' });
/** An amount in integer cents; luxel-host formats it. */
export const money = () => ({ type: 'money' });
/** A date, ISO 8601 (yyyy-mm-dd); luxel-host formats it. */
export const date = () => ({ type: 'date' });
/** A number shown as text; luxel-host formats it. */
export const quantity = () => ({ type: 'quantity' });
/** A raw number for a number slot (finite, within [min, max]). */
export const number = (spec) => ({ type: 'number', min: spec.min, max: spec.max });
/** A list of exactly `length` raw numbers for a number-list slot. */
export const numbers = (spec) => ({ type: 'numbers', ...spec });
/** One of a closed list of states (shown as an enumerated attribute). */
export const status = (values) => ({ type: 'status', values });
/** The value of an input inside a row. */
export const value = () => ({ type: 'value' });
/** The options of a select, at most `max`. */
export const options = (spec) => ({ type: 'options', max: spec.max });
/** A dynamic, keyed list of items. */
export const collection = (spec) => ({ type: 'collection', key: spec.key, fields: spec.fields });
/** An event any session may send (e.g. login). */
export const publicEvent = (rest = {}) => ({ public: true, ...rest });
/** An event the session's roles must allow. */
export const allow = (roles, rest = {}) => ({ roles, ...rest });
/** The `refs` kind of an id that names no resource (e.g. the key of a row of a form). */
export const LOCAL = 'local';
export function defineContract(contract) {
    return contract;
}
//# sourceMappingURL=config.js.map