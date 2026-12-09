// 验收脚本：两块试样相隔十万格 → 再拉开十倍（百万格），各以相同一万次坐标查询，
// 核对①归属格 ②埋点距离，两套实现逐次一致。
import { buildPair } from '../src/world.js';
import { runBothFleets } from './probe-lib.mjs';

const QUERIES = 10000;

function gapOf(w) {
  return Math.hypot(w.origins[0][0] - w.origins[1][0], w.origins[0][1] - w.origins[1][1], w.origins[0][2] - w.origins[1][2]);
}

const near = buildPair(100000);
const far = buildPair(1000000);

const a = runBothFleets(near, QUERIES, 1234);
const b = runBothFleets(far, QUERIES, 1234);
console.log('# 两块试样万次坐标查询（相同种子）');
console.log(`相距：十万格场景=${gapOf(near).toFixed(0)} 格；再拉十倍=${gapOf(far).toFixed(0)} 格`);
console.log(`万次查询（十万格）：归属格一致=${a.locateOk}/${QUERIES}，距离一致=${a.markerOk}/${QUERIES}，总一致=${a.correct}/${QUERIES}`);
console.log(`万次查询（百万格）：归属格一致=${b.locateOk}/${QUERIES}，距离一致=${b.markerOk}/${QUERIES}，总一致=${b.correct}/${QUERIES}`);
const pass = a.correct === QUERIES && b.correct === QUERIES &&
  a.locateOk === QUERIES && b.locateOk === QUERIES &&
  a.markerOk === QUERIES && b.markerOk === QUERIES;
console.log(JSON.stringify({ pass }));
process.exit(pass ? 0 : 1);
