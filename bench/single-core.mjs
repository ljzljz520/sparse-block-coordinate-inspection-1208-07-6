// 单核基准调度器：用 taskset 绑定单核，逐场景起独立子进程测内存与 P95。
// 场景：两块试样(相近) / 两块试样(拉开十倍) / 4000 块舰队(相近) / 4000 块舰队(拉开十倍)。
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';

const WORKER = fileURLToPath(new URL('./worker.mjs', import.meta.url));
const CORE = process.env.BENCH_CORE || '0';

function run(args) {
  const res = spawnSync('taskset', ['-c', CORE, process.execPath, '--expose-gc', WORKER, ...args], {
    encoding: 'utf8', timeout: 300000, maxBuffer: 1 << 20,
  });
  if (res.status !== 0) throw new Error(`worker failed: ${res.stderr}`);
  const line = res.stdout.trim().split('\n').filter((l) => l.startsWith('{')).pop();
  return JSON.parse(line);
}

const P95_BUDGET = 55;
const MEM_BUDGET = 128;
const GAP_GROWTH_BUDGET = 16; // 空距拉十倍后额外驻留允许的波动上限

console.log(`# 单核基准 (core=${CORE}, cpus=${cpus().length})`);
const rows = [];
const pairNear = run(['2', '100000', '10000', 'pair']);
const pairFar = run(['2', '1000000', '10000', 'pair']);
const fleetNear = run(['4000', '200000', '10000', 'fleet']);
const fleetFar = run(['4000', '2000000', '10000', 'fleet']);
rows.push(['两块/相近', pairNear], ['两块/拉开十倍', pairFar], ['4000块/相近', fleetNear], ['4000块/拉开十倍', fleetFar]);

for (const [name, r] of rows) {
  console.log(`${name}: 装配=${r.buildMs}ms 查询=${r.queryTotalMs}ms P50=${r.p50.toFixed(3)}ms P95=${r.p95.toFixed(3)}ms P99=${r.p99.toFixed(3)}ms 额外驻留=${r.extraMiB}MiB 正确=${r.correct}/${r.queries}`);
}

const fleetGrowth = Math.abs(fleetFar.retainedMiB - fleetNear.retainedMiB);
const pairGrowth = Math.abs(pairFar.retainedMiB - pairNear.retainedMiB);
const checks = {
  '万次查询全部正确(两块)': pairNear.mismatches === 0 && pairFar.mismatches === 0,
  '万次查询全部正确(4000块)': fleetNear.mismatches === 0 && fleetFar.mismatches === 0,
  '切面P95<55ms(两块)': pairNear.p95 < P95_BUDGET && pairFar.p95 < P95_BUDGET,
  '切面P95<55ms(4000块)': fleetNear.p95 < P95_BUDGET && fleetFar.p95 < P95_BUDGET,
  '额外驻留<128MiB': fleetNear.extraMiB < MEM_BUDGET && fleetFar.extraMiB < MEM_BUDGET && pairNear.extraMiB < MEM_BUDGET && pairFar.extraMiB < MEM_BUDGET,
  '额外驻留不随空距增长(<16MiB)': fleetGrowth < GAP_GROWTH_BUDGET && pairGrowth < GAP_GROWTH_BUDGET,
};
console.log(JSON.stringify({ checks, fleetGrowthMiB: +fleetGrowth.toFixed(2), pairGrowthMiB: +pairGrowth.toFixed(2) }));
const ok = Object.values(checks).every(Boolean);
process.exit(ok ? 0 : 1);
