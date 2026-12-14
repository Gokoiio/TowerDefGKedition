import { GameEngine } from './engine.js';
import { MAPS, TOWERS, ENEMIES, getWave, MODE_NAMES } from './data.js';
import { SaveManager } from './save.js';

const $ = id => document.getElementById(id);
const save = new SaveManager();
const engine = new GameEngine($('battlefield'), {
  onUpdate: updateGameUI,
  onPause: paused => {
    $('pause-shade').classList.toggle('hidden',!paused);
    $('pause-button').innerHTML=paused?'▶ <span>RESUME</span>':'Ⅱ <span>PAUSE</span>';
  },
  onMessage: showToast,
  onWaveStart: wave => {
    audio.play('wave');
    if(wave>save.data.highestWave){save.data.highestWave=wave;save.persist();}
    $('wave-status').textContent=`WAVE ${String(wave).padStart(2,'0')} INCOMING`;
    renderPreview(wave);
  },
  onWaveClear: onWaveClear,
  onGameEnd: onGameEnd,
  onEnemyKilled: type => {
    if(type==='boss')award('boss','Boss breaker');
    if(engine.score>=5000)award('score','High scorer');
  },
  onAchievementCheck: type => { if(type==='build')award('builder','First deployment'); },
  onSound: type => audio.play(type)
});

class AudioController {
  constructor(settings) {
    this.settings={...settings};this.ctx=null;this.master=null;this.musicGain=null;this.fxGain=null;
    this.note=0;this.timer=null;
  }
  unlock() {
    if(!this.ctx){
      const AudioContext=window.AudioContext||window.webkitAudioContext;
      if(!AudioContext)return;
      this.ctx=new AudioContext();this.master=this.ctx.createGain();this.musicGain=this.ctx.createGain();this.fxGain=this.ctx.createGain();
      this.musicGain.connect(this.master);this.fxGain.connect(this.master);this.master.connect(this.ctx.destination);
      this.timer=window.setInterval(()=>this.musicTick(),1650);this.musicTick();this.apply();
    }
    if(this.ctx.state==='suspended')this.ctx.resume();
  }
  apply(){
    if(!this.master)return;
    const mute=this.settings.muted?0:1;
    this.master.gain.setTargetAtTime(mute,this.ctx.currentTime,.05);
    this.musicGain.gain.setTargetAtTime(this.settings.music/100*.11,this.ctx.currentTime,.08);
    this.fxGain.gain.setTargetAtTime(this.settings.effects/100*.22,this.ctx.currentTime,.05);
  }
  tone(freq,duration,type='sine',volume=.4,channel='fx',endFreq=null) {
    if(!this.ctx||this.settings.muted)return;
    const osc=this.ctx.createOscillator(),gain=this.ctx.createGain(),now=this.ctx.currentTime;
    osc.type=type;osc.frequency.setValueAtTime(freq,now);
    if(endFreq)osc.frequency.exponentialRampToValueAtTime(Math.max(30,endFreq),now+duration);
    gain.gain.setValueAtTime(volume,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
    osc.connect(gain);gain.connect(channel==='music'?this.musicGain:this.fxGain);osc.start(now);osc.stop(now+duration+.01);
  }
  musicTick(){
    if(!this.ctx||this.settings.muted||this.settings.music<=0)return;
    const notes=[196,246.94,293.66,246.94,174.61,220,261.63,220];
    this.tone(notes[this.note++%notes.length],1.2,'sine',.42,'music');
    if(this.note%2===0)this.tone(notes[(this.note+2)%notes.length]/2,1.5,'triangle',.2,'music');
  }
  play(name){
    if(!this.ctx)return;
    const sounds={
      build:[[420,.09,'triangle',.35],[660,.12,'sine',.28]],upgrade:[[560,.1,'triangle',.35],[840,.16,'sine',.3]],
      sell:[[380,.11,'sine',.25]],wave:[[260,.18,'triangle',.35],[390,.25,'triangle',.24]],
      clear:[[440,.18,'sine',.3],[590,.24,'sine',.3],[740,.32,'sine',.23]],
      shot:[[540,.045,'square',.08]],kill:[[230,.08,'triangle',.12]],blast:[[95,.22,'sawtooth',.32,45]],
      zap:[[740,.09,'sawtooth',.12,320]],leak:[[180,.28,'sawtooth',.18,65]],click:[[650,.04,'sine',.12]]
    };
    for(const [f,d,t,v,end] of sounds[name]||[])this.tone(f,d,t,v,'fx',end);
  }
}

const audio=new AudioController(save.data.settings);
let lastUiUpdate=0, toastTimer=0, lastSelectionKey='';
const towerKeys=Object.keys(TOWERS);

function updateGameUI(state,force=false) {
  const now=performance.now();
  if(!force&&now-lastUiUpdate<110&&!state.paused)return;
  lastUiUpdate=now;
  $('money').textContent=state.money.toLocaleString();
  $('lives').textContent=state.lives;
  $('score').textContent=state.score.toLocaleString();
  $('wave').innerHTML=`${state.wave}<span> / ${state.waveLimit}</span>`;
  $('wave-badge').textContent=`WAVE ${String(state.wave+1).padStart(2,'0')}`;
  $('enemy-count').textContent=`${state.remaining} ENEM${state.remaining===1?'Y':'IES'}`;
  $('wave-progress').style.width=state.active||state.progress?`${Math.round(state.progress*100)}%`:'0%';
  $('wave-status').textContent=state.active?'ENEMIES IN THE FIELD':state.wave?'DEFENSES HOLDING':'READY TO DEPLOY';
  const button=$('wave-button'),label=$('wave-button-label');
  button.disabled=state.active||state.paused||state.wave>=state.waveLimit;
  label.textContent=state.active?'WAVE IN PROGRESS':state.wave>=state.waveLimit?'ALL WAVES CLEARED':`START WAVE ${state.wave+1}`;
  $('tower-list').querySelectorAll('.tower-card').forEach(card=>{
    const type=card.dataset.type;card.classList.toggle('selected',state.placement===type);
    card.classList.toggle('disabled',state.money<TOWERS[type].cost||!engine.allowedTowers().includes(type));
  });
  const selectedKey=`${state.selected?`${state.selected.id}:${state.selected.level}:${state.selected.kills}:${state.selected.targeting}`:'none'}:${state.placement||''}:${state.money}`;
  if(selectedKey!==lastSelectionKey){lastSelectionKey=selectedKey;renderSelection(state.selected,state.placement);}
  $('best-score').textContent=(save.data.bestScores[state.mode]||0).toLocaleString();
}

function renderTowerShop() {
  $('tower-list').innerHTML=towerKeys.map(type=>{
    const t=TOWERS[type],locked=!engine.allowedTowers().includes(type);
    return `<button class="tower-card${locked?' disabled':''}" data-type="${type}" aria-label="Build ${t.name}, ${t.cost} gold"${locked?' disabled':''}>
      <span class="tower-glyph">${t.icon}</span><span><span class="tower-name">${t.name}</span><span class="tower-desc">${t.description}</span></span><span class="tower-cost">◆ ${t.cost}</span></button>`;
  }).join('');
}

function renderSelection(tower,placement) {
  const html=tower ? towerDetails(tower) : placement ? buildDetails(placement) : '';
  const visible=!!tower||!!placement;
  $('left-panel').classList.toggle('has-selection',visible);
  $('selected-content').innerHTML=html;
  $('selected-content').classList.toggle('hidden',!visible);
  $('intel-content').classList.toggle('hidden',visible);
  $('mobile-selection').innerHTML=html;
  $('mobile-selection').classList.toggle('hidden',!visible);
}

function buildDetails(type) {
  const d=TOWERS[type];
  const stats=type==='support'
    ? `<div><small>AURA RANGE</small><strong>${d.range}</strong></div><div><small>FIRE RATE</small><strong>+${Math.round(d.rateBoost*100)}%</strong></div><div><small>RANGE BOOST</small><strong>+${d.rangeBoost}</strong></div><div><small>PRICE</small><strong>◆ ${d.cost}</strong></div>`
    : `<div><small>RANGE</small><strong>${d.range}</strong></div><div><small>DAMAGE</small><strong>${d.damage}</strong></div><div><small>FIRE RATE</small><strong>${(1/d.rate).toFixed(1)}<i>/s</i></strong></div><div><small>PRICE</small><strong>◆ ${d.cost}</strong></div>`;
  return `<div class="panel-heading"><span>DEPLOYMENT INTEL</span><span class="wave-badge">◆ ${d.cost}</span></div>
    <div class="selected-tower-title"><span class="tower-glyph">${d.icon}</span><span><strong>${d.name}</strong><small>READY TO DEPLOY</small></span></div>
    <p class="special-copy">${d.special} Tap open ground to place this defense.</p>
    <div class="stat-grid">${stats}</div>`;
}

function towerDetails(tower) {
  const d=TOWERS[tower.type],stats=engine.towerStats(tower),next=tower.level<4?d.upgrade[tower.level-1]:null;
  const targeting=['first','strongest','closest'];
  const statGrid=tower.type==='support'
    ? `<div><small>AURA RANGE</small><strong>${stats.range}</strong></div><div><small>FIRE RATE</small><strong>+${Math.round(stats.rateBoost*100)}%</strong></div><div><small>RANGE BOOST</small><strong>+${stats.rangeBoost}</strong></div><div><small>LEVEL</small><strong>${tower.level} / 4</strong></div>`
    : `<div><small>RANGE</small><strong>${stats.range}</strong></div><div><small>DAMAGE</small><strong>${stats.damage}</strong></div><div><small>FIRE RATE</small><strong>${(1/stats.rate).toFixed(1)}<i>/s</i></strong></div><div><small>ELIMS</small><strong>${tower.kills}</strong></div>`;
  const targetingControls=tower.type==='support'?'':`<div class="targeting-control"><span>TARGET PRIORITY</span><div role="group" aria-label="Target priority">${targeting.map(mode=>`<button class="target-button" data-action="target-${mode}" aria-pressed="${tower.targeting===mode}">${mode.toUpperCase()}</button>`).join('')}</div></div>`;
  return `<div class="panel-heading"><span>SELECTED DEFENSE</span><span class="wave-badge">LV ${tower.level}</span></div>
    <div class="selected-tower-title"><span class="tower-glyph">${d.icon}</span><span><strong>${d.name}</strong><small>LEVEL ${tower.level} / 4</small></span></div>
    <p class="special-copy">${d.special}</p>
    <div class="stat-grid">${statGrid}</div>
    ${targetingControls}
    <div class="upgrade-track">${[1,2,3,4].map(n=>`<i class="${tower.level>=n?'filled':''}"></i>`).join('')}</div>
    <button class="action-button upgrade-button" data-action="upgrade"${!next||engine.money<next?' disabled':''}>${next?`⬆ UPGRADE · ◆ ${next}`:'MAX LEVEL REACHED'}</button>
    <button class="action-button sell-button" data-action="sell">↗ SELL · ◆ ${Math.floor(tower.invested*.65)}</button>
    <button class="action-button close-button" data-action="close">CLOSE</button>`;
}

function renderPreview(wave=engine.wave+1) {
  const units=getWave(wave,engine.mode,engine.mapIndex),counts={};
  units.forEach(unit=>counts[unit.type]=(counts[unit.type]||0)+1);
  const isBoss=!!counts.boss;
  $('preview-title').textContent=isBoss?'Heavy assault detected':wave%5===0?'Armored column approaching':wave%5===2?'Swarm activity':'Scouts approaching';
  $('preview-copy').textContent=isBoss?'A Siege Behemoth leads this attack. Focus fire and reinforce your line.':`${units.length} hostiles in the incoming wave. ${wave>=5?'Mixed unit types detected; adapt your placements.':'Light units are on the move. Build a balanced defense to hold the pass.'}`;
  const chips=Object.entries(counts).map(([type,count])=>`<span class="enemy-chip"><span style="color:${ENEMIES[type].color}">${ENEMIES[type].icon}</span>${count}× ${ENEMIES[type].name}</span>`).join('');
  $('preview-enemies').innerHTML=chips;
  $('mobile-preview-title').textContent=`NEXT · ${units.length} INCOMING${isBoss?' · BOSS':''}`;
  $('mobile-preview-enemies').innerHTML=Object.entries(counts).map(([type,count])=>`<span style="color:${ENEMIES[type].color}" title="${ENEMIES[type].name}">${ENEMIES[type].icon}<small>${count}</small></span>`).join('');
  $('wave-badge').textContent=`WAVE ${String(wave).padStart(2,'0')}`;
}

function renderMapOptions() {
  const unlocked=save.data.unlockedMaps;
  for(const id of ['map-select','mobile-map-select']){
    const select=$(id),current=engine.mapIndex;
    select.innerHTML=MAPS.map((map,i)=>`<option value="${i}"${unlocked.includes(map.id)?'':' disabled'}>${unlocked.includes(map.id)?map.name:`🔒 ${map.name}`}</option>`).join('');
    select.value=String(current);
  }
}

function setupGame({mode=engine.mode,mapIndex=engine.mapIndex,difficulty=save.data.difficulty}={}) {
  engine.difficulty=difficulty;
  engine.reset({mode,mapIndex});
  $('mode-select').value=mode;$('mobile-mode-select').value=mode;
  $('difficulty-select').value=difficulty;$('mobile-difficulty-select').value=difficulty;
  $('mode-label').textContent=MODE_NAMES[mode].toUpperCase();
  $('map-title').textContent=MAPS[mapIndex].name.toUpperCase();
  $('map-description').textContent=MAPS[mapIndex].description;
  $('map-stamp').textContent=MAPS[mapIndex].short;
  $('pause-shade').classList.add('hidden');
  $('pause-button').innerHTML='Ⅱ <span>PAUSE</span>';
  renderMapOptions();renderTowerShop();renderPreview(1);updateGameUI(engine.snapshot(),true);
}

function showToast(message) {
  const toast=$('toast');toast.textContent=message;toast.classList.add('show');
  window.clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>toast.classList.remove('show'),2100);
}

function award(id,label) {
  if(save.unlockAchievement(id)){
    $('achievement').textContent=`${label} unlocked`;
    showToast(`Achievement unlocked: ${label}`);
  }
}

function onWaveClear(report) {
  engine.togglePause(true);
  save.data.highestWave=Math.max(save.data.highestWave,report.wave);save.persist();
  save.updateScore(engine.mode,engine.score);
  if(report.final){
    engine.gameOver=true;
    if(engine.mode==='campaign')save.completeMap(MAPS[engine.mapIndex].id);
    if(engine.mode==='campaign')award('campaigner','Campaign victor');
    if(engine.mode==='challenge')award('challenger','Challenge complete');
    save.updateScore(engine.mode,engine.score);
    const next=MAPS[engine.mapIndex+1];
    openModal({kicker:'MISSION COMPLETE',title:engine.mode==='campaign'&&next?'Field secured':'Victory!',symbol:'✦',
      copy:engine.mode==='campaign'&&next?`${MAPS[engine.mapIndex].name} is secure. ${next.name} is now unlocked.`:'Every wave has been defeated. Your defenses held.',
      stats:[['SCORE',engine.score.toLocaleString()],['WAVES',report.wave],['BONUS',`+${report.bonus}g`]],
      action:engine.mode==='campaign'&&next?'NEXT BATTLEFIELD':'VIEW RESULTS',
      onAction:()=>{closeModal();if(engine.mode==='campaign'&&next)setupGame({mode:'campaign',mapIndex:engine.mapIndex+1});}});
  }else{
    openModal({kicker:'WAVE SECURED',title:`Wave ${report.wave} defeated`,symbol:'✓',
      copy:`Your line held. Collect your ${report.bonus} gold field bonus and prepare for the next assault.`,
      stats:[['SCORE',engine.score.toLocaleString()],['BONUS',`+${report.bonus}g`],['CORE',engine.lives]],
      action:'PREPARE NEXT WAVE',onAction:()=>{closeModal();engine.togglePause(false);renderPreview(engine.wave+1);updateGameUI(engine.snapshot());}});
  }
  if(report.wave>=10)award('survivor','Wave ten survivor');
}

function onGameEnd(report) {
  save.data.highestWave=Math.max(save.data.highestWave,report.wave);save.updateScore(report.mode,report.score);
  openModal({kicker:report.result==='defeat'?'CORE BREACHED':'RUN COMPLETE',
    title:report.result==='defeat'?'The line was overrun':'Run complete',symbol:report.result==='defeat'?'♥':'✦',
    copy:report.result==='defeat'?`Your core was breached on wave ${report.wave}. Rebuild your defense and try a new strategy.`:`You survived ${report.wave} waves. Can you beat your best?`,
    stats:[['SCORE',report.score.toLocaleString()],['WAVE',report.wave],['BEST',(save.data.bestScores[report.mode]||0).toLocaleString()]],
    action:'PLAY AGAIN',onAction:()=>{closeModal();setupGame();}});
}

function openModal({kicker,title,symbol,copy,stats,action,onAction}) {
  $('modal-kicker').textContent=kicker;$('modal-title').textContent=title;$('modal-symbol').textContent=symbol;$('modal-copy').textContent=copy;
  $('modal-stats').innerHTML=stats.map(([label,value])=>`<div class="modal-stat"><strong>${value}</strong><small>${label}</small></div>`).join('');
  $('modal-action').textContent=action;$('modal').classList.remove('hidden');
  $('modal-action').onclick=()=>{audio.unlock();audio.play('click');onAction?.();};
}
function closeModal(){$('modal').classList.add('hidden');}

function handleModeChange(mode) {
  const mapIndex=engine.mapIndex;
  setupGame({mode,mapIndex});
  showToast(`${MODE_NAMES[mode]} mission selected.`);
}

function bindEvents() {
  $('tower-list').addEventListener('click',event=>{
    const card=event.target.closest('.tower-card');if(!card||card.disabled)return;
    audio.unlock();audio.play('click');
    const type=card.dataset.type;
    if(engine.money<TOWERS[type].cost){showToast('Not enough gold to build this defense.');return;}
    engine.setPlacement(engine.placement===type?null:type);
    if(engine.placement)showToast(`Tap open ground to place ${TOWERS[type].name}.`);
    updateGameUI(engine.snapshot());
  });
  $('battlefield').addEventListener('pointermove',event=>{
    const r=event.currentTarget.getBoundingClientRect();
    engine.pointerMove((event.clientX-r.left)/r.width*engine.worldWidth,(event.clientY-r.top)/r.height*engine.worldHeight);
  });
  $('battlefield').addEventListener('pointerdown',event=>{
    event.preventDefault();audio.unlock();audio.play('click');
    const r=event.currentTarget.getBoundingClientRect();
    engine.pointerDown((event.clientX-r.left)/r.width*engine.worldWidth,(event.clientY-r.top)/r.height*engine.worldHeight);
  });
  $('selected-content').addEventListener('click',handleTowerAction);
  $('mobile-selection').addEventListener('click',handleTowerAction);
  $('wave-button').addEventListener('click',()=>{
    audio.unlock();audio.play('click');
    if(engine.startWave())updateGameUI(engine.snapshot());
  });
  $('pause-button').addEventListener('click',()=>{audio.unlock();engine.togglePause();$('pause-button').innerHTML=engine.paused?'▶ <span>RESUME</span>':'Ⅱ <span>PAUSE</span>';});
  $('pause-shade').addEventListener('click',()=>engine.togglePause(false));
  document.querySelectorAll('.speed').forEach(button=>button.addEventListener('click',()=>{
    document.querySelectorAll('.speed').forEach(item=>item.classList.toggle('active',item===button));engine.setSpeed(Number(button.dataset.speed));audio.unlock();audio.play('click');
  }));
  $('mode-select').addEventListener('change',event=>handleModeChange(event.target.value));
  $('mobile-mode-select').addEventListener('change',event=>handleModeChange(event.target.value));
  for(const id of ['map-select','mobile-map-select'])$(id).addEventListener('change',event=>setupGame({mode:engine.mode,mapIndex:Number(event.target.value)}));
  const setDifficulty=value=>{save.data.difficulty=value;save.persist();setupGame({difficulty:value});};
  $('difficulty-select').addEventListener('change',event=>setDifficulty(event.target.value));
  $('mobile-difficulty-select').addEventListener('change',event=>setDifficulty(event.target.value));
  $('restart-button').addEventListener('click',()=>{setupGame();showToast('Battlefield reset. Build a new defense.');});
  $('sound-toggle').addEventListener('click',()=>{$('audio-popover').classList.toggle('hidden');audio.unlock();});
  $('music-volume').value=save.data.settings.music;$('effects-volume').value=save.data.settings.effects;
  $('mute-button').textContent=save.data.settings.muted?'UNMUTE ALL':'MUTE ALL';
  $('music-volume').addEventListener('input',event=>{save.setSetting('music',Number(event.target.value));audio.settings.music=Number(event.target.value);audio.apply();});
  $('effects-volume').addEventListener('input',event=>{save.setSetting('effects',Number(event.target.value));audio.settings.effects=Number(event.target.value);audio.apply();});
  $('mute-button').addEventListener('click',event=>{
    save.setSetting('muted',!save.data.settings.muted);audio.settings.muted=save.data.settings.muted;
    event.currentTarget.textContent=audio.settings.muted?'UNMUTE ALL':'MUTE ALL';audio.apply();
  });
  document.addEventListener('pointerdown',()=>audio.unlock(),{once:true});
  document.addEventListener('keydown',event=>{
    if(event.code==='Space'){event.preventDefault();engine.togglePause();$('pause-button').innerHTML=engine.paused?'▶ <span>RESUME</span>':'Ⅱ <span>PAUSE</span>';}
    if(event.key==='Escape'){engine.cancelPlacement();if(engine.selectedTower)engine.selectTower(null);}
    if(/^[1-7]$/.test(event.key)){
      const type=towerKeys[Number(event.key)-1];
      if(engine.allowedTowers().includes(type)&&engine.money>=TOWERS[type].cost)engine.setPlacement(type);
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&!engine.paused)engine.togglePause(true);});
  document.addEventListener('pointerdown',event=>{
    if(!$('audio-popover').contains(event.target)&&event.target!==$('sound-toggle'))$('audio-popover').classList.add('hidden');
  });
}

function handleTowerAction(event) {
  const button=event.target.closest('[data-action]');if(!button)return;
  audio.unlock();audio.play('click');
  if(button.dataset.action==='upgrade')engine.upgradeTower();
  if(button.dataset.action==='sell')engine.sellTower();
  if(button.dataset.action==='close')engine.selectTower(null);
  if(button.dataset.action.startsWith('target-'))engine.setTargeting(button.dataset.action.slice(7));
}

renderMapOptions();
bindEvents();
setupGame({mapIndex:0,mode:'campaign',difficulty:save.data.difficulty});
engine.start();
