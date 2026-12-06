'use strict';
// 像素美术：人物用字符矩阵逐像素画；妖兽、大件用矢量画完后二值化并自动描边
const ART = (() => {
  const OUT = '#1a1418';
  const S = {};
  function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
  function hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function grid(rows, pal) {
    const h = rows.length, w = Math.max(...rows.map(r => r.length));
    const c = cv(w, h), g = c.getContext('2d');
    for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) {
      const col = pal[rows[y][x]];
      if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
    }
    return c;
  }
  function crisp(c, outline = OUT) {
    const g = c.getContext('2d'), w = c.width, h = c.height;
    const d = g.getImageData(0, 0, w, h), p = d.data;
    for (let i = 3; i < p.length; i += 4) p[i] = p[i] > 100 ? 255 : 0;
    if (outline) {
      const a = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) a[i] = p[i * 4 + 3] ? 1 : 0;
      const [r, gg, b] = hex(outline);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (a[i]) continue;
        if ((x > 0 && a[i - 1]) || (x < w - 1 && a[i + 1]) || (y > 0 && a[i - w]) || (y < h - 1 && a[i + w])) {
          p[i * 4] = r; p[i * 4 + 1] = gg; p[i * 4 + 2] = b; p[i * 4 + 3] = 255;
        }
      }
    }
    g.putImageData(d, 0, 0);
    return c;
  }
  function vec(w, h, draw, outline = OUT, rot = 0) {
    const c = cv(w, h), g = c.getContext('2d');
    g.translate(w / 2, h / 2); if (rot) g.rotate(rot);
    draw(g);
    return crisp(c, outline);
  }
  function variant(src, fn) { const c = cv(src.width, src.height), g = c.getContext('2d'); fn(g, src); return c; }
  const flip = src => variant(src, (g, s) => { g.translate(s.width, 0); g.scale(-1, 1); g.drawImage(s, 0, 0); });
  const tint = (src, col) => variant(src, (g, s) => { g.drawImage(s, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, s.width, s.height); });
  function add(name, c) { const w = tint(c, '#fff6e8'); S[name] = { c, f: flip(c), w, wf: flip(w), W: c.width, H: c.height }; }
  function ell(g, x, y, rx, ry, col, rot = 0) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); }

  // ---------- 人物 ----------
  const MALE = [
    '....kcck....', '...kcccck...', '..kkhhhhkk..', '.khhhhhhhhk.', '.khhhsssssk.', '.khhsssesSk.', '.khhssssssk.', '..kkssSSkk..',
    '..kgwwwwgk..', '.kgglwwlggk.', 'kgglgwwglggk', 'ksglggggglsk', '.kkbbbbbbkk.', '..kggggggk..', '..kggkkggk..', '..kkk..kkk..'];
  const MALE_B = ['..kggggggk..', '...kgkkgk...', '...kk..kk...'];
  const LI = MALE.slice(); LI[6] = '.khhsBBBBsk.'; LI[7] = '..kkBBBBBk..'; LI[8] = '..kgBBBBgk..';
  const FEMALE = [
    '....kkkk....', '...khhhhko..', '..khhhhhhko.', '.khhhhhhhhk.', '.khhhsssssk.', '.khhsssesSk.', '.khhssssssk.', '.khhkssSSk..',
    '.khkgwwwwgk.', '.khgglwwlgk.', '.khgglwwlggk', '..ksgggggsk.', '..kgbbbbbbk.', '..kgggggggk.', '.kglggggglgk', '.kkkkkkkkkkk'];
  const FEMALE_B = ['..kgggggggk.', '..kglggglgk.', '..kkkkkkkkk.'];
  const base = { k: OUT, s: '#f0c9a0', S: '#c99670', e: OUT };
  const PAL = {
    han: { ...base, c: '#2b2233', h: '#2b2233', g: '#5f7d5b', l: '#86a37f', w: '#e9e2d0', b: '#34452f' },
    li: { ...base, c: '#e8b84a', h: '#e8e4dc', B: '#f4f0e8', g: '#c98a2c', l: '#e6aa4c', w: '#f4e8c8', b: '#6a3a10' },
    feng: { ...base, c: '#5a3a1a', h: '#2b2233', g: '#8a6a2c', l: '#b8913f', w: '#e8dcc0', b: '#4a3614' },
    tianque: { ...base, c: '#2b2233', h: '#2b2233', g: '#7a3b2e', l: '#a3584a', w: '#e0c8b8', b: '#3a1c18' },
    jujian: { ...base, c: '#6a7a9a', h: '#2b2233', g: '#4b5a7a', l: '#6f82a6', w: '#d8dce8', b: '#263046' },
    lsdu: { ...base, s: '#c8d0a0', S: '#9aa880', c: '#2b2233', h: '#2b2233', g: '#3f6e4a', l: '#5f9466', w: '#c8d8b0', b: '#24402a' },
    lsjian: { ...base, c: '#2b2233', h: '#2b2233', g: '#2f5e4a', l: '#4f8a6e', w: '#d8e8d8', b: '#1a3026' },
    nangong: { ...base, h: '#1e1a2a', o: '#e8b84a', g: '#e8eef2', l: '#ffffff', w: '#9fc3e0', b: '#5b86b8' },
    yanyue: { ...base, h: '#2a2030', o: '#c8323c', g: '#d8c8e8', l: '#f0e8f8', w: '#a888c8', b: '#6a4a92' },
  };
  function person(name, rows, rowsB, pal) {
    add(name, grid(rows, pal));
    const b = rows.slice(); b.splice(rows.length - 3, 3, ...rowsB);
    add(name + '2', grid(b, pal));
  }

  // ---------- 小物件矩阵 ----------
  const SMALL = {
    gem1: [['.A.', 'Aad', 'add', '.d.'], { a: '#4fd08a', A: '#b8f8d0', d: '#24804a' }],
    gem2: [['.Aa.', 'Aaad', 'aadd', '.add', '..d.'], { a: '#4a9ae8', A: '#b8dcff', d: '#245a9a' }],
    gem3: [['..A..', '.Aaa.', 'Aaaad', '.aadd', '..ad.', '..d..'], { a: '#b060e8', A: '#e8c0ff', d: '#6a2a9a' }],
    bag: [['..kyk..', '.kbbbk.', 'kbbbbbk', 'kbBbbbk', 'kbbbBbk', 'kbbbbbk', '.kkkkk.'], { k: OUT, y: '#e8c040', b: '#8a5a2a', B: '#c08a4a' }],
    bigbag: [['...kyyk...', '..kbbbbk..', '.kbbbbbbk.', 'kbbBbbbbbk', 'kbbbbyybbk', 'kbbbyYybbk', 'kbbbbyybbk', 'kbBbbbbbbk', '.kbbbbbbk.', '..kkkkkk..'], { k: OUT, y: '#e8c040', Y: '#fff2a0', b: '#7a4a22', B: '#b07a3a' }],
    rare: [['...y...', '..yYy..', '.yYrYy.', '..yYy..', '...g...', '.g.g.g.', '..ggg..', '...g...', '..kkk..'], { k: '#3a2418', y: '#f0d040', Y: '#fff6b0', r: '#e04040', g: '#3a9a3a' }],
    herb: [['.l.l.', 'lglgl', '.ggg.', '..g..', '.kkk.'], { k: '#3a2418', l: '#9ae07a', g: '#3a8a3a' }],
    boots: [['.kk.....', 'kbbk....', 'kbbk....', 'kbbbkkk.', 'kbbbbbbk', 'kBBBBBBk', '.kkkkkk.'], { k: OUT, b: '#eef0f8', B: '#9ab0d8' }],
    pill: [['.kkk.', 'krRrk', 'kRrrk', 'krrrk', '.kkk.'], { k: OUT, r: '#e04050', R: '#ffb0b8' }],
    heart: [['.p.p.', 'pPppp', 'ppppp', '.ppp.', '..p..'], { p: '#ff6aa0', P: '#ffd0e4' }],
    knife: [['..kkkk.', 'kbyyyYk', '..kkkk.'], { k: OUT, b: '#8a5a2a', y: '#e8c040', Y: '#fff6c0' }],
    sword: [['.kkkkkk..', 'kgwwwwwWk', '.kkkkkk..'], { k: OUT, g: '#3a6a4a', w: '#c8d4dc', W: '#ffffff' }],
    fireball: [['..oo..', '.oyyo.', 'oyYYyo', 'oyYYyo', '.oyyo.', '..oo..'], { o: '#e0602a', y: '#f0c040', Y: '#fff6c0' }],
    seed: [['.bbb.', 'bBwBb', 'bwWwb', 'bBwBb', '.bbb.'], { b: '#3a6ae0', B: '#7aa0ff', w: '#c0d8ff', W: '#ffffff' }],
    bead: [['.kkk.', 'kdddk', 'kdDdk', 'kdddk', '.kkk.'], { k: OUT, d: '#2a2a3a', D: '#7a7a9a' }],
    brick: [['kkkkkkkkkkkkkkkk', 'kWWWWWWWWWWWWWYk', 'kWYYYYYYYYYYYYyk', 'kYYYYYrrYYYYYYyk', 'kYYYYrYYrYYYYYyk', 'kYYYYYrrYYYYYYyk', 'kYYYYYYYYYYYYyyk', 'kyyyyyyyyyyyyyyk', 'kkkkkkkkkkkkkkkk'],
      { k: OUT, W: '#fff0b0', Y: '#e8b840', y: '#a87a20', r: '#c0302a' }],
    shield: [['.kkkkkk.', 'kssssssk', 'ksSSSSsk', 'ksSkkSsk', 'ksSkkSsk', 'ksSSSSsk', 'kssssssk', '.kssssk.', '..kssk..', '...kk...'], { k: OUT, s: '#4a4a5a', S: '#8a8a9e' }],
    ring: [['..ooooo..', '.oYYYYYo.', 'oYo...oYo', 'oY.....Yo', 'oY.....Yo', 'oY.....Yo', 'oYo...oYo', '.oYYYYYo.', '..ooooo..'], { o: '#e0402a', Y: '#ffb040' }],
    venom: [['.ggg.', 'gGGGg', 'gGWGg', 'gGGGg', '.ggg.'], { g: '#3a1a4a', G: '#8a4ab0', W: '#e0c0ff' }],
    fogball: [['.ggg.', 'gGGGg', 'gGgGg', 'gGGGg', '.ggg.'], { g: '#3a7a2a', G: '#9ae07a' }],
    needle: [['.kkkk.', 'kgggGW', '.kkkk.'], { k: OUT, g: '#4aa03a', G: '#9ae07a', W: '#e0ffb8' }],
    ice: [['..kkk..', 'kbbWWWk', '..kkk..'], { k: '#2a5a8a', b: '#8ac8f0', W: '#f0faff' }],
    wfire: [['.oo.', 'oYyo', 'oyYo', '.oo.'], { o: '#e0602a', y: '#f0a040', Y: '#fff0a0' }],
    talisman: [['kkkk', 'kyyk', 'kyrk', 'kryk', 'kyyk', 'kkkk'], { k: OUT, y: '#f0d870', r: '#c0302a' }],
    fknife: [['.kkk..', 'kwwwWk', '.kkk..'], { k: OUT, w: '#b8c0c8', W: '#ffffff' }],
    pennant: [['k......', 'kgg....', 'kgGgg..', 'kgGGGgg', 'kggg...', 'k......'], { k: OUT, g: '#2a8a6a', G: '#6ae0b0' }],
    qi: [['..wW', '.wWW', 'wWWW', '.wWW', '..wW'], { w: '#9ad8ff', W: '#ffffff' }],
    rubble: [['....kkk.....kk...', '..kkrrrkk..krrk..', '.krrRrrrrkkrRrrk.', 'krrrrrRrrrrrrrrrk', 'kkkkkkkkkkkkkkkkk'], { k: OUT, r: '#5a4a48', R: '#8a7a74' }],
    bones: [['w.....w', '.wwwww.', 'w.....w'], { w: '#d8d0c0' }],
  };
  const DIGITS = [
    ['xxx', 'x.x', 'x.x', 'x.x', 'xxx'], ['.x.', 'xx.', '.x.', '.x.', 'xxx'], ['xxx', '..x', 'xxx', 'x..', 'xxx'], ['xxx', '..x', 'xxx', '..x', 'xxx'], ['x.x', 'x.x', 'xxx', '..x', '..x'],
    ['xxx', 'x..', 'xxx', '..x', 'xxx'], ['xxx', 'x..', 'xxx', 'x.x', 'xxx'], ['xxx', '..x', '..x', '..x', '..x'], ['xxx', 'x.x', 'xxx', 'x.x', 'xxx'], ['xxx', 'x.x', 'xxx', '..x', 'xxx']];

  // ---------- 妖兽（矢量 → 像素） ----------
  function wolf(g, f) {
    g.strokeStyle = '#5a2418'; g.lineWidth = 1.2;
    const lg = f ? [[-4, 1.5], [-1, -1], [2, 1.5], [4, -1]] : [[-4, -1], [-1, 1.5], [2, -1], [4, 1.5]];
    for (const [x, o] of lg) { g.beginPath(); g.moveTo(x, 1); g.lineTo(x + o * .4, 4.5); g.stroke(); }
    ell(g, 0, 0, 5.2, 2.6, '#8a3a2a');
    ell(g, -.5, -1, 3.6, 1.2, '#a8503a');
    g.fillStyle = '#c84a2a'; g.beginPath(); g.moveTo(1, -2.5); g.lineTo(3, -4.2); g.lineTo(4, -1); g.fill();
    ell(g, 4.6, -1.4, 2.3, 2, '#8a3a2a');
    g.fillStyle = '#8a3a2a'; g.fillRect(5.5, -1.4, 2.4, 1.6);
    g.beginPath(); g.moveTo(3.6, -3); g.lineTo(4.2, -5.4); g.lineTo(5.4, -3); g.fill();
    g.strokeStyle = '#8a3a2a'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(-5, -.5); g.quadraticCurveTo(-7.5, -1.5, -7.5, -4); g.stroke();
    g.fillStyle = '#ffe060'; g.fillRect(5, -2.2, 1, 1);
  }
  function toad(g, f) {
    const sq = f ? 1.15 : 1;
    ell(g, 0, .6, 4.4 * sq, 3 / sq, '#5a90b8');
    ell(g, 0, 1.6, 3 * sq, 1.4 / sq, '#d8eef8');
    ell(g, -1.8, -2.1 / sq, 1.3, 1.2, '#5a90b8'); ell(g, 1.8, -2.1 / sq, 1.3, 1.2, '#5a90b8');
    g.fillStyle = '#e8f8ff'; g.fillRect(-2, -1, 1, 2); g.fillRect(1, -2, 1, 2); g.fillRect(2, 0, 1, 1);
    g.fillStyle = '#bfe8ff'; g.fillRect(-2, -3, 1, 1); g.fillRect(2, -3, 1, 1);
  }
  function rat(g, f) {
    g.strokeStyle = '#5a1810'; g.lineWidth = 1;
    for (const [x, o] of f ? [[-2, 1], [2, -1]] : [[-2, -1], [2, 1]]) { g.beginPath(); g.moveTo(x, 1); g.lineTo(x + o, 3.5); g.stroke(); }
    ell(g, 0, 0, 3.6, 2.2, '#a8301e');
    ell(g, 3, -.4, 1.8, 1.5, '#a8301e');
    g.fillStyle = '#ffe060'; g.fillRect(3, -1, 1, 1);
    g.strokeStyle = '#a8301e'; g.beginPath(); g.moveTo(-3.4, 0); g.quadraticCurveTo(-5.5, -1, -5.5, -3); g.stroke();
    g.fillStyle = '#ffa030'; g.fillRect(-1, -3 - f, 1, 2); g.fillRect(1, -3, 1, 1); g.fillRect(-6, -4 - f, 1, 1);
  }
  function centi(g, f) {
    g.strokeStyle = '#8a2a22'; g.lineWidth = .9;
    for (let x = -8; x <= 6; x += 2) { const o = ((x / 2 + f) & 1) ? 1 : -1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + o * .6, 3.2); g.moveTo(x, 0); g.lineTo(x - o * .6, -3); g.stroke(); }
    for (let x = -8; x <= 6; x += 2.5) ell(g, x, 0, 1.6, 1.8, '#221a20');
    g.fillStyle = '#4a3a44'; for (let x = -8; x <= 6; x += 2.5) g.fillRect(x - .5, -1.5, 1, 1);
    ell(g, 8.5, 0, 2, 1.8, '#2a1a1e');
    g.strokeStyle = '#6a4a40'; g.beginPath(); g.moveTo(10, -1); g.lineTo(13, -3.5); g.moveTo(10, 1); g.lineTo(13, 3.5); g.stroke();
    g.fillStyle = '#e04030'; g.fillRect(9, -1, 1, 1);
  }
  function beast(g, f) {
    g.fillStyle = '#4a3a30';
    const lg = f ? [-6, -2, 3, 6] : [-5, -1, 2, 7];
    for (const x of lg) g.fillRect(x - 1, 2, 2.4, 4.5);
    ell(g, 0, 0, 8.5, 4.6, '#6a5a4a');
    g.fillStyle = '#8a8478';
    g.beginPath(); g.moveTo(-7, -2); g.lineTo(-4, -7); g.lineTo(-1, -3.5); g.lineTo(2, -7.5); g.lineTo(5, -3); g.lineTo(2, -1); g.closePath(); g.fill();
    g.fillStyle = '#a8a294'; g.fillRect(-4, -6, 1, 1); g.fillRect(2, -6, 1, 1);
    ell(g, 7.5, 0, 3.6, 3, '#5a4a3c');
    g.fillStyle = '#e8dcc0'; g.beginPath(); g.moveTo(9.5, -1.5); g.lineTo(13, -3.5); g.lineTo(10.4, .5); g.fill();
    g.fillStyle = '#ff5030'; g.fillRect(8, -1, 1, 1);
  }
  function jiaoHead(g, ph) {
    const body = ph ? '#221a3a' : '#22363a', belly = ph ? '#5a4a8a' : '#5a7a6a', hi = ph ? '#6a4aa0' : '#3e6a64';
    ell(g, -1, 0, 6.5, 4.6, body);
    ell(g, 4, 0, 4.4, 3.2, body);
    ell(g, 3.6, 1.6, 3.6, 1.2, belly);
    g.fillStyle = hi; g.fillRect(-4, -3, 2, 1); g.fillRect(0, -3, 2, 1);
    g.fillStyle = '#c8b89a';
    g.beginPath(); g.moveTo(-2, -3.5); g.lineTo(-7, -7.5); g.lineTo(-1, -4.6); g.fill();
    g.beginPath(); g.moveTo(1, -3.8); g.lineTo(-2, -8.2); g.lineTo(2.6, -4.2); g.fill();
    g.fillStyle = ph ? '#ff4060' : '#e8d040'; g.fillRect(2, -2, 2, 1);
    g.strokeStyle = '#c8b89a'; g.lineWidth = .8; g.beginPath(); g.moveTo(7.5, 1); g.quadraticCurveTo(9.5, 4, 7, 6); g.stroke();
    g.fillStyle = '#f4f0e8'; g.fillRect(6, 1, 1, 1); g.fillRect(8, 1, 1, 1);
  }
  function jiaoSeg(g, ph, r) {
    ell(g, 0, 0, r, r, ph ? '#221a3a' : '#22363a');
    g.fillStyle = ph ? '#6a4aa0' : '#3e6a64';
    g.fillRect(-r * .5, -r * .6, 2, 1); g.fillRect(r * .1, -r * .2, 2, 1); g.fillRect(-r * .3, r * .3, 2, 1);
    g.fillStyle = ph ? '#5a4a8a' : '#5a7a6a'; g.fillRect(-1, -r + 1, 2, 1.5);
  }
  function dragon(g) {
    const pts = [];
    for (let x = -66; x <= 46; x += 3) pts.push([x, Math.sin((x + 66) / 17) * 9, 3 + (x + 66) / 112 * 6]);
    for (const [x, y, r] of pts) ell(g, x, y, r, r, '#e8b84a');
    for (const [x, y, r] of pts) ell(g, x, y + r * .45, r * .7, r * .35, '#fff0b0');
    g.fillStyle = '#a87a22';
    for (const [x, y, r] of pts) if ((x + 66) % 6 === 0) g.fillRect(x - 1, y - r * .6, 2, 1);
    g.fillStyle = '#e8b84a';
    for (let x = -60; x < 40; x += 9) { const y = Math.sin((x + 66) / 17) * 9 - (3 + (x + 66) / 112 * 6); g.beginPath(); g.moveTo(x - 2, y + 1); g.lineTo(x, y - 3); g.lineTo(x + 2, y + 1); g.fill(); }
    const hx = 54, hy = Math.sin((46 + 66) / 17) * 9 - 2;
    ell(g, hx, hy, 9, 6.5, '#e8b84a');
    ell(g, hx + 7, hy + 2, 5.5, 3.5, '#f0c860');
    ell(g, hx + 6, hy + 4.5, 5, 1.6, '#fff0b0');
    g.fillStyle = '#c89a3a';
    g.beginPath(); g.moveTo(hx - 3, hy - 5); g.lineTo(hx - 11, hy - 14); g.lineTo(hx - 1, hy - 6); g.fill();
    g.beginPath(); g.moveTo(hx + 1, hy - 6); g.lineTo(hx - 4, hy - 16); g.lineTo(hx + 4, hy - 6); g.fill();
    g.strokeStyle = '#e8b84a'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(hx + 11, hy + 1); g.quadraticCurveTo(hx + 18, hy - 2, hx + 20, hy + 6); g.stroke();
    g.beginPath(); g.moveTo(hx + 10, hy + 4); g.quadraticCurveTo(hx + 15, hy + 10, hx + 11, hy + 14); g.stroke();
    g.fillStyle = '#c0302a'; g.fillRect(hx + 2, hy - 2, 2, 2);
    g.fillStyle = '#ffffff'; g.fillRect(hx + 10, hy + 3, 1, 2);
    for (const fx of [-40, 10]) { const y = Math.sin((fx + 66) / 17) * 9; g.fillStyle = '#c89a3a'; g.fillRect(fx - 1, y + 4, 2, 5); g.fillRect(fx - 2, y + 8, 4, 1); }
  }
  function tree(g) {
    g.fillStyle = '#3a2420'; g.fillRect(-1.5, 0, 3, 13);
    g.strokeStyle = '#3a2420'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, 4); g.lineTo(-5, -1); g.moveTo(0, 2); g.lineTo(5, -3); g.stroke();
    ell(g, -4, -4, 5, 4, '#6a1c28'); ell(g, 4, -6, 5.5, 4.5, '#7a2030'); ell(g, 0, -9, 6, 4.5, '#8a2834');
    g.fillStyle = '#b03a44'; g.fillRect(-2, -11, 2, 1); g.fillRect(3, -8, 2, 1); g.fillRect(-5, -6, 2, 1);
  }
  function rock(g) {
    g.fillStyle = '#6a5a58';
    g.beginPath(); g.moveTo(-7, 4); g.lineTo(-5, -2); g.lineTo(0, -4); g.lineTo(5, -2); g.lineTo(7, 4); g.closePath(); g.fill();
    g.fillStyle = '#8a7a76'; g.beginPath(); g.moveTo(-4, -1); g.lineTo(0, -3); g.lineTo(2, 0); g.lineTo(-2, 1); g.fill();
  }
  function lair(g) {
    ell(g, 0, 2, 22, 13, '#4a3a38');
    for (const [x, y, r] of [[-17, 4, 6], [17, 5, 6], [-11, -7, 6], [10, -8, 6], [0, -11, 6]]) ell(g, x, y, r, r * .8, '#6a5a56');
    ell(g, 0, 4, 13, 9, '#120a0e');
    ell(g, 0, 6, 9, 5, '#2a0a14');
    g.fillStyle = '#8a7a74'; g.fillRect(-12, -9, 3, 1); g.fillRect(8, -10, 3, 1);
  }
  function shadow(w) {
    const h = Math.max(2, Math.round(w * .35)), c = cv(w, h), g = c.getContext('2d');
    g.fillStyle = 'rgba(20,8,10,.32)';
    for (let y = 0; y < h; y++) { const t = (y + .5) / h * 2 - 1, half = Math.round(w / 2 * Math.sqrt(1 - t * t)); g.fillRect(Math.round(w / 2) - half, y, half * 2, 1); }
    return c;
  }
  function seeded(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
  function tile(base, dark, light, tuft, seed) {
    const c = cv(64, 64), g = c.getContext('2d'), r = seeded(seed);
    g.fillStyle = base; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 160; i++) { g.fillStyle = r() < .5 ? dark : light; g.fillRect((r() * 64) | 0, (r() * 64) | 0, 1, 1); }
    for (let i = 0; i < 7; i++) { const x = (r() * 60) | 0, y = (r() * 60 + 3) | 0; g.fillStyle = tuft; g.fillRect(x, y - 2, 1, 3); g.fillRect(x + 2, y - 3, 1, 4); g.fillRect(x + 4, y - 1, 1, 2); }
    for (let i = 0; i < 4; i++) { const x = (r() * 60) | 0, y = (r() * 60) | 0; g.fillStyle = dark; g.fillRect(x, y, 3, 2); g.fillStyle = light; g.fillRect(x, y, 2, 1); }
    return c;
  }
  function fog(seed) {
    const c = cv(32, 32), g = c.getContext('2d'), r = seeded(seed);
    g.fillStyle = 'rgba(60,110,50,.55)'; g.fillRect(0, 0, 32, 32);
    for (let i = 0; i < 120; i++) { g.fillStyle = r() < .5 ? 'rgba(130,190,90,.5)' : 'rgba(100,50,130,.45)'; g.fillRect((r() * 32) | 0, (r() * 32) | 0, 2, 1); }
    return c;
  }
  function arenaFloor(R) {
    const D = R * 2 + 24, c = cv(D, D), g = c.getContext('2d'), r = seeded(42), m = D / 2;
    const img = g.createImageData(D, D), p = img.data;
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
      const d = Math.hypot(x - m, y - m), i = (y * D + x) * 4;
      if (d > R + 10) continue;
      let col;
      if (d > R) col = r() < .5 ? [58, 44, 46] : [74, 58, 58];
      else if (d < 22) col = d < 18 ? (r() < .15 ? [40, 70, 80] : [22, 38, 46]) : [50, 70, 70];
      else { const n = r(); col = n < .08 ? [70, 56, 60] : n < .16 ? [44, 34, 40] : [56, 44, 50]; }
      p[i] = col[0]; p[i + 1] = col[1]; p[i + 2] = col[2]; p[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.fillStyle = '#2e2228';
    for (let k = 0; k < 14; k++) { let x = m + (r() - .5) * R * 1.4, y = m + (r() - .5) * R * 1.4; for (let s = 0; s < 8; s++) { x += (r() - .5) * 4; y += (r() - .5) * 4; g.fillRect(x | 0, y | 0, 1, 1); } }
    return c;
  }
  function portrait(name) {
    const src = S[name].c, c = cv(src.width * 4, 10 * 4), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0, src.width, 10, 0, 0, src.width * 4, 40);
    return c;
  }

  function build() {
    person('han', MALE, MALE_B, PAL.han);
    person('li', LI, MALE_B, PAL.li);
    person('feng', MALE, MALE_B, PAL.feng);
    person('tianque', MALE, MALE_B, PAL.tianque);
    person('jujian', MALE, MALE_B, PAL.jujian);
    person('lsdu', MALE, MALE_B, PAL.lsdu);
    person('lsjian', MALE, MALE_B, PAL.lsjian);
    person('nangong', FEMALE, FEMALE_B, PAL.nangong);
    person('yanyue', FEMALE, FEMALE_B, PAL.yanyue);
    for (const k in SMALL) add(k, grid(SMALL[k][0], SMALL[k][1]));
    DIGITS.forEach((d, i) => { add('d' + i, crisp(grid(['.....', ...d.map(r => '.' + r + '.'), '.....'], { x: '#ffffff' }))); add('c' + i, crisp(grid(['.....', ...d.map(r => '.' + r + '.'), '.....'], { x: '#ffd040' }))); });
    for (const f of [0, 1]) {
      add('wolf' + f, vec(18, 13, g => wolf(g, f)));
      add('toad' + f, vec(13, 11, g => toad(g, f)));
      add('rat' + f, vec(14, 10, g => rat(g, f)));
      add('centi' + f, vec(28, 10, g => centi(g, f)));
      add('beast' + f, vec(30, 20, g => beast(g, f)));
      add('beastS' + f, tint(S['beast' + f].c, '#8a8a90'));
    }
    for (const ph of [0, 1]) {
      for (let k = 0; k < 16; k++) add(`jh${ph}_${k}`, vec(22, 22, g => jiaoHead(g, ph), OUT, k / 16 * Math.PI * 2));
      add(`js${ph}`, vec(15, 15, g => jiaoSeg(g, ph, 5.6)));
      add(`jt${ph}`, vec(11, 11, g => jiaoSeg(g, ph, 3.6)));
    }
    add('jshed', tint(S.js0.c, '#9a9aa4')); add('jshedh', tint(S.jh0_0.c, '#9a9aa4'));
    add('dragon', vec(154, 44, dragon));
    add('tree', vec(22, 28, tree));
    add('rock', vec(17, 11, rock));
    add('lair', vec(50, 32, lair));
    add('giant', crisp(grid([
      '..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk....', '.kbbkwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwkk..', 'kbbbkWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWkk', '.kbbkwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwkk..', '..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk....'],
      { k: '#2a2a2a', b: '#5a5a5a', w: '#9a9aa0', W: '#d8d8e0' }), null));
    for (const w of [5, 7, 10, 14, 20, 28]) S['sh' + w] = { c: shadow(w), W: w, H: Math.max(2, Math.round(w * .35)) };
    S.tile0 = { c: tile('#6e3b34', '#5a2e28', '#84493f', '#a03a34', 7) };
    S.tile1 = { c: tile('#5e3a36', '#4a2c2a', '#74504a', '#7a4a40', 11) };
    S.tile2 = { c: tile('#4a2e3a', '#3a222e', '#5e3c4a', '#6a3a5a', 13) };
    S.fog = { c: fog(5) };
    S.arena = { c: arenaFloor(128) };
    for (const n of ['han', 'li', 'nangong', 'feng']) S['p_' + n] = { c: portrait(n) };
  }
  return { S, build };
})();
