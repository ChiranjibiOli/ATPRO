/** Pure, read-only directed open-route optimization. Indices: 0=driver, 1..n=pickups, n+1=market. */
const fail = (message) => {
  throw new TypeError(message);
};
export function validateRoutingProblem(problem) {
  const {
    pickups,
    distancesMeters,
    durationsSeconds,
    vehicleCapacityKg,
    maxRouteSeconds = Infinity,
  } = problem ?? {};
  if (!Array.isArray(pickups) || pickups.length < 1 || pickups.length > 23) fail('Expected 1–23 pickups.');
  if (!Number.isFinite(vehicleCapacityKg) || vehicleCapacityKg <= 0 || vehicleCapacityKg > 50000)
    fail('Invalid vehicle capacity.');
  if (!(maxRouteSeconds === Infinity || (Number.isFinite(maxRouteSeconds) && maxRouteSeconds > 0)))
    fail('Invalid route duration limit.');
  const n = pickups.length + 2;
  for (const matrix of [distancesMeters, durationsSeconds]) {
    if (
      !Array.isArray(matrix) ||
      matrix.length !== n ||
      !matrix.every(
        (row) =>
          Array.isArray(row) &&
          row.length === n &&
          row.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0),
      )
    )
      fail('Invalid directed road matrix.');
  }
  const ids = new Set();
  for (const pickup of pickups) {
    if (typeof pickup?.id !== 'string' || !pickup.id.trim() || ids.has(pickup.id))
      fail('Pickup IDs must be unique nonempty strings.');
    ids.add(pickup.id);
    if (!Number.isFinite(pickup.weightKg) || pickup.weightKg <= 0 || pickup.weightKg > 50000)
      fail('Invalid pickup weight.');
    if (
      pickup.maxTransitSeconds !== undefined &&
      (!Number.isFinite(pickup.maxTransitSeconds) || pickup.maxTransitSeconds <= 0)
    )
      fail('Invalid perishability limit.');
    for (const key of [
      'earliestArrivalSeconds',
      'latestArrivalSeconds',
      'deliveryDeadlineSeconds',
      'serviceSeconds',
    ])
      if (pickup[key] !== undefined && (!Number.isFinite(pickup[key]) || pickup[key] < 0))
        fail('Invalid pickup arrival window.');
    if (
      pickup.earliestArrivalSeconds !== undefined &&
      pickup.latestArrivalSeconds !== undefined &&
      pickup.earliestArrivalSeconds > pickup.latestArrivalSeconds
    )
      fail('Invalid pickup window ordering.');
  }
  return n;
}
export function evaluatePickupRoute(problem, order, compatible = () => true) {
  validateRoutingProblem(problem);
  return evaluateValidated(problem, order, compatible);
}
// Internal moves change only the order. Check the entire matrix once per
// optimization pass, then run the full feasibility checks on each ordering.
function evaluateValidated(problem, order, compatible) {
  const market = problem.pickups.length + 1;
  if (
    !Array.isArray(order) ||
    new Set(order).size !== order.length ||
    order.some((i) => !Number.isInteger(i) || i < 1 || i >= market)
  )
    fail('Invalid pickup order.');
  if (typeof compatible !== 'function') fail('Compatibility validator must be a function.');
  const {
    pickups,
    distancesMeters: d,
    durationsSeconds: t,
    vehicleCapacityKg,
    maxRouteSeconds = Infinity,
  } = problem;
  const weightGrams = order.reduce((sum, i) => sum + Math.ceil(pickups[i - 1].weightKg * 1000 - 1e-7), 0);
  if (weightGrams > Math.floor(vehicleCapacityKg * 1000 + 1e-7))
    return { feasible: false, reason: 'capacity' };
  if (!compatible(order.map((i) => pickups[i - 1])))
    return { feasible: false, reason: 'product_compatibility' };
  const nodes = [0, ...order, market];
  let distanceMeters = 0,
    durationSeconds = 0,
    drivingSeconds = 0;
  const arrivals = new Map();
  // For a flexible booking we may leave later to replace waiting at a
  // farm with time at the depot. The actual ride always starts at "now".
  const waits = problem.flexibleDeparture ? [] : null;
  let totalWait = 0,
    latestDelay = Infinity;
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i],
      b = nodes[i + 1];
    distanceMeters += d[a][b];
    durationSeconds += t[a][b];
    drivingSeconds += t[a][b];
    if (b !== market) {
      const p = pickups[b - 1];
      if (p.earliestArrivalSeconds !== undefined && durationSeconds < p.earliestArrivalSeconds) {
        totalWait += p.earliestArrivalSeconds - durationSeconds;
        durationSeconds = p.earliestArrivalSeconds;
      }
      if (p.latestArrivalSeconds !== undefined && durationSeconds > p.latestArrivalSeconds)
        return {
          feasible: false,
          reason: 'pickup_window',
          stop: b,
          actual: durationSeconds,
          limit: p.latestArrivalSeconds,
        };
      if (waits) {
        waits[b] = totalWait;
        latestDelay = Math.min(
          latestDelay,
          totalWait + (p.latestArrivalSeconds ?? Infinity) - durationSeconds,
        );
      }
      arrivals.set(b, durationSeconds);
      durationSeconds += p.serviceSeconds ?? 0;
    }
  }
  if (durationSeconds > maxRouteSeconds)
    return {
      feasible: false,
      reason: 'driver_availability',
      actual: durationSeconds,
      limit: maxRouteSeconds,
    };
  let departureDelaySeconds = 0;
  if (waits) {
    const finishBy = Math.min(
      maxRouteSeconds,
      ...order.map((i) => pickups[i - 1].deliveryDeadlineSeconds ?? Infinity),
    );
    // A delay d moves stop i by max(0, d - cumulative wait through i).
    // Use only slack that preserves every pickup, shift and delivery limit.
    departureDelaySeconds = Math.max(
      0,
      Math.min(
        Math.max(totalWait, problem.preferredDelaySeconds ?? 0),
        latestDelay,
        totalWait + finishBy - durationSeconds,
      ),
    );
    for (const i of order) arrivals.set(i, arrivals.get(i) + Math.max(0, departureDelaySeconds - waits[i]));
    durationSeconds += Math.max(0, departureDelaySeconds - totalWait);
  }
  for (const index of order) {
    const latest = pickups[index - 1].deliveryDeadlineSeconds;
    if (latest !== undefined && durationSeconds > latest)
      return {
        feasible: false,
        reason: 'market_deadline',
        stop: index,
        actual: durationSeconds,
        limit: latest,
      };
    const max = pickups[index - 1].maxTransitSeconds;
    if (max !== undefined && durationSeconds - arrivals.get(index) > max)
      return {
        feasible: false,
        reason: 'perishability',
        stop: index,
        actual: durationSeconds - arrivals.get(index),
        limit: max,
      };
  }
  return {
    feasible: true,
    order: [...order],
    distanceMeters,
    durationSeconds: durationSeconds - departureDelaySeconds,
    ...(waits ? { departureDelaySeconds } : {}),
    drivingSeconds,
    arrivalSeconds: [...arrivals.values()].map((t) => t - departureDelaySeconds),
    weightKg: weightGrams / 1000,
  };
}
/** Savings measured against two separate open D→pickup→M routes, never a closed-depot cycle. */
export function clarkeWrightOpenRoutes(problem, compatible = () => true, committedCount = null) {
  const n = validateRoutingProblem(problem),
    d = problem.distancesMeters,
    market = n - 1;
  // A particular truck must retain its bookings. In sequential mode grow only
  // that route, starting with its existing stops and the driver's chosen request.
  const anchored = committedCount !== null;
  if (anchored && (!Number.isInteger(committedCount) || committedCount < 0 || committedCount >= market - 1))
    fail('Invalid committed stop count.');
  const baseSize = anchored ? Math.max(1, committedCount) : 0;
  const initial = problem.pickups.map((_, i) => i + 1);
  const base = initial.slice(0, baseSize);
  const unassigned = [];
  let routes = [];
  if (baseSize) {
    if (!evaluateValidated(problem, base, compatible).feasible)
      return { routes: [], unassigned: problem.pickups.map((p) => p.id) };
    routes.push(base);
  }
  for (const i of initial.slice(baseSize)) {
    if (evaluateValidated(problem, [i], compatible).feasible) routes.push([i]);
    else unassigned.push(problem.pickups[i - 1].id);
  }
  const cost = (r) =>
    d[0][r[0]] + r.slice(1).reduce((sum, v, i) => sum + d[r[i]][v], 0) + d[r.at(-1)][market];
  const orientations = (r) => (r.length === 1 ? [r] : [r, [...r].reverse()]);
  const key = (r) => r.map((i) => problem.pickups[i - 1].id).join('\u0000');
  while (true) {
    let best = null;
    const addingSeed = committedCount > 0 && routes[0].length === committedCount;
    for (let a = 0; a < routes.length && (!anchored || a === 0); a++)
      for (let b = a + 1; b < routes.length; b++) {
        const ra = routes[a],
          rb = routes[b];
        if (addingSeed && rb[0] !== committedCount + 1) continue;
        const separate = cost(ra) + cost(rb);
        function consider(joined) {
          const saving = separate - cost(joined);
          if (saving <= 1e-9 || (best && saving < best.saving - 1e-9)) return;
          const evaluation = evaluateValidated(problem, joined, compatible);
          if (!evaluation.feasible) return;
          // For equal savings use more of the payload, then prefer earlier
          // windows (candidates are ordered by urgency before matrix creation).
          const weight = evaluation.weightKg;
          const priority = anchored ? b : 0;
          const id = key(joined);
          if (
            !best ||
            saving > best.saving + 1e-9 ||
            weight > best.weight ||
            (weight === best.weight &&
              (priority < best.priority || (priority === best.priority && id < best.id)))
          )
            best = { a, b, joined, saving, weight, priority, id };
        }
        for (const left of orientations(ra))
          for (const right of orientations(rb)) {
            consider([...left, ...right]);
            consider([...right, ...left]);
            // Extend the endpoint merges with feasible interior insertions. A later
            // farmer may be located between two already booked pickups.
            if (anchored)
              for (let pos = 1; pos < left.length; pos++)
                consider([...left.slice(0, pos), ...right, ...left.slice(pos)]);
          }
      }
    if (!best) break;
    routes = routes.filter((_, i) => i !== best.a && i !== best.b);
    routes.unshift(best.joined);
    if (!anchored) routes.sort((a, b) => key(a).localeCompare(key(b)));
  }
  return {
    routes: routes.map((order) => evaluateValidated(problem, order, compatible)),
    unassigned,
    note: 'Read-only directed open-route heuristic. No reservation, route guarantee or Driver acceptance.',
  };
}
/** Full directed cost recomputation matters: reversing an asymmetric road segment changes internal arcs. */
export function improveFixedEndpointTwoOpt(problem, initialOrder, compatible = () => true) {
  let current = evaluatePickupRoute(problem, initialOrder, compatible);
  if (!current.feasible) return { ...current, improvements: 0 };
  let improvements = 0;
  const cap = Math.max(1, initialOrder.length * initialOrder.length * 10);
  while (improvements < cap) {
    let best = null;
    for (let i = 0; i < current.order.length; i++)
      for (let j = i + 1; j < current.order.length; j++) {
        const order = [
          ...current.order.slice(0, i),
          ...current.order.slice(i, j + 1).reverse(),
          ...current.order.slice(j + 1),
        ];
        const next = evaluateValidated(problem, order, compatible);
        if (
          next.feasible &&
          next.distanceMeters < current.distanceMeters - 1e-9 &&
          (!best ||
            next.distanceMeters < best.distanceMeters - 1e-9 ||
            (Math.abs(next.distanceMeters - best.distanceMeters) <= 1e-9 &&
              order.join(',') < best.order.join(',')))
        )
          best = next;
      }
    if (!best) break;
    current = best;
    improvements++;
  }
  return {
    ...current,
    improvements,
    note: 'Read-only local improvement, not a globally optimal or accepted trip.',
  };
}

// Exhaustively verify a fixed set of up to six stops. The endpoints never
// move. Distances are directed and the elapsed time includes service and waits.
export function bestSmallOrder(problem, compatible = () => true, incumbent = null) {
  const n = validateRoutingProblem(problem) - 2;
  if (n > 6) return incumbent;
  const used = new Set(),
    order = [];
  let best = incumbent;
  function walk() {
    if (order.length === n) {
      const trial = evaluateValidated(problem, order, compatible);
      if (
        trial.feasible &&
        (!best ||
          trial.distanceMeters < best.distanceMeters ||
          (trial.distanceMeters === best.distanceMeters && trial.durationSeconds < best.durationSeconds))
      )
        best = trial;
      return;
    }
    for (let i = 1; i <= n; i++) {
      if (used.has(i)) continue;
      order.push(i);
      used.add(i);
      walk();
      used.delete(i);
      order.pop();
    }
  }
  walk();
  return best;
}
