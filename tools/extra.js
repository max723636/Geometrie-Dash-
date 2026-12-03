const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 844, height: 390 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.goto('file:///home/claude/prismrush/dist/index.html'); await p.waitForTimeout(500);
  // practice / checkpoint respawn
  const r = await p.evaluate(() => {
    PR.autoplay(1, true); for (let i = 0; i < 60 * 25; i++) PR.update(1 / 60);
    const cp = PR.G.cp ? PR.G.cp.x : null; PR.G.bot = null; PR.G.test = null;
    let respawnX = null, n = 0, sawDead = false;
    while (n < 60 * 20) { PR.update(1 / 60); n++; if (PR.G.state === 'dead') sawDead = true; if (sawDead && PR.G.state === 'play') { respawnX = PR.G.st.x; break; } }
    return { cp, respawnX, sawDead };
  });
  console.log('practice:', JSON.stringify(r));
  // ultra (MSAA) and low
  await p.evaluate(() => { PR.autoplay(2); for (let i = 0; i < 60 * 33; i++) PR.update(1 / 60); });
  for (const q of ['ultra', 'low']) {
    await p.evaluate((q) => { PR.save.set.quality = q; PR.applyPerf(); }, q); await p.waitForTimeout(900);
    await p.screenshot({ path: '/tmp/q_' + q + '.png' });
    console.log(q, JSON.stringify(await p.evaluate(() => ({ q: PR.perf.q, msaa: PR.R.msaaT ? 1 : 0, W: PR.R.W, gl: PR.R.gl.getError() }))));
  }
  console.log(errs.length ? 'ERRORS: ' + errs.join(' | ') : 'no page errors');
  await b.close();
})().catch(e => { console.log('ERR', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
