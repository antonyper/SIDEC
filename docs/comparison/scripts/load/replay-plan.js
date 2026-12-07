// Shared by the Node verifier and the k6 runtime.
export function methodPath(request) {
  return request.method + ' ' + request.path.split('?')[0];
}

export function requestsFor(plan, framework) {
  if (plan.framework !== framework) throw new Error('Replay plan framework mismatch');
  return plan.flows.flatMap(flow => flow.requests);
}

export function pathFor(recorded, ids) {
  return recorded
    .replace(/(\/liquidaciones\/guia\/|\/guias\/)(\d+)(?=\/|\?|$)/g,
      (_, prefix, id) => prefix + (ids.guide[id] ?? id))
    .replace(/(\/cobranzas\/liquidacion\/|\/liquidaciones\/)(\d+)(?=\/|\?|$)/g,
      (_, prefix, id) => prefix + (ids.liquidation[id] ?? id))
    .replace(/(\/cobranzas\/)(\d+)(?=\/|\?|$)/g, (_, prefix, id) => prefix + (ids.collection[id] ?? id))
    .replace(/([?&]guia_id=)(\d+)(?=&|$)/g, (_, prefix, id) => prefix + (ids.guide[id] ?? id));
}
