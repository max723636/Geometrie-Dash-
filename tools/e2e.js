const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 640, height: 300 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.goto('file:///home/claude/prismrush/dist/index.html');
  await p.waitForTimeout(500);
  const res = await p.evaluate(() => {
    const out = [];
    for (let i = 0; i < 5; i++) {
      const t = PR.autoplay(i); let n = 0;
      while (PR.G.state === 'play' && n < 60 * 140) { PR.update(1 / 60); n++; }
      out.push({ level: i, state: PR.G.state, won: t.won, deaths: t.deaths, seconds: +(n / 60).toFixed(1), pct: Math.round(PR.G.st.x / PR.Sim.prepareLevel(JSON.parse(JSON.stringify(window.PR_LEVELS[i]))).length * 100) });
    }
    return out;
  });
  console.log(JSON.stringify(res, null, 1));
  console.log(errs.length ? 'ERRORS: ' + errs.join(' | ') : 'no page errors');
  await b.close();
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
