// Pure ES module: Hospital ER & Bed Queue Physics (Erlang-C + Kingman G/G/c)

// Log-space factorial helper avoids overflow for large c (e.g., 600 beds)
function logFactorial(n) {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
}

// Numerically stable Erlang-C probability of delay for offered load a = lambda / mu, c servers
export function erlangC(c, offeredLoad) {
  const servers = Math.max(1, Math.round(c));
  const a = Math.max(0, offeredLoad);
  const rho = a / servers;
  if (a === 0) return { rho: 0, pWait: 0, waitDaysMMc: 0 };
  if (rho >= 0.999) return { rho, pWait: 1, waitDaysMMc: null };

  // Compute terms relative to max log term to avoid overflow/underflow
  const logA = Math.log(a);
  const logTerms = [0];
  let lf = 0;
  for (let k = 1; k < servers; k++) {
    lf += Math.log(k);
    logTerms.push(k * logA - lf);
  }
  const lfC = lf + Math.log(servers);
  const logTail = servers * logA - lfC - Math.log(1 - rho);
  const mx = Math.max(logTail, ...logTerms);

  let sum = Math.exp(logTail - mx);
  for (let k = 0; k < logTerms.length; k++) {
    sum += Math.exp(logTerms[k] - mx);
  }
  const pWait = Math.min(1, Math.max(0, Math.exp(logTail - mx) / sum));
  return { rho, pWait };
}

// Evaluate an archetype or custom hospital configuration
export function evaluateHospital(arch, rawParams = {}) {
  const totalBeds = rawParams.totalBeds !== undefined ? Math.max(5, Math.round(+rawParams.totalBeds)) : arch.total_beds;
  const baseArr = rawParams.dailyAdmissions !== undefined ? Math.max(0.5, +rawParams.dailyAdmissions) : arch.daily_admissions;
  const surgePct = rawParams.surgePct !== undefined ? +rawParams.surgePct : (arch.surge_pct * 100);
  const meanLosDays = rawParams.meanLosDays !== undefined ? Math.max(0.5, +rawParams.meanLosDays) : arch.mean_los_days;
  const alcShare = rawParams.alcShare !== undefined ? Math.max(0, Math.min(0.45, +rawParams.alcShare)) : arch.alc_share;
  const nurseFactor = rawParams.nurseFactor !== undefined ? Math.max(0.6, Math.min(1.15, +rawParams.nurseFactor)) : arch.nurse_factor;
  const caSq = rawParams.caSq !== undefined ? Math.max(0.2, +rawParams.caSq) : (arch.ca_sq || 1.0);
  const csSq = rawParams.csSq !== undefined ? Math.max(0.2, +rawParams.csSq) : (arch.cs_sq || 1.0);

  const lambda = baseArr * (1 + surgePct / 100); // admissions / day
  const mu = 1 / meanLosDays;                    // discharges / bed / day
  const offeredLoad = lambda / mu;               // average occupied acute beds needed (Little's Law)
  const alcBeds = Math.round(totalBeds * alcShare);
  const effectiveBeds = Math.max(1, Math.round(totalBeds * (1 - alcShare) * nurseFactor));
  const rho = offeredLoad / effectiveBeds;
  const grossOccupancy = offeredLoad / totalBeds;

  const varMult = (caSq + csSq) / 2;
  const ec = erlangC(effectiveBeds, offeredLoad);

  let erBoardingHours;
  let pDelayed;
  let saturated = false;
  if (rho >= 0.985) {
    saturated = true;
    pDelayed = 1;
    // Finite 24-hour surge shift backlog estimate instead of Infinity
    const excessPerDay = Math.max(0.2, lambda - effectiveBeds * mu);
    erBoardingHours = Math.min(96, 18 + (excessPerDay / Math.max(0.5, effectiveBeds * mu)) * 120 * varMult);
  } else {
    pDelayed = ec.pWait;
    const waitDaysMMc = (ec.pWait / (effectiveBeds * mu * (1 - rho)));
    erBoardingHours = Math.min(96, waitDaysMMc * 24 * varMult);
  }

  // Ambulance offload delay scales nonlinearly with ER boarding hours
  const offloadMinutes = Math.min(240, 14 + erBoardingHours * 2.8);
  const status = rho >= 0.95 ? 'Gridlock' : rho >= 0.88 ? 'Severe Boarding' : rho >= 0.82 ? 'Strained' : 'Resilient';

  return {
    id: arch.id,
    name: arch.name,
    totalBeds,
    alcBeds,
    effectiveBeds,
    dailyAdmissions: lambda,
    meanLosDays,
    offeredLoad,
    grossOccupancy,
    effectiveOccupancy: rho,
    pDelayed,
    erBoardingHours,
    offloadMinutes,
    saturated,
    status,
  };
}

// Compute occupancy knee curve from 65% to 97% for a fixed effective bed pool size
export function occupancyCurve(effectiveBeds, meanLosDays = 4.2, caSq = 1.05, csSq = 1.1) {
  const mu = 1 / meanLosDays;
  const varMult = (caSq + csSq) / 2;
  const pts = [];
  for (let occ = 0.65; occ <= 0.971; occ += 0.02) {
    const a = occ * effectiveBeds;
    const ec = erlangC(effectiveBeds, a);
    const waitHr = Math.min(72, (ec.pWait / (effectiveBeds * mu * (1 - occ))) * 24 * varMult);
    pts.push({ occ, pDelayed: ec.pWait, boardingHours: waitHr });
  }
  return pts;
}

// Compare marginal ER hours saved by freeing 1% ALC share vs adding 1 acute bed
export function alcVsBuildComparison(arch, rawParams = {}) {
  const base = evaluateHospital(arch, rawParams);
  const alcNow = rawParams.alcShare !== undefined ? +rawParams.alcShare : arch.alc_share;
  const freed = evaluateHospital(arch, { ...rawParams, alcShare: Math.max(0, alcNow - 0.05) });
  const built = evaluateHospital(arch, { ...rawParams, totalBeds: base.totalBeds + Math.round(base.totalBeds * 0.05) });
  return {
    base,
    freedAlc: freed,
    addedBeds: built,
    hoursSavedAlc: Math.max(0, base.erBoardingHours - freed.erBoardingHours),
    hoursSavedBuild: Math.max(0, base.erBoardingHours - built.erBoardingHours),
  };
}
