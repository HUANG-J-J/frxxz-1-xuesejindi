'use strict';
// 血色禁地 · 数据表（武器、被动、妖物、剧情）

const CN13 = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三'];

// cls：melee 近战 / ranged 飞行类远程（会被黄罗伞挡住）/ heavy 重击（对黄罗伞下的封岳 ×5）
const WEAPONS = {
  blink: { name: '眨眼剑法', seal: '剑', cls: 'melee', pair: 'cloak', evo: '眨眼剑法·大成',
    d: ['朝面朝方向劈出一剑；站定时自动转向最近的妖物。', '剑光范围、伤害提升。', '剑光范围、伤害提升。', '剑光范围、伤害提升。', '剑光范围、伤害大幅提升。'],
    evoD: '四向连斩，并激出穿透剑气。' },
  blades: { name: '金蚨子母刃', seal: '刃', cls: 'ranged', pair: 'sense', evo: '子母刃·金网',
    d: ['母刃操控 2 柄子刃，飞向妖物再飞回。', '子刃增至 3 柄。', '子刃增至 5 柄。', '子刃增至 6 柄。', '八柄齐出，威力大增。'],
    evoD: '八刃结成金网，网中妖物定身并被持续切割。' },
  brick: { name: '金光砖', seal: '砖', cls: 'heavy', pair: 'spring', evo: '金光砖·山岳', minLevel: 19,
    d: ['金砖从天而降，砸向妖物最密处。冷却长。', '伤害、范围提升。', '伤害、范围提升，冷却缩短。', '伤害、范围提升。', '伤害、范围大幅提升。'],
    evoD: '金砖胀至小山大小。' },
  seed: { name: '天雷子', seal: '雷', cls: 'heavy', pair: 'beads', evo: '混元雷珠',
    d: ['扔进妖群，落地炸出雷光。', '伤害、范围提升。', '一次扔 2 颗。', '伤害、范围提升。', '一次扔 3 颗，冷却缩短。'],
    evoD: '混元珠掩护连射，夹着天雷子连环爆炸。' },
  thread: { name: '透明丝线', seal: '丝', cls: 'ranged', pair: 'steps', evo: '无影丝',
    d: ['看不见的细线横贯视野一闪，线上妖物受伤。', '伤害提升。', '一次 2 条。', '伤害提升，冷却缩短。', '一次 3 条。'],
    evoD: '丝线挂在身上，随身横扫。' },
  shield: { name: '玄铁盾', seal: '盾', cls: 'melee', pair: 'pill', evo: '玄铁重盾',
    d: ['玄铁飞盾绕身旋转，撞上就伤。', '转速、大小、伤害提升。', '转速、大小、伤害提升。', '转速、大小、伤害提升。', '转速、大小、伤害大幅提升。'],
    evoD: '三面重盾绕身。' },
  fire: { name: '火球', seal: '火', cls: 'ranged', pair: 'beads', evo: '火弹连珠',
    d: ['火球射向最近的妖物，命中炸开。', '一次 2 颗。', '伤害提升。', '一次 3 颗。', '一次 4 颗，伤害提升。'],
    evoD: '一次喷出一串火球。' },
  sword: { name: '飞剑', seal: '飞', cls: 'ranged', pair: 'qingyuan', evo: '灰芒巨剑',
    d: ['飞剑自动追击妖物。', '飞得更快。', '一次 2 柄。', '飞得更快。', '一次 3 柄，速度大增。'],
    evoD: '飞剑化作灰芒巨剑，贯穿整片妖群。' },
  flag: { name: '青蛟旗', seal: '旗', cls: 'melee', pair: 'steps', evo: '青蛟出旗',
    d: ['旗枪绕身横扫一圈。', '更长，伤害提升。', '更长，伤害提升，冷却缩短。', '更长，伤害提升。', '更长，伤害大幅提升。'],
    evoD: '青蛟虚影绕身，持续横扫。' },
};

// 每级数值（下标 0 = 1 级）
const WSTAT = {
  blink: { cd: [1.0, .95, .9, .85, .8], r: [25, 29, 33, 37, 42], dmg: [10, 14, 18, 22, 28] },
  blades: { cd: [2.4, 2.4, 2.3, 2.2, 2.0], n: [2, 3, 5, 6, 8], dmg: [7, 8, 9, 10, 18] },
  brick: { cd: [9, 8.5, 8, 7.5, 7], r: [34, 38, 42, 46, 52], dmg: [90, 120, 150, 180, 230] },
  seed: { cd: [3, 2.9, 2.8, 2.6, 2.4], n: [1, 1, 2, 2, 3], r: [22, 24, 26, 28, 32], dmg: [36, 46, 56, 66, 80] },
  thread: { cd: [2.2, 2.0, 1.9, 1.8, 1.6], n: [1, 1, 2, 2, 3], dmg: [16, 22, 26, 32, 38] },
  shield: { w: [2.2, 2.6, 3.0, 3.4, 3.9], s: [1, 1.15, 1.3, 1.45, 1.6], dmg: [8, 11, 14, 17, 22] },
  fire: { cd: [1.5, 1.5, 1.45, 1.4, 1.35], n: [1, 2, 2, 3, 4], dmg: [12, 15, 19, 23, 28] },
  sword: { cd: [1.1, 1.05, 1.0, .95, .9], n: [1, 1, 2, 2, 3], sp: [110, 125, 140, 160, 185], dmg: [12, 13, 15, 16, 18] },
  flag: { cd: [2.2, 2.1, 2.0, 1.9, 1.8], len: [26, 29, 32, 35, 40], dmg: [14, 18, 22, 26, 32] },
};

const PASSIVES = {
  spring: { name: '长春功', seal: '春', max: 5, d: '每秒回复气血 +0.2' },
  steps: { name: '罗烟步', seal: '步', max: 5, d: '移动速度 +8%' },
  bottle: { name: '掌天瓶', seal: '瓶', max: 5, d: '瓶中绿液：经验获取 +10%' },
  qingyuan: { name: '青元剑诀', seal: '诀', max: 5, d: '攻击速度 +6%' },
  cloak: { name: '隐身衣袍', seal: '隐', max: 5, d: '闪避率 +5%' },
  sense: { name: '神识', seal: '识', max: 5, d: '拾取范围 +25%' },
  pill: { name: '培元丹', seal: '丹', max: 5, d: '气血上限 +20' },
  beads: { name: '混元珠', seal: '珠', max: 2, d: '所有武器的投射物 +1' },
};

// 妖物。r 为碰撞半径（像素），速度单位：像素/秒
const ENEMIES = {
  rat: { name: '火焰鼠', hp: 4, speed: 44, dmg: 3, r: 3, xp: 1, mass: .5, ai: 'fly' },
  // shot：偶尔朝韩立放的远程。cd 冷却区间（秒），range 射程，slow 命中后减速秒数
  wolf: { name: '三眼火狼', hp: 10, speed: 34, dmg: 4, r: 4, xp: 1, mass: 1, ai: 'chase', shot: { kind: 'wfire', cd: [8, 13], range: 110, sp: 62 } },
  toad: { name: '寒冰蟾', hp: 22, speed: 26, dmg: 6, r: 4, xp: 2, mass: 1.4, ai: 'hop', shot: { kind: 'ice', cd: [3.5, 5], range: 130, sp: 80, slow: 1 } },
  // stone：定时石肤术，石化 1.8 秒，期间受到伤害 ×0.4
  beast: { name: '推山兽', hp: 70, speed: 17, dmg: 6, r: 8, xp: 5, mass: 5, ai: 'chase', stone: 1 },
  centi: { name: '巨蜈蚣', hp: 45, speed: 50, dmg: 7, r: 5, xp: 4, mass: 2.5, ai: 'chase' },
  tianque: { name: '天阙堡弟子', hp: 120, speed: 26, dmg: 8, r: 4, xp: 8, mass: 2, ai: 'ranged', elite: 1 },
  jujian: { name: '巨剑门弟子', hp: 160, speed: 28, dmg: 10, r: 4, xp: 8, mass: 2, ai: 'dasher', elite: 1 },
  lsdu: { name: '灵兽山毒修', hp: 130, speed: 26, dmg: 8, r: 4, xp: 8, mass: 2, ai: 'poison', elite: 1 },
  lsjian: { name: '灵兽山剑修', hp: 170, speed: 32, dmg: 10, r: 4, xp: 8, mass: 2, ai: 'sweep', elite: 1 },
  feng: { name: '封岳', hp: 2600, speed: 30, dmg: 10, r: 5, xp: 40, mass: 30, ai: 'feng', boss: 1 },
  jiao: { name: '墨蛟', hp: 32000, speed: 36, dmg: 16, r: 9, xp: 0, mass: 99, ai: 'jiao', boss: 1 },
  seg: { name: '', hp: 1, speed: 0, dmg: 14, r: 7, xp: 0, mass: 99, ai: 'seg' },
};

const CHARS = {
  han: { name: '韩立', spr: 'han' },
  li: { name: '李化元', spr: 'li' },
  nangong: { name: '南宫婉', spr: 'nangong' },
  feng: { name: '封岳', spr: 'feng' },
};

const STORY = {
  opening: [
    { who: '', text: '各派结丹长老合力施法，血色禁地的禁制洞开。各派弟子鱼贯而入。' },
    { who: 'han', text: '（没有筑基丹，修为就到头了。药，只能自己去抢。）' },
  ],
  lair: [
    { who: 'han', text: '这股药香……是筑基主药。' },
  ],
  sealed: [
    { who: 'han', text: '退路被封死了。先把药采了再说。' },
  ],
  hide: [
    { who: 'han', text: '有人来了。' },
  ],
  call: [
    { who: 'nangong', text: '再不出手，我们都出不去了！' },
    { who: 'han', text: '……罢了。' },
  ],
  ending: [
    { who: 'nangong', text: '这股香气……是墨蛟的淫囊！快闭气——' },
    { who: 'han', text: '……已经晚了。' },
  ],
};
