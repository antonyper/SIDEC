import { restFlows } from './rest-ui.mjs';
import { loginUI } from './ui.mjs';

export const login = (page, ctx) => loginUI(page, 'next', ctx);
export const { flows, prepare } = restFlows('next');
