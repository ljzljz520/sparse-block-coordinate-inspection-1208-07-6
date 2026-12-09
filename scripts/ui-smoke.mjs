// 浏览器端 UI 冒烟：真实加载页面，检查无异常、报告渲染、跳转/切面/平移交互。
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = 8099;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const server = spawn(process.execPath, [fileURLToPath(new URL('../scripts/server.mjs', import.meta.url))], {
  env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 500));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__locator && window.__locator.scene);

async function snapshot(label) {
  const data = await page.evaluate(() => {
    const s = window.__locator.scene;
    const q = s.lastQuery;
    return {
      status: document.getElementById('status').textContent,
      slice: document.getElementById('sliceReport').textContent,
      markers: document.getElementById('markerReport').textContent,
      jump: document.getElementById('jumpInfo').textContent,
      move: document.getElementById('moveInfo').textContent,
      locate: document.getElementById('locateReport').textContent,
      blocks: s.blockCount,
    };
  });
  console.log(`\n[${label}] status=${data.status}`);
  console.log('  jump:', data.jump.replace(/\s+/g, ' ').slice(0, 120));
  console.log('  slice:', data.slice.replace(/\s+/g, ' ').slice(0, 140));
  console.log('  markers:', data.markers.replace(/\s+/g, ' ').slice(0, 100));
  console.log('  move:', data.move.replace(/\s+/g, ' ').slice(0, 140));
  console.log('  locate:', data.locate.replace(/\s+/g, ' ').slice(0, 100));
  return data;
}

const initial = await snapshot('初始');
const checks = [];
checks.push(['无控制台/页面错误', errors.length === 0, errors.join(' | ')]);
checks.push(['初始切面双实现一致', /双实现一致/.test(initial.slice)]);
checks.push(['初始埋点双实现一致', /双实现一致/.test(initial.markers)]);
checks.push(['初始归属格命中', /归属 near/.test(initial.locate)]);

// 跳到远端
await page.click('#toFar');
await page.waitForTimeout(80);
const far = await snapshot('跳到远端');
checks.push(['跳转到 far 块', /#1 .*far/.test(far.jump.replace(/\s+/g, ' ')) || /far/.test(far.jump)]);
checks.push(['远端块切面一致', /双实现一致/.test(far.slice)]);

// 缩放切面：切到 X=27（埋点 B 所在），确认有点
await page.selectOption('#axis', '0');
await page.evaluate(() => { const s = document.getElementById('sliceValue'); s.value = '27'; s.dispatchEvent(new Event('input')); });
await page.waitForTimeout(60);
const sliced = await snapshot('切面 X=27');
checks.push(['切面 X=27 命中≥1 且一致', /双实现一致/.test(sliced.slice) && /命中 1 点/.test(sliced.slice.replace(/\s+/g, ' '))]);

// 平移块 0 归位流程
await page.click('#prev');
await page.evaluate(() => { document.getElementById('dx').value = '5000000'; document.getElementById('dz').value = '-2000000'; });
await page.click('#applyMove');
await page.waitForTimeout(60);
const moved = await snapshot('平移后');
checks.push(['平移后各点仍在原格+净平移', /各点仍在原格/.test(moved.move)]);
await page.click('#resetMove');
await page.waitForTimeout(60);
const back = await snapshot('归位后');
checks.push(['归位校验通过', /各点仍在原格/.test(back.move)]);

// 空命中归属格查询（点击块外坐标由 locate 验证）
await page.evaluate(() => {
  const s = window.__locator.scene;
  const r = s.locate(999999, 888888, 777777);
  window.__missMatch = r.match;
});
checks.push(['空命中归属格双实现一致', await page.evaluate(() => window.__missMatch === true)]);

// 截图存证
await page.screenshot({ path: new URL('../report/ui.png', import.meta.url).pathname });
console.log('\n截图 -> report/ui.png');

console.log('\n结果:');
let ok = true;
for (const [name, pass, extra] of checks) { console.log(`  ${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' :: ' + (extra || '')}`); ok = ok && pass; }
await browser.close();
server.kill();
process.exit(ok ? 0 : 1);
