export const MAPS = [
  {
    id: 'sunmeadow', name: 'Sunmeadow Pass', short: 'FIELD 01', difficulty: 1,
    description: 'Open grassland with a winding approach. A strong first line can cover both bends.',
    path: [[.08,.28],[.22,.28],[.22,.72],[.48,.72],[.48,.38],[.73,.38],[.73,.72],[.91,.72]]
  },
  {
    id: 'cinder-ridge', name: 'Cinder Ridge', short: 'FIELD 02', difficulty: 1.18,
    description: 'A narrow rocky pass with long straightaways and fewer safe firing positions.',
    path: [[.08,.76],[.24,.76],[.24,.25],[.52,.25],[.52,.73],[.78,.73],[.78,.42],[.91,.42]]
  },
  {
    id: 'frostline', name: 'Frostline Crossing', short: 'FIELD 03', difficulty: 1.36,
    description: 'A frozen switchback leaves little room for error. Enemies arrive in tighter groups.',
    path: [[.08,.48],[.18,.48],[.18,.18],[.43,.18],[.43,.78],[.68,.78],[.68,.35],[.86,.35],[.86,.62],[.91,.62]]
  }
];

export const TOWERS = {
  basic: { name:'Ranger', icon:'⌖', description:'Balanced all-rounder', cost:120, range:145, damage:22, rate:.76, color:'#d7ec9b', projectile:'#ffe994', upgrade:[100,155,220], special:'Reliable direct fire.' },
  sniper: { name:'Longshot', icon:'➶', description:'Long range · heavy hit', cost:190, range:235, damage:78, rate:1.75, color:'#b6c8f1', projectile:'#d8e4ff', upgrade:[145,210,290], special:'Targets the strongest enemy.' },
  rapid: { name:'Needler', icon:'✣', description:'Rapid fire · low damage', cost:155, range:125, damage:9, rate:.22, color:'#c3e89b', projectile:'#b6f18c', upgrade:[115,175,240], special:'Excellent against fast groups.' },
  cannon: { name:'Mortar', icon:'◉', description:'Splash damage · slow', cost:220, range:155, damage:52, rate:1.6, splash:60, color:'#edb47a', projectile:'#ffbb71', upgrade:[160,235,320], special:'Explodes for area damage.' },
  ice: { name:'Frost', icon:'❄', description:'Slows enemies on hit', cost:175, range:138, damage:8, rate:.65, slow:.48, color:'#95e0ed', projectile:'#9beaff', upgrade:[125,190,270], special:'Chills targets, reducing their speed.' },
  lightning: { name:'Arc', icon:'ϟ', description:'Chains through nearby foes', cost:255, range:150, damage:31, rate:1.05, chain:3, color:'#d3a9f4', projectile:'#e2c4ff', upgrade:[185,270,360], special:'One strike can hit three enemies.' },
  support: { name:'Beacon', icon:'✥', description:'Boosts nearby towers', cost:280, range:185, rateBoost:.16, rangeBoost:16, color:'#83d7c3', projectile:'#b2f3df', upgrade:[180,250,340], special:'Its aura increases nearby towers’ range and fire rate.' }
};

export const ENEMIES = {
  normal: { name:'Raider', icon:'●', hp:82, speed:49, reward:16, color:'#e29c68', armor:0 },
  fast: { name:'Skitter', icon:'◆', hp:46, speed:88, reward:14, color:'#e5dc82', armor:0 },
  tank: { name:'Brute', icon:'⬟', hp:330, speed:27, reward:34, color:'#a97b69', armor:0 },
  armored: { name:'Bulwark', icon:'⬢', hp:185, speed:39, reward:27, color:'#b9a2c9', armor:.28 },
  swarm: { name:'Mite', icon:'•', hp:29, speed:61, reward:7, color:'#e98789', armor:0 },
  boss: { name:'Siege Behemoth', icon:'⬟', hp:1450, speed:22, reward:180, color:'#ed6861', armor:.16 }
};

export function getWave(wave, mode='campaign', mapIndex=0) {
  const difficulty = MAPS[mapIndex]?.difficulty ?? 1;
  const scale = 1 + (wave - 1) * .115;
  const units = [];
  const add = (type, count, factor=1) => {
    for (let i=0;i<count;i++) units.push({ type, hpScale:scale*difficulty*factor });
  };
  if (wave % 10 === 0) {
    add('normal', 7 + Math.floor(wave/10)*2);
    add('armored', 3 + Math.floor(wave/10));
    add('boss', 1, 1 + Math.max(0,wave-10)*.055);
  } else if (wave % 5 === 0) {
    add('fast', 7 + Math.floor(wave*.45));
    add('tank', 2 + Math.floor(wave/8));
    add('armored', Math.floor(wave/5));
  } else if (wave % 5 === 2) {
    add('swarm', 11 + Math.floor(wave*.8));
    add('fast', 3 + Math.floor(wave/4));
  } else if (wave % 5 === 3) {
    add('tank', 2 + Math.floor(wave/5));
    add('normal', 6 + Math.floor(wave*.7));
    if (wave >= 8) add('armored', Math.floor(wave/7));
  } else {
    add('normal', 7 + Math.floor(wave*.9));
    add(wave >= 4 ? 'fast' : 'normal', wave >= 4 ? 3 + Math.floor(wave*.45) : 0);
    if (wave >= 6) add('armored', 1 + Math.floor(wave/8));
  }
  if (mode === 'endless' && wave > 30) {
    const extra = Math.floor((wave-30)/8);
    if (extra) add(wave%2 ? 'armored' : 'tank', extra);
  }
  return units;
}

export const MODE_NAMES = { campaign:'Campaign', endless:'Endless', challenge:'Challenge' };
