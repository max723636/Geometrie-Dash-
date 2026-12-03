const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const args = process.argv.slice(2);
const out = args[0] || '/tmp/shot.png';
const query = args[1] || '';
const adv = +(args[2] || 0);       // seconds of sim to fast-forward before the screenshot
const w = +(args[3] || 844), h = +(args[4] || 390);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const logs = [];
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text().slice(0, 400)); });
  p.on('pageerror', e => logs.push('PAGEERROR: ' + e.message));
  await p.goto('file:///home/claude/prismrush/dist/index.html' + query);
  await p.waitForTimeout(800);
  if (adv > 0) {
    await p.evaluate((adv) => { const PR = window.PR; for (let i = 0; i < adv * 60; i++) PR.update(1 / 60); }, adv);
  }
  await p.waitForTimeout(700);
  await p.screenshot({ path: out });
  const info = await p.evaluate(() => ({ state: PR.G.state, x: PR.G.st && PR.G.st.x, q: PR.perf.q, W: PR.R.W, H: PR.R.H }));
  console.log(JSON.stringify(info));
  console.log(logs.join('\n') || 'no console errors');
  await b.close();
})().catch(e => { console.log('ERR', e.message.split('\n').slice(0, 12).join('\n')); process.exit(1); });
