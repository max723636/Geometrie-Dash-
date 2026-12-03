const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.goto('file:///home/claude/prismrush/dist/index.html');
  await p.waitForTimeout(600);
  const st = () => p.evaluate(() => ({ state: PR.G.state, x: +PR.G.st.x.toFixed(1), attempt: PR.G.attempt, held: PR.G.hold, mode: PR.G.st.mode }));
  await p.tap('#title'); await p.waitForTimeout(500);
  await p.screenshot({ path: '/tmp/ui_menu.png' });
  await p.tap('#bplay'); await p.waitForTimeout(500);
  await p.screenshot({ path: '/tmp/ui_select.png' });
  await p.tap('#pracToggle');
  await p.tap('.card:nth-child(1) .go'); await p.waitForTimeout(400);
  console.log('after start', JSON.stringify(await st()));
  // let it run without input -> should die on first spike, then auto-restart
  await p.evaluate(() => { for (let i = 0; i < 60 * 12; i++) PR.update(1 / 60); });
  console.log('after 12s no input', JSON.stringify(await st()));
  // human-like tap: pointer events on UI
  await p.mouse.move(400, 200); await p.touchscreen.tap(400, 200);
  await p.waitForTimeout(100);
  console.log('after tap', JSON.stringify(await p.evaluate(() => ({ held: PR.G.st.h, vy: PR.G.st.vy, y: PR.G.st.y, grounded: PR.G.st.grounded }))));
  await p.tap('#bpause'); await p.waitForTimeout(300);
  console.log('paused', JSON.stringify(await st()));
  await p.screenshot({ path: '/tmp/ui_pause.png' });
  await p.tap('#presume'); await p.waitForTimeout(300);
  console.log('resumed', JSON.stringify(await st()));
  await p.tap('#bpause'); await p.tap('#pmenu'); await p.waitForTimeout(500);
  console.log('menu again', JSON.stringify(await st()));
  await p.tap('#bset'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/ui_set.png' });
  await p.tap('#sQ .seg:nth-child(2)'); await p.waitForTimeout(300);
  console.log('quality low ->', JSON.stringify(await p.evaluate(() => ({ q: PR.perf.q, W: PR.R.W, H: PR.R.H }))));
  await p.tap('#stBack'); await p.tap('#bskins'); await p.waitForTimeout(200); await p.screenshot({ path: '/tmp/ui_skins.png' });
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400);
  console.log('portrait overlay visible:', await p.evaluate(() => !document.getElementById('rotate').classList.contains('hide')));
  console.log(errs.length ? 'ERRORS: ' + errs.join(' | ') : 'no page errors');
  await b.close();
})().catch(e => { console.log('ERR', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
