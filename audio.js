'use strict';
// 音效用 Web Audio 现场合成；配乐优先放 music/ 下的曲子（跑图 roam、Boss 战 boss，循环、交叉淡入），加载不到就退回现场合成的五声音阶拨弦
const Sound = (() => {
  let ctx = null, master, music, musicLP, musicGain, sfx, noiseBuf;
  let enabled = localStorage.getItem('xsjd-sound') !== 'off';
  const last = {};
  let timer = null, nextTime = 0, step = 0, intensity = 0, drone = null;

  function ensure() {
    if (ctx) return ctx;
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    try { ctx = new A(); } catch { return null; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = enabled ? .9 : 0; master.connect(comp);
    musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 16000; musicLP.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 1; musicGain.connect(musicLP);
    music = ctx.createGain(); music.gain.value = .5; music.connect(musicGain);
    sfx = ctx.createGain(); sfx.gain.value = .7; sfx.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  const ok = () => ctx && ctx.state === 'running' && enabled;
  function gate(name, ms) {
    const n = performance.now();
    if (n - (last[name] || 0) < ms) return false;
    last[name] = n; return true;
  }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
  }
  function tone(type, f0, f1, t, a, d, peak, dest = sfx) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    env(g, t, a, peak, d);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + a + d + .05);
  }
  function noise(t, dur, peak, type, freq, q = 1, freqEnd = 0, dest = sfx) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain(); env(g, t, .004, peak, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * .5); s.stop(t + dur + .05);
  }
  const now = () => ctx.currentTime;
  function play(name, ms, fn) { if (ok() && gate(name, ms)) fn(now()); }

  // ---------- 音效 ----------
  const PENTA = [0, 2, 4, 7, 9];
  function pickup(n) {
    play('pick', 26, t => {
      const k = Math.min(n, 14), m = 74 + PENTA[k % 5] + 12 * Math.floor(k / 5);
      tone('square', hz(m), 0, t, .002, .07, .035);
      tone('sine', hz(m + 12), 0, t, .002, .09, .05);
    });
  }
  // 双层命中音：低频肉感 + 高频脆响
  function hit(heavy) {
    play(heavy ? 'hitH' : 'hit', heavy ? 60 : 45, t => {
      tone('sine', heavy ? 120 : 180, heavy ? 50 : 90, t, .002, heavy ? .14 : .06, heavy ? .3 : .09);
      noise(t, .03, heavy ? .12 : .06, 'highpass', heavy ? 3000 : 4200);
    });
  }
  const kill = () => play('kill', 55, t => { noise(t, .05, .07, 'bandpass', 900, 3); tone('square', 260, 120, t, .002, .05, .025); });
  const slash = () => play('slash', 80, t => noise(t, .1, .1, 'bandpass', 1800, 1.2, 5000));
  const knife = () => play('knife', 90, t => tone('triangle', 1400, 2200, t, .002, .05, .03));
  const sword = () => play('sword', 90, t => noise(t, .12, .06, 'bandpass', 2600, 1.4, 6500));
  const fire = () => play('fire', 90, t => { noise(t, .14, .07, 'lowpass', 1800, 1, 500); });
  const thread = () => play('thread', 90, t => { tone('sine', 3200, 2400, t, .001, .12, .03); noise(t, .06, .04, 'highpass', 7000); });
  const shield = () => play('shield', 160, t => tone('square', 320, 300, t, .002, .05, .02));
  const flag = () => play('flag', 120, t => noise(t, .25, .09, 'bandpass', 700, 1.2, 2400));
  const ring = () => play('ring', 200, t => { tone('triangle', 880, 1320, t, .004, .18, .04); noise(t, .2, .04, 'bandpass', 3000, 2); });
  function brickPre() {
    if (!ctx) return;
    const t = now(), gg = musicGain.gain;
    gg.cancelScheduledValues(t); gg.setValueAtTime(gg.value, t); gg.linearRampToValueAtTime(.25, t + .08);
    gg.setValueAtTime(.25, t + .42); gg.linearRampToValueAtTime(1, t + 1.2);
    if (ok()) tone('sine', 1600, 300, t, .01, .42, .05);
  }
  const brickHit = () => play('brick', 120, t => {
    tone('sine', 90, 34, t, .003, .5, .5); noise(t, .5, .35, 'lowpass', 1200, 1, 90); noise(t, .05, .2, 'highpass', 2500);
  });
  const seed = () => play('seed', 70, t => { noise(t, .06, .35, 'highpass', 2200); noise(t + .02, .45, .2, 'lowpass', 700, 1, 70); tone('sine', 140, 50, t, .003, .2, .2); });
  const giant = () => play('giant', 300, t => { noise(t, .5, .16, 'bandpass', 600, 1, 3000); tone('sawtooth', 110, 220, t, .02, .4, .05); });
  function duck() {
    if (!ctx) return;
    const t = now(), f = musicLP.frequency;
    f.cancelScheduledValues(t); f.setValueAtTime(420, t);
    f.exponentialRampToValueAtTime(16000, t + .5);
  }
  const hurt = () => play('hurt', 120, t => { tone('sawtooth', 170, 70, t, .004, .2, .08); noise(t, .12, .12, 'lowpass', 700); duck(); });
  const dodge = () => play('dodge', 150, t => noise(t, .08, .05, 'highpass', 5000, 1, 9000));
  const heartbeat = () => play('heart', 750, t => { tone('sine', 72, 48, t, .008, .13, .3); tone('sine', 66, 44, t + .19, .008, .15, .22); });
  function levelUp() {
    play('lvl', 100, t => [0, 4, 7, 12].forEach((s, i) => { tone('square', hz(79 + s), 0, t + i * .06, .003, .25, .035); tone('sine', hz(91 + s), 0, t + i * .06, .002, .35, .05); }));
  }
  const evolve = () => play('evo', 300, t => { [0, 3, 5, 7, 10, 12, 15, 19].forEach((s, i) => tone('square', hz(70 + s), 0, t + i * .05, .003, .4, .04)); tone('sine', 98, 96, t, .02, 1.8, .25); });
  const chestTick = () => play('tick', 60, t => tone('square', 1200 + Math.random() * 400, 0, t, .001, .03, .02));
  const roar = () => play('roar', 400, t => { noise(t, 1.2, .35, 'lowpass', 500, 2, 90); tone('sawtooth', 90, 45, t, .05, 1, .12); });
  const slam = () => play('slam', 200, t => { tone('sine', 70, 30, t, .003, .6, .5); noise(t, .6, .3, 'lowpass', 400, 1, 60); });
  const spit = () => play('spit', 200, t => noise(t, .35, .12, 'bandpass', 900, 3, 300));
  const molt = () => play('molt', 500, t => { noise(t, 1.4, .2, 'bandpass', 2000, 1, 300); roar(); });
  const telegraph = () => play('tele', 180, t => tone('square', 520, 980, t, .01, .28, .025));
  const gateBuzz = () => play('gate', 900, t => { tone('square', 110, 0, t, .01, .3, .03); tone('square', 113, 0, t, .01, .3, .03); });
  const deflect = () => play('defl', 70, t => tone('triangle', 2400, 1800, t, .001, .06, .03));
  const blip = () => play('blip', 60, t => tone('square', 660, 0, t, .001, .03, .015));
  const heart = () => play('hrt', 300, t => [0, 4, 7].forEach((s, i) => tone('sine', hz(84 + s), 0, t + i * .08, .004, .3, .05)));
  const rumble = () => play('rumble', 500, t => noise(t, 2, .22, 'lowpass', 260, 1, 60));

  // ---------- 配乐：D 羽调五声，84 BPM，八分音符步进 ----------
  const SCALE = [0, 3, 5, 7, 10];
  const BPM = 84, STEP = 60 / BPM / 2;
  let seedN = 7, phrase = [], phraseUses = 0;
  const rnd = () => ((seedN = (seedN * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const deg = i => 62 + SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
  function newPhrase() {
    phrase = []; let i = 5 + Math.floor(rnd() * 3);
    const dens = [.34, .46, .58][intensity];
    for (let s = 0; s < 32; s++) {
      const strong = s % 8 === 0, onBeat = s % 2 === 0;
      if (s % 8 === 7 || (!strong && rnd() > (onBeat ? dens + .12 : dens * .6))) { phrase.push(null); continue; }
      i += [-2, -1, -1, 1, 1, 2, 0][Math.floor(rnd() * 7)];
      i = Math.max(2, Math.min(11, i));
      if (s === 24) i = 5;
      phrase.push({ m: deg(i), v: strong ? .16 : onBeat ? .12 : .08, long: s % 8 === 6 || s === 31 });
    }
    phraseUses = 0;
  }
  function pluck(m, t, v, len = 1.3) {
    const f = hz(m);
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o2.type = 'sine';
    o.frequency.setValueAtTime(f * 1.012, t); o.frequency.exponentialRampToValueAtTime(f, t + .05);
    o2.frequency.setValueAtTime(f * 2.003, t);
    const g2 = ctx.createGain(); g2.gain.value = .3;
    env(g, t, .003, v, len);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(music);
    o.start(t); o2.start(t); o.stop(t + len + .1); o2.stop(t + len + .1);
    noise(t, .025, v * .25, 'bandpass', f * 4, 2, 0, music);
  }
  const BASS = [38, 36, 41, 33];
  function schedule(s, t) {
    const inBar = s % 8, bar = Math.floor(s / 8);
    if (s % 32 === 0) { if (!phrase.length || phraseUses >= 2) newPhrase(); phraseUses++; }
    const n = phrase[s % 32];
    if (n) pluck(n.m, t, n.v, n.long ? 1.8 : 1.1);
    const root = BASS[bar % 4];
    if (inBar === 0) pluck(root, t, .2, 2.2);
    if (intensity >= 1 && inBar === 4) pluck(root + 7, t, .13, 1.4);
    if (intensity >= 1 && (inBar === 0 || inBar === 4)) tone('sine', 96, 52, t, .004, .28, .28, music);
    if (intensity >= 2) {
      if (inBar === 3 || inBar === 6) tone('sine', 88, 50, t, .004, .22, .2, music);
      if (s % 2 === 1) noise(t, .045, .06, 'bandpass', 1750, 8, 0, music);
    }
  }
  function startDrone() {
    if (drone) return;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(music);
    g.gain.setTargetAtTime(.045, ctx.currentTime, 1.5);
    const oscs = [hz(38), hz(45), hz(50) * 1.002].map(f => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(); return o;
    });
    drone = { g, oscs };
  }
  function stopDrone() {
    if (!drone) return;
    const { g, oscs } = drone; drone = null;
    g.gain.setTargetAtTime(0, ctx.currentTime, .3);
    oscs.forEach(o => o.stop(ctx.currentTime + 1.5));
  }
  // 现场合成的配乐（没有曲子文件时用）
  function startSynth() {
    if (!ensure() || timer) return;
    nextTime = ctx.currentTime + .12; step = 0; phrase = []; seedN = 7 + Math.floor(Math.random() * 1000);
    startDrone();
    timer = setInterval(() => {
      if (ctx.state !== 'running') { nextTime = ctx.currentTime + .1; return; }
      while (nextTime < ctx.currentTime + .25) { schedule(step++, nextTime); nextTime += STEP; }
    }, 50);
  }
  function stopSynth() { clearInterval(timer); timer = null; if (ctx) stopDrone(); }
  // ---------- 曲子：music/roam.mp3（跑图）、music/boss.mp3（墨蛟战），循环播放，换曲交叉淡入 ----------
  // 曲子由 art/compose_music.py 生成：文件末尾多接了 2 秒曲头，从第 1 秒起循环、循环长度 = 曲长，mp3 开头的编码空白不影响接缝
  const TRACKS = { roam: { url: 'music/roam.mp3', len: 64 * 60 / 70 }, boss: { url: 'music/boss.mp3', len: 128 * 60 / 138 } }, LOOP_START = 1;
  const buffers = {};
  let loadStarted = false, musicOn = false, want = 'roam', cur = null;
  function loadTracks() {
    // 本地直接打开（file://）时浏览器不让读文件，直接用现场合成
    if (loadStarted || !ctx || location.protocol === 'file:') return; loadStarted = true;
    for (const k in TRACKS) fetch(TRACKS[k].url).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
      .then(b => ctx.decodeAudioData(b)).then(buf => { buffers[k] = buf; if (musicOn && want === k && (!cur || cur.name !== k)) playBuf(k); })
      .catch(() => {});
  }
  function fadeOut(c, sec) { if (!c) return; const t = ctx.currentTime; c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0, t + sec); c.src.stop(t + sec + .05); }
  function playBuf(name) {
    stopSynth();
    const t = ctx.currentTime, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffers[name]; src.loop = true; src.loopStart = LOOP_START; src.loopEnd = LOOP_START + TRACKS[name].len;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.8, t + 1.5);
    src.connect(g); g.connect(music); src.start(t);
    fadeOut(cur, 1.5); cur = { name, src, g };
  }
  function startMusic(name = 'roam') {
    if (!ensure()) return;
    musicOn = true; want = name; loadTracks();
    if (buffers[name]) { if (!cur || cur.name !== name) playBuf(name); }
    else if (!cur) startSynth();
  }
  function stopMusic() { musicOn = false; stopSynth(); if (cur) { fadeOut(cur, .4); cur = null; } }

  return {
    ensure,
    unlock() { if (ensure() && ctx.state !== 'running') ctx.resume().catch(() => {}); },
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); },
    get enabled() { return enabled; },
    setEnabled(v) {
      enabled = v; localStorage.setItem('xsjd-sound', v ? 'on' : 'off');
      if (ctx) master.gain.setTargetAtTime(v ? .9 : 0, ctx.currentTime, .03);
    },
    setIntensity(n) { if (n !== intensity) { intensity = n; phraseUses = 2; } },
    get intensity() { return intensity; },
    get playing() { return musicOn; },
    get track() { return cur ? cur.name : musicOn ? 'synth' : null; },
    startMusic, stopMusic,
    pickup, hit, kill, slash, knife, sword, fire, thread, shield, flag, ring, brickPre, brickHit, seed, giant,
    hurt, dodge, heartbeat, levelUp, evolve, chestTick, roar, slam, spit, molt, telegraph, gateBuzz, deflect, blip, heart, rumble, duck,
  };
})();
