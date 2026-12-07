import { driver, handleSummary, options } from './k6-replay.js';

const path = __ENV.SIDEC_K6_PLAN;
if (!path || !__ENV.SIDEC_K6_SUMMARY) throw new Error('Set SIDEC_K6_PLAN and SIDEC_K6_SUMMARY');
const plan = JSON.parse(open(path));
export { handleSummary, options };
export default driver('astro', plan);
