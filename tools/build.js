'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
// function replacer avoids "$" patterns in code being interpreted
let html = rd('src/index.template.html');
const put = (tag, val) => { html = html.split(tag).join('\u0000'); html = html.replace('\u0000', () => val); html = html.split('\u0000').join(tag); };
put('/*__CSS__*/', rd('src/style.css'));
put('/*__LEVELS__*/', rd('src/levels.json').trim());
put('/*__SIM__*/', rd('src/sim.js'));
put('/*__RENDER__*/', rd('src/render.js'));
put('/*__AUDIO__*/', rd('src/audio.js'));
put('/*__GAME__*/', rd('src/game.js'));
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');
