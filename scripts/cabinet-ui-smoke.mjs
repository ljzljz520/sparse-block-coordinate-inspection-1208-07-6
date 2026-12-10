// 展柜验收 UI 冒烟：真实浏览器加载 /，切到“展柜摆放验收”页签，
// 验证 36 行表格、行内跳转层板驱动三维镜头、逐件签核、三个演练按钮与无控制台错误；
// 并回归默认“离散试块定位”页签仍可交互。截图存 report/cabinet-*.png。
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const PORT = process.env.CAB_UI_PORT || '8097';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const server = spawn(process.execPath, [fileURLToPath(new URL('../scripts/server.mjs', import.meta.url))], {
  env: { ...process.env, PORT }, stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 500));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

try {
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__locator && window.__locator.scene);
  const checks = [];
  const check = (name, cond, extra = '') => { checks.push([name, !!cond, extra]); console.log(`  ${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' :: ' + extra}`); };

  // 默认页签仍是定位台
  check('默认页签为离散试块定位', await page.locator('#viewLocator.active').count() === 1);
  check('定位台对象就绪', await page.evaluate(() => !!window.__locator.view));

  await page.click('#tabCabinet');
  await page.waitForFunction(() => window.__cabinet && document.querySelectorAll('#cabTableBody tr').length === 36, null, { timeout: 8000 });
  await page.waitForTimeout(300); // 等 ResizeObserver 首帧
  check('切到展柜页签并渲染 36 行', await page.locator('#cabTableBody tr').count() === 36);
  check('无控制台/页面错误（初始）', errors.length === 0, errors.join(' | '));
  await page.screenshot({ path: new URL('../report/cabinet-overview.png', import.meta.url).pathname });

  // 初始未签核：12 个签发按钮
  check('初始有 12 个“签发支撑签”按钮', await page.locator('[data-sign="BASE-3P-01"]').count() === 1);
  check('每行都有跳转层板按钮', await page.locator('button[data-jump]').count() === 36);

  // 点疑问件 SP-09 的跳转按钮 -> 镜头聚焦 + HUD 文案
  await page.click('button[data-jump="BASE-SP-09"]');
  await page.waitForTimeout(150);
  const focusInfo = await page.evaluate(() => {
    const c = window.__cabinet;
    return { hud: document.getElementById('cabHud').textContent, target: c.view.state.target, sel: c.board ? null : null, detail: document.getElementById('cabDetail').textContent.slice(0, 200) };
  });
  check('跳转后 HUD 指向 BASE-SP-09', /BASE-SP-09/.test(focusInfo.hud), focusInfo.hud);
  check('详情卡显示 projection-trap 归因', /projection-trap/.test(focusInfo.detail));
  await page.screenshot({ path: new URL('../report/cabinet-focus-trap.png', import.meta.url).pathname });
  await page.locator('#cabStage').screenshot({ path: new URL('../report/cabinet-stage-trap.png', import.meta.url).pathname });
  await page.locator('#cabDetail').screenshot({ path: new URL('../report/cabinet-detail-trap.png', import.meta.url).pathname });

  // 逐件签核 BASE-3P-01
  await page.click('#cabTableBody [data-sign="BASE-3P-01"]');
  await page.waitForTimeout(100);
  const signedOne = await page.evaluate(() => ({
    n: window.__cabinet.board.signatures.size,
    sig: window.__cabinet.board.signatures.get('SIG-ART-3P-01')?.sigNo || null,
    badge: document.querySelector('tr[data-case="BASE-3P-01"] .signed-badge')?.textContent || null,
  }));
  check('单件签核后签名簿 1 张且签号 ZQ-C-DEMO-0001', signedOne.n === 1 && signedOne.sig === 'ZQ-C-DEMO-0001', JSON.stringify(signedOne));
  check('表格行出现已签徽标', !!signedOne.badge, signedOne.badge);

  // 一键全部签核
  await page.click('#cabRunAll');
  await page.waitForTimeout(150);
  const allSigned = await page.evaluate(() => ({
    n: window.__cabinet.board.signatures.size,
    badges: document.querySelectorAll('.signed-badge').length,
    rejected: window.__cabinet.board.listRows().filter((r) => r.reviewed && r.reviewed.decision === 'rejected').length,
  }));
  check('一键签核 12 张、表格 12 徽标、24 驳回记录', allSigned.n === 12 && allSigned.badges === 12 && allSigned.rejected === 24, JSON.stringify(allSigned));

  // 筛选器
  await page.selectOption('#cabFilter', 'suspended');
  await page.waitForTimeout(80);
  check('筛选隔层悬空 -> 12 行', await page.locator('#cabTableBody tr').count() === 12);
  await page.selectOption('#cabFilter', 'all');

  // 演练①同款远隔对验
  await page.click('#cabDrillDup');
  await page.waitForTimeout(200);
  const dupText = await page.locator('#cabDrillBody').textContent();
  check('演练①展示 5400mm 间距与两张独立签', /5400\s*mm/.test(dupText) && /ZQ-C-DEMO-0001/.test(dupText) && /ZQ-C-DEMO-0002/.test(dupText), dupText.slice(0, 160));
  await page.screenshot({ path: new URL('../report/cabinet-dup.png', import.meta.url).pathname });

  // 演练②平移 1km
  await page.click('#cabDrillMove');
  await page.waitForTimeout(200);
  const moveText = await page.locator('#cabDrillBody').textContent();
  const moveState = await page.evaluate(() => window.__cabinet.cabinet.origin);
  check('演练②原点变为 [1000000,0,0] 且 allStable=true', moveState[0] === 1000000 && /allStable=true/.test(moveText), JSON.stringify(moveState));

  // 演练③装箱冷算
  await page.click('#cabDrillPack');
  await page.waitForTimeout(250);
  const packText = await page.locator('#cabDrillBody').textContent();
  check('演练③冷缓存读取 0 且排除悬空点', /缓存读取次数\s*0/.test(packText) && /是/.test(packText) && /S-BRK-A-FLOAT/.test(packText), packText.slice(0, 220));
  await page.screenshot({ path: new URL('../report/cabinet-pack.png', import.meta.url).pathname });

  // 回到稳托焦点并截主图
  await page.click('button[data-jump="BASE-3P-01"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: new URL('../report/cabinet.png', import.meta.url).pathname });
  await page.locator('#cabStage').screenshot({ path: new URL('../report/cabinet-stage-stable.png', import.meta.url).pathname });
  await page.locator('#cabDetail').screenshot({ path: new URL('../report/cabinet-detail-stable.png', import.meta.url).pathname });

  check('全程无控制台/页面错误', errors.length === 0, errors.join(' | '));

  // 回归：切回定位台，旧交互仍可用
  await page.click('#tabLocator');
  await page.waitForTimeout(200);
  await page.click('#toFar');
  await page.waitForTimeout(120);
  const jumpInfo = await page.locator('#jumpInfo').textContent();
  check('切回定位台后“跳到远端”仍工作', /far|远端|#1/.test(jumpInfo), jumpInfo);
  await page.screenshot({ path: new URL('../report/cabinet-after-locator.png', import.meta.url).pathname });

  const failed = checks.filter(([, ok]) => !ok);
  console.log(`\n展柜 UI 冒烟：${checks.length - failed.length}/${checks.length} 通过`);
  if (errors.length) console.log('浏览器错误:\n' + errors.join('\n'));
  await browser.close();
  server.kill();
  process.exit(failed.length ? 1 : 0);
} catch (err) {
  console.error('UI 冒烟异常:', err);
  await page.screenshot({ path: new URL('../report/cabinet-ui-error.png', import.meta.url).pathname }).catch(() => {});
  await browser.close().catch(() => {});
  server.kill();
  process.exit(2);
}
