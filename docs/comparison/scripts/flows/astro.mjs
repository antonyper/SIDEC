import { flows as luxelMarkup, prepare } from './luxel.mjs';
import { restFlows } from './rest-ui.mjs';
import { loginUI } from './ui.mjs';

// The comparison flows run the same steps as Luxel: the views share Luxel's markup since the parity branches.
// The other flows keep the REST-UI driver.
const shared = ['B1', 'B4', 'S1', 'S2', 'S4'];
const rest = restFlows('astro');
export const login = (page, ctx) => loginUI(page, 'astro', ctx);
export const flows = { ...rest.flows, ...Object.fromEntries(shared.map(id => [id, luxelMarkup[id]])) };
export { prepare };
