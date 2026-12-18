import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateHospital } from '../web/js/model.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'web/data/hospitals.json'), 'utf8'));

const lines = ['id,name,total_beds,effective_beds,alc_beds,occupancy_pct,p_delayed_pct,er_boarding_h,offload_min,status'];
const md = [
  '# Hospital ER & Bed Queue Physics — Headline Results',
  '',
  `- ODHF Canadian hospitals: **${data.meta.total_hospitals.toLocaleString('en-US')}** (${data.meta.total_nursing_residential.toLocaleString('en-US')} nursing/residential care)`,
  '',
  '| Archetype | Beds | Effective | Occupancy | P(delay) | ER boarding | Status |',
  '|---|---:|---:|---:|---:|---:|---|',
];

for (const a of data.archetypes) {
  const e = evaluateHospital(a, {});
  lines.push([a.id, `"${a.name}"`, e.totalBeds, e.effectiveBeds, e.alcBeds, (e.effectiveOccupancy * 100).toFixed(1), (e.pDelayed * 100).toFixed(1), e.erBoardingHours.toFixed(1), Math.round(e.offloadMinutes), e.status].join(','));
  md.push(`| ${a.name} | ${e.totalBeds} | ${e.effectiveBeds} | ${(e.effectiveOccupancy * 100).toFixed(1)}% | ${(e.pDelayed * 100).toFixed(0)}% | ${e.erBoardingHours.toFixed(1)} h | ${e.status} |`);
}

fs.mkdirSync(path.join(root, 'results'), { recursive: true });
fs.writeFileSync(path.join(root, 'results/results.csv'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(root, 'results/RESULTS.md'), md.join('\n') + '\n');
console.log(`Wrote ${data.archetypes.length} rows to results/results.csv and results/RESULTS.md`);
