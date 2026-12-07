import { flows, prepare, signsIn } from './luxel.mjs';
import { loginUI } from './ui.mjs';

// The ten heavy flows run the same steps on all three frontends: the views share Luxel's screens since the parity work.
export const login = (page, ctx) => loginUI(page, 'astro', ctx);
export { flows, prepare, signsIn };
