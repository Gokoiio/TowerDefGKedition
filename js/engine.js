import { MAPS, TOWERS, ENEMIES, getWave } from './data.js';

const W = 1000;
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
const targetingModes = ['first','strongest','closest'];

function segmentDistance(p,a,b) {
  const dx=b.x-a.x,dy=b.y-a.y, length=dx*dx+dy*dy;
  const t=length ? clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/length,0,1) : 0;
  return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));
}

export class GameEngine {
  constructor(canvas, callbacks={}) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d',{alpha:false});
    this.callbacks=callbacks; this.mapIndex=0; this.mode='campaign'; this.difficulty='standard'; this.speed=1;
    this.running=false; this.paused=false; this.lastFrame=0; this.elapsed=0; this.animTime=0;
    this.money=650; this.lives=20; this.score=0; this.wave=0; this.towers=[];
    this.enemies=[]; this.projectiles=[]; this.effects=[]; this.waveUnits=[]; this.spawnClock=0;
    this.waveActive=false; this.placement=null; this.selectedTower=null; this.nextId=1; this.gameOver=false;
    this.initialWaveUnits=0;
    this.challengeWaves=20; this.frame=this.frame.bind(this); this.resize();
    window.addEventListener('resize',()=>this.resize());
  }

  resize() {
    const rect=this.canvas.getBoundingClientRect(), dpr=Math.min(window.devicePixelRatio||1,2);
    if (!rect.width || !rect.height) return;
    this.worldWidth=rect.width;this.worldHeight=rect.height;
    this.canvas.width=Math.round(rect.width*dpr); this.canvas.height=Math.round(rect.height*dpr);
    this.ctx.setTransform(this.canvas.width/this.worldWidth,0,0,this.canvas.height/this.worldHeight,0,0);
    this.draw();
  }

  start() {
    if (this.running) return;
    this.running=true; this.lastFrame=performance.now(); requestAnimationFrame(this.frame);
  }

  reset({mapIndex=this.mapIndex,mode=this.mode,difficulty=this.difficulty}={}) {
    this.mapIndex=mapIndex; this.mode=mode; this.difficulty=difficulty; this.money=mode==='challenge'?420:650;
    this.lives=mode==='challenge'?16:20; this.score=0; this.wave=0; this.towers=[];
    this.enemies=[]; this.projectiles=[]; this.effects=[]; this.waveUnits=[]; this.waveActive=false;
    this.spawnClock=0; this.elapsed=0; this.selectedTower=null; this.placement=null; this.paused=false; this.gameOver=false;
    this.initialWaveUnits=0;
    this.callbacks.onUpdate?.(this.snapshot()); this.draw();
  }

  snapshot() {
    return {money:this.money,lives:this.lives,score:this.score,wave:this.wave,remaining:this.enemies.length+this.waveUnits.length,
      active:this.waveActive,paused:this.paused,
      progress:this.initialWaveUnits ? clamp(1-(this.enemies.length+this.waveUnits.length)/this.initialWaveUnits,0,1) : 0,
      towers:this.towers,selected:this.selectedTower,placement:this.placement,mode:this.mode,mapIndex:this.mapIndex,
      waveLimit:this.mode==='endless'?'∞':this.mode==='challenge'?this.challengeWaves:30};
  }

  emitUpdate() { this.callbacks.onUpdate?.(this.snapshot()); }

  togglePause(force) {
    this.paused=force===undefined?!this.paused:force;
    this.callbacks.onPause?.(this.paused); this.emitUpdate(); this.draw();
  }

  setSpeed(speed) { this.speed=speed; }

  startWave() {
    if (this.waveActive || this.paused || this.gameOver) return false;
    const next=this.wave+1, limit=this.mode==='challenge'?this.challengeWaves:30;
    if (this.mode!=='endless' && next>limit) return false;
    this.wave=next; this.waveUnits=getWave(next,this.mode,this.mapIndex);this.initialWaveUnits=this.waveUnits.length;
    this.waveActive=true; this.spawnClock=.25;
    this.callbacks.onWaveStart?.(next); this.emitUpdate(); this.draw(); return true;
  }

  allowedTowers() {
    return this.mode==='challenge' ? ['basic','rapid','ice'] : Object.keys(TOWERS);
  }

  canPlace(x,y) {
    if (x<24||x>this.worldWidth-24||y<24||y>this.worldHeight-24) return false;
    const map=MAPS[this.mapIndex], path=map.path.map(([px,py])=>({x:px*this.worldWidth,y:py*this.worldHeight}));
    for(let i=0;i<path.length-1;i++) if(segmentDistance({x,y},path[i],path[i+1])<52) return false;
    return this.towers.every(t=>distance({x,y},t)>=47);
  }

  setPlacement(type) { this.placement=type; this.selectedTower=null; this.emitUpdate(); this.draw(); }
  cancelPlacement() { this.placement=null; this.emitUpdate(); this.draw(); }
  selectTower(id) { this.placement=null; this.selectedTower=this.towers.find(t=>t.id===id)||null; this.emitUpdate(); this.draw(); }

  setTargeting(mode) {
    if(!this.selectedTower||!targetingModes.includes(mode))return false;
    this.selectedTower.targeting=mode;
    this.emitUpdate();this.draw();return true;
  }

  placeTower(type,x,y) {
    const data=TOWERS[type];
    if (!data || !this.allowedTowers().includes(type)) return false;
    if (this.money<data.cost) { this.callbacks.onMessage?.('Not enough gold for this defense.'); return false; }
    if (!this.canPlace(x,y)) { this.callbacks.onMessage?.('That spot is blocked. Choose open ground.'); return false; }
    this.money-=data.cost;
    const tower={id:this.nextId++,type,x,y,level:1,cooldown:.2,invested:data.cost,kills:0,
      targeting:type==='sniper'?'strongest':'first'};
    this.towers.push(tower); this.selectedTower=tower; this.placement=null;
    this.effects.push({type:'deploy',x,y,life:.55,max:.55,color:data.color,radius:type==='support'?TOWERS.support.range:34});
    this.callbacks.onSound?.('build'); this.callbacks.onAchievementCheck?.('build');
    this.emitUpdate(); this.draw(); return true;
  }

  upgradeTower() {
    const t=this.selectedTower;if(!t||t.level>=4)return false;
    const data=TOWERS[t.type], cost=data.upgrade[t.level-1];
    if(this.money<cost){this.callbacks.onMessage?.('Not enough gold to upgrade.');return false;}
    this.money-=cost;t.invested+=cost;t.level++;
    this.callbacks.onSound?.('upgrade');this.emitUpdate();this.draw();return true;
  }

  sellTower() {
    const t=this.selectedTower;if(!t)return false;
    const refund=Math.floor(t.invested*.65);
    this.money+=refund;this.towers=this.towers.filter(item=>item.id!==t.id);
    this.selectedTower=null;this.callbacks.onMessage?.(`Defense sold for ${refund} gold.`);
    this.callbacks.onSound?.('sell');this.emitUpdate();this.draw();return refund;
  }

  pointerMove(x,y) {
    if(!this.placement)return;
    this.pointer={x,y};this.draw();
  }

  pointerDown(x,y) {
    if(this.paused)return;
    if(this.placement){this.placeTower(this.placement,x,y);return;}
    const hit=[...this.towers].reverse().find(t=>distance({x,y},t)<27);
    if(hit){this.selectTower(hit.id);return;}
    this.selectTower(null);
  }

  getPathPosition(progress) {
    const pts=MAPS[this.mapIndex].path.map(([x,y])=>({x:x*this.worldWidth,y:y*this.worldHeight}));
    let remaining=progress,total=0;
    for(let i=0;i<pts.length-1;i++){
      const length=distance(pts[i],pts[i+1]);
      if(remaining<=length){const t=length?remaining/length:0;return{x:pts[i].x+(pts[i+1].x-pts[i].x)*t,y:pts[i].y+(pts[i+1].y-pts[i].y)*t};}
      remaining-=length;total+=length;
    }
    return pts[pts.length-1];
  }

  getPathLength() {
    const pts=MAPS[this.mapIndex].path;
    return pts.slice(1).reduce((sum,p,i)=>sum+Math.hypot((p[0]-pts[i][0])*this.worldWidth,(p[1]-pts[i][1])*this.worldHeight),0);
  }

  spawnEnemy(unit) {
    const data=ENEMIES[unit.type],factor=this.difficulty==='veteran'?1.24:this.difficulty==='relaxed'?.84:1;
    const hp=Math.round(data.hp*unit.hpScale*factor);
    this.enemies.push({id:this.nextId++,type:unit.type,hp,maxHp:hp,speed:data.speed*(1+Math.min(.2,this.wave*.003))*(this.difficulty==='veteran'?1.06:this.difficulty==='relaxed'?.94:1),
      reward:Math.round(data.reward*(1+Math.floor(this.wave/5)*.11)),armor:data.armor,progress:0,slowUntil:0,slowFactor:1,
      x:0,y:0,phase:Math.random()*6.28});
  }

  update(dt) {
    this.elapsed+=dt;this.animTime+=dt;
    if(this.waveActive){
      this.spawnClock-=dt;
      while(this.waveUnits.length&&this.spawnClock<=0){
        this.spawnEnemy(this.waveUnits.shift());this.spawnClock+=this.wave<=2?.8:.62;
      }
    }
    const pathLength=this.getPathLength(), survivors=[];
    for(const enemy of this.enemies){
      const speed=enemy.speed*(this.elapsed<enemy.slowUntil?enemy.slowFactor:1);
      enemy.progress+=speed*dt;const pos=this.getPathPosition(enemy.progress);enemy.x=pos.x;enemy.y=pos.y;
      if(enemy.progress>=pathLength){
        this.lives=Math.max(0,this.lives-(enemy.type==='boss'?5:1));
        this.effects.push({type:'leak',x:enemy.x,y:enemy.y,life:.5,max:.5});
        this.callbacks.onSound?.('leak');
        if(this.lives<=0){this.enemies=[];this.endGame('defeat');return;}
      }else survivors.push(enemy);
    }
    this.enemies=survivors;
    for(const tower of this.towers)this.updateTower(tower,dt);
    this.updateProjectiles(dt);
    this.effects=this.effects.filter(effect=>{effect.life-=dt;return effect.life>0;});
    if(this.waveActive&&!this.waveUnits.length&&!this.enemies.length){
      this.waveActive=false;
      const bonus=65+this.wave*9+(this.mode==='campaign'?20:0);
      this.money+=bonus;this.score+=Math.round((180+this.wave*45)*(this.mapIndex+1));
      this.callbacks.onSound?.('clear');
      this.callbacks.onWaveClear?.({wave:this.wave,bonus,score:this.score,final:this.mode==='campaign'?this.wave>=30:this.mode==='challenge'?this.wave>=this.challengeWaves:false});
    }
    this.emitUpdate();
  }

  towerStats(tower) {
    const d=TOWERS[tower.type];
    if(!d)return {range:0,damage:0,rate:.5,splash:0,slow:0,chain:0};
    const lv=(tower.level||1)-1;
    if(tower.type==='support')return {
      range:d.range+lv*14,rateBoost:d.rateBoost+lv*.04,rangeBoost:d.rangeBoost+lv*6
    };
    const support=this.towers
      .filter(other=>other.type==='support'&&distance(tower,other)<=this.towerStats(other).range)
      .sort((a,b)=>b.level-a.level)[0];
    const supportStats=support?this.towerStats(support):null;
    return {range:d.range+lv*8+(supportStats?.rangeBoost||0),
      damage:Math.round(d.damage*(1+lv*.48)),
      rate:d.rate*(1-lv*.095)/(1+(supportStats?.rateBoost||0)),
      splash:d.splash?d.splash+lv*9:0,
      slow:d.slow?Math.max(.25,d.slow-lv*.055):0,chain:d.chain?d.chain+Math.floor(lv/2):0};
  }

  updateTower(t,dt) {
    if(t.type==='support'||!TOWERS[t.type])return;
    t.cooldown=typeof t.cooldown==='number'?t.cooldown-dt:.05;
    const d=TOWERS[t.type],stats=this.towerStats(t);
    if(t.cooldown>0)return;
    const targets=this.enemies.filter(e=>distance(t,e)<=stats.range).sort((a,b)=>{
      if((t.targeting||'first')==='strongest')return b.hp-a.hp||b.progress-a.progress;
      if((t.targeting||'first')==='closest')return distance(t,a)-distance(t,b)||b.progress-a.progress;
      return b.progress-a.progress;
    });
    const target=targets[0];if(!target)return;
    t.cooldown=Math.max(.05,stats.rate||d.rate||.5);
    const speed=t.type==='cannon'?260:t.type==='sniper'?650:520;
    this.projectiles.push({x:t.x,y:t.y,targetId:target.id,targetX:target.x,targetY:target.y,speed,damage:stats.damage,type:t.type,
      color:d.projectile,splash:stats.splash,slow:stats.slow,chain:stats.chain,level:t.level});
    this.effects.push({type:'muzzle',x:t.x,y:t.y,life:.13,max:.13,color:d.color});
  }

  updateProjectiles(dt) {
    const still=[];
    for(const p of this.projectiles){
      const target=this.enemies.find(e=>e.id===p.targetId);
      if(target){p.targetX=target.x;p.targetY=target.y;}
      const dx=p.targetX-p.x,dy=p.targetY-p.y,len=Math.hypot(dx,dy),step=p.speed*dt;
      if(len<=step+8){
        if(target)this.hitEnemy(target,p);
        else if(p.type==='cannon')this.effects.push({type:'blast',x:p.targetX,y:p.targetY,life:.35,max:.35,color:p.color,radius:p.splash});
      }else{p.x+=dx/len*step;p.y+=dy/len*step;still.push(p);}
    }
    this.projectiles=still;
  }

  hitEnemy(target,p) {
    const damage=Math.max(1,Math.round(p.damage*(1-target.armor)));
    if(p.type==='cannon'){
      const radius=p.splash+(p.level-1)*8;
      for(const enemy of this.enemies)if(distance(target,enemy)<=radius)this.damageEnemy(enemy,Math.max(1,Math.round(damage*(enemy===target?1:.66))),p.type);
      this.effects.push({type:'blast',x:target.x,y:target.y,life:.38,max:.38,color:p.color,radius});
      this.callbacks.onSound?.('blast');
    }else if(p.type==='lightning'){
      const hit=[target],others=this.enemies.filter(e=>e!==target&&distance(e,target)<96).sort((a,b)=>distance(a,target)-distance(b,target));
      hit.push(...others.slice(0,Math.max(0,p.chain-1)));
      hit.forEach((enemy,i)=>{this.damageEnemy(enemy,Math.round(damage*(i===0?1:.72)),p.type);this.effects.push({type:'arc',x:enemy.x,y:enemy.y,fromX:i?hit[i-1].x:p.x,fromY:i?hit[i-1].y:p.y,life:.18,max:.18,color:p.color});});
      this.callbacks.onSound?.('zap');
    }else{
      this.damageEnemy(target,damage,p.type);
      if(p.slow){target.slowUntil=this.elapsed+1.6;target.slowFactor=Math.max(.35,1-p.slow);}
      this.effects.push({type:'impact',x:target.x,y:target.y,life:.16,max:.16,color:p.color});
      this.callbacks.onSound?.('shot');
    }
  }

  damageEnemy(enemy,damage) {
    if(!this.enemies.includes(enemy))return;
    enemy.hp-=damage;
    if(enemy.hp<=0){
      this.enemies=this.enemies.filter(e=>e!==enemy);this.money+=enemy.reward;this.score+=enemy.type==='boss'?500:enemy.type==='tank'?48:24;
      this.effects.push({type:'death',x:enemy.x,y:enemy.y,life:.35,max:.35,color:ENEMIES[enemy.type].color});
      const nearby=this.towers.filter(t=>t.type!=='support'&&distance(t,enemy)<TOWERS[t.type].range+20)
        .sort((a,b)=>distance(a,enemy)-distance(b,enemy))[0];
      if(nearby)nearby.kills++;
      this.callbacks.onEnemyKilled?.(enemy.type);this.callbacks.onSound?.('kill');
    }
  }

  endGame(result) {
    this.waveActive=false;this.waveUnits=[];this.projectiles=[];this.gameOver=true;this.paused=true;
    this.callbacks.onPause?.(true);
    this.callbacks.onGameEnd?.({result,wave:this.wave,score:this.score,lives:this.lives,mapIndex:this.mapIndex,mode:this.mode});
    this.emitUpdate();
  }

  frame(now) {
    if(!this.running)return;
    let dt=Math.min(.05,(now-this.lastFrame)/1000||0);this.lastFrame=now;
    if(!this.paused){dt*=this.speed;this.update(dt);}
    this.draw();requestAnimationFrame(this.frame);
  }

  draw() {
    if(!this.ctx)return;
    const c=this.ctx,cw=this.worldWidth,ch=this.worldHeight;c.save();c.setTransform(this.canvas.width/cw,0,0,this.canvas.height/ch,0,0);
    const terrain=MAPS[this.mapIndex].colors?.terrain||['#83a96b','#789b60','#698d5b'];
    const bg=c.createLinearGradient(0,0,cw,ch);bg.addColorStop(0,terrain[0]);bg.addColorStop(.55,terrain[1]);bg.addColorStop(1,terrain[2]);
    c.fillStyle=bg;c.fillRect(0,0,cw,ch);
    this.drawTerrain(c);this.drawPath(c);this.drawLandmarks(c);
    if(this.placement){
      for(let y=24;y<ch-24;y+=48)for(let x=24;x<cw-24;x+=48){
        const valid=this.canPlace(x,y);
        c.fillStyle=valid?'#e7f2b818':'#f2785c12';c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fill();
      }
      const p=this.pointer||{x:cw/2,y:ch/2},tower=TOWERS[this.placement],valid=this.canPlace(p.x,p.y);
      c.beginPath();c.arc(p.x,p.y,tower.range,0,Math.PI*2);c.fillStyle=valid?'#d8f6a31c':'#f38b6920';c.fill();
      c.strokeStyle=valid?'#e0f6a6aa':'#fa9577bb';c.lineWidth=2;c.stroke();
      c.globalAlpha=.72;this.drawTower(c,{...p,type:this.placement,level:1},true);c.globalAlpha=1;
    }
    for(const tower of this.towers){
      if(tower.type==='support'){
        const stats=this.towerStats(tower),pulse=.5+.5*Math.sin(this.animTime*3+tower.id);
        c.beginPath();c.arc(tower.x,tower.y,stats.range,0,Math.PI*2);
        c.fillStyle=`rgba(131,215,195,${.025+pulse*.018})`;c.fill();
        c.strokeStyle=`rgba(178,243,223,${.18+pulse*.18})`;c.lineWidth=1.5;c.setLineDash([7,9]);
        c.lineDashOffset=-this.animTime*10;c.stroke();c.setLineDash([]);
        c.beginPath();c.arc(tower.x,tower.y,stats.range*(.55+pulse*.04),0,Math.PI*2);
        c.strokeStyle='rgba(178,243,223,.08)';c.lineWidth=1;c.stroke();
      }
    }
    for(const t of this.towers)if(this.selectedTower?.id===t.id){
      const stats=this.towerStats(t);c.beginPath();c.arc(t.x,t.y,stats.range,0,Math.PI*2);
      c.fillStyle='#d5f09b12';c.fill();c.strokeStyle='#e2f5b277';c.setLineDash([6,7]);c.lineWidth=1.5;c.stroke();c.setLineDash([]);
    }
    this.drawEnemies(c);this.drawTowers(c);this.drawProjectiles(c);this.drawEffects(c);
    c.restore();
  }

  drawTerrain(c) {
    const palette=MAPS[this.mapIndex].colors;
    for(let i=0;i<115;i++){
      const x=(i*173+37)%this.worldWidth,y=(i*251+19)%this.worldHeight,r=8+(i*13%22);
      c.fillStyle=i%3===0?`${palette?.flower||'#b4c879'}13`:i%3===1?`${palette?.rock||'#304d32'}14`:`${palette?.pathDash||'#e0d698'}13`;
      c.beginPath();c.ellipse(x,y,r*1.35,r*.65,(i%7)*.4,0,Math.PI*2);c.fill();
    }
    for(let i=0;i<42;i++){
      const x=(i*239+63)%this.worldWidth,y=(i*137+87)%this.worldHeight;
      if(this.nearPath(x,y,57))continue;
      if(i%4===0){
        c.fillStyle=palette?.rock||'#53654c';c.beginPath();c.ellipse(x,y+3,10,5,0,0,Math.PI*2);c.fill();
        c.fillStyle=palette?.pathDash||'#a1a48a';c.beginPath();c.ellipse(x-2,y,7,5,-.4,0,Math.PI*2);c.fill();
        c.fillStyle=palette?.flower||'#c2c0a3';c.beginPath();c.ellipse(x+3,y-1,4,3,.4,0,Math.PI*2);c.fill();
      }else{
        c.fillStyle=palette?.pathDash|| (i%2?'#e6d887':'#ebf0ce');c.beginPath();c.arc(x,y,2,0,Math.PI*2);c.fill();
        c.fillStyle=palette?.flower||'#d87c68';c.beginPath();c.arc(x+5,y+2,1.5,0,Math.PI*2);c.fill();
      }
    }
  }

  nearPath(x,y,padding) {
    const pts=MAPS[this.mapIndex].path.map(([px,py])=>({x:px*this.worldWidth,y:py*this.worldHeight}));
    return pts.slice(1).some((p,i)=>segmentDistance({x,y},pts[i],p)<padding);
  }

  drawPath(c) {
    const palette=MAPS[this.mapIndex].colors;
    const pts=MAPS[this.mapIndex].path.map(([x,y])=>[x*this.worldWidth,y*this.worldHeight]);
    c.lineCap='round';c.lineJoin='round';c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.strokeStyle=palette?.pathBorder||'#4f6148';c.lineWidth=70;c.stroke();
    c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=palette?.pathEdge||'#c9a96b';c.lineWidth=60;c.stroke();
    c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=palette?.pathFill||'#d5bb82';c.lineWidth=49;c.stroke();
    c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=palette?.pathDash||'#ead69e55';c.lineWidth=2;c.setLineDash([2,12]);c.stroke();c.setLineDash([]);
    for(let i=0;i<pts.length-1;i++){
      const [x,y]=pts[i], [nx,ny]=pts[i+1],len=Math.hypot(nx-x,ny-y);
      for(let d=30;d<len;d+=68){const px=x+(nx-x)*d/len,py=y+(ny-y)*d/len;
        c.fillStyle=palette?.debris?`${palette.debris}60`:'#987e5160';c.beginPath();c.ellipse(px+9,py+10,9,3,.2,0,Math.PI*2);c.fill();}
    }
  }

  drawLandmarks(c) {
    const pts=MAPS[this.mapIndex].path, start={x:pts[0][0]*this.worldWidth,y:pts[0][1]*this.worldHeight},end={x:pts.at(-1)[0]*this.worldWidth,y:pts.at(-1)[1]*this.worldHeight};
    c.save();c.translate(start.x,start.y);c.fillStyle='#5e4937';c.fillRect(-18,-31,36,37);
    c.fillStyle='#df6257';c.beginPath();c.moveTo(-25,-29);c.lineTo(0,-48);c.lineTo(25,-29);c.closePath();c.fill();
    c.fillStyle='#e4d2a0';c.fillRect(-5,-19,10,18);c.fillStyle='#e9cf79';c.beginPath();c.arc(0,-51,4,0,Math.PI*2);c.fill();c.restore();
    c.save();c.translate(end.x,end.y);
    c.fillStyle='#375540';c.beginPath();c.arc(0,0,31,0,Math.PI*2);c.fill();
    c.fillStyle='#84c997';c.beginPath();c.arc(0,0,23,0,Math.PI*2);c.fill();
    c.fillStyle='#dff4bd';c.beginPath();c.arc(0,0,13,0,Math.PI*2);c.fill();
    c.fillStyle='#558b73';c.beginPath();c.arc(0,0,7,0,Math.PI*2);c.fill();c.restore();
  }

  drawTower(c,t,ghost=false) {
    const d=TOWERS[t.type],r=14+(t.level-1)*1.5;
    c.save();c.translate(t.x,t.y);
    c.fillStyle='#293f38';c.beginPath();c.ellipse(2,7,r+5,r*.72,0,0,Math.PI*2);c.fill();
    c.fillStyle='#81905a';c.beginPath();c.arc(0,3,r+2,0,Math.PI*2);c.fill();
    c.fillStyle=ghost?'#4b6850':d.color;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();
    c.strokeStyle='#f6f0cb99';c.lineWidth=2;c.stroke();
    c.fillStyle='#33453b';c.beginPath();c.arc(0,0,r*.59,0,Math.PI*2);c.fill();
    c.fillStyle=d.color;c.font=`bold ${r+1}px sans-serif`;c.textAlign='center';c.textBaseline='middle';c.fillText(d.icon,0,1);
    if(t.type==='support'){
      c.strokeStyle='#e8fff3';c.lineWidth=1.5;c.beginPath();c.arc(0,0,r*.78,0,Math.PI*2);c.stroke();
    }
    c.fillStyle='#25382e';c.fillRect(-10,r+6,20,7);c.fillStyle='#e1d587';c.fillRect(-9,r+7,18*t.level/4,5);
    if(this.selectedTower?.id===t.id){c.strokeStyle='#f5f2b5';c.lineWidth=2;c.beginPath();c.arc(0,0,r+5,0,Math.PI*2);c.stroke();}
    c.restore();
  }

  drawTowers(c) { for(const t of this.towers)this.drawTower(c,t); }

  drawEnemies(c) {
    for(const e of this.enemies){
      const d=ENEMIES[e.type],r=e.type==='boss'?18:e.type==='tank'?13:e.type==='armored'?11:9;
      const bob=Math.sin(this.animTime*7+e.phase)*1.4;
      c.fillStyle='#26362c77';c.beginPath();c.ellipse(e.x,e.y+r+4, r+4,4,0,0,Math.PI*2);c.fill();
      c.fillStyle=d.color;c.beginPath();
      if(e.type==='fast'||e.type==='swarm'){c.moveTo(e.x,e.y-r);c.lineTo(e.x+r,e.y);c.lineTo(e.x,e.y+r);c.lineTo(e.x-r,e.y);c.closePath();}
      else c.arc(e.x,e.y+bob,r,0,Math.PI*2);
      c.fill();c.strokeStyle=e.type==='boss'?'#ffdab1':'#453f34';c.lineWidth=e.type==='boss'?3:1.5;c.stroke();
      if(e.type==='armored'){c.strokeStyle='#e2d4eb';c.lineWidth=2;c.beginPath();c.arc(e.x,e.y+bob,r-3,Math.PI,Math.PI*2);c.stroke();}
      if(e.type==='boss'){c.fillStyle='#ffdfab';c.beginPath();c.arc(e.x,e.y-2,4,0,Math.PI*2);c.fill();}
      const bw=e.type==='boss'?48:26,bh=e.type==='boss'?5:3.5,bx=e.x-bw/2,by=e.y-r-10;
      c.fillStyle='#253a34';c.fillRect(bx,by,bw,bh);c.fillStyle=e.hp/e.maxHp>.5?'#9bd68a':'#ed8275';c.fillRect(bx,by,bw*clamp(e.hp/e.maxHp,0,1),bh);
      if(e.type==='boss'){c.strokeStyle='#fff0c388';c.lineWidth=1;c.strokeRect(bx-.5,by-.5,bw+1,bh+1);}
    }
  }

  drawProjectiles(c) {
    for(const p of this.projectiles){
      c.save();
      c.strokeStyle=p.color+'55';c.lineWidth=p.type==='sniper'?4:2;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(p.targetX,p.targetY);c.stroke();
      c.globalAlpha=.16;c.strokeStyle=p.color;c.lineWidth=p.type==='sniper'?8:5;c.stroke();c.restore();
      c.fillStyle=p.color;c.beginPath();c.arc(p.x,p.y,p.type==='cannon'?5:3,0,Math.PI*2);c.fill();
    }
  }

  drawEffects(c) {
    for(const e of this.effects){
      const f=1-e.life/e.max;
      if(e.type==='deploy'){
        c.globalAlpha=1-f;
        c.strokeStyle=e.color;c.lineWidth=3*(1-f)+1;c.beginPath();
        c.arc(e.x,e.y,(e.radius||34)*(1-f*.55),0,Math.PI*2);c.stroke();
        c.globalAlpha=1;
      }else if(e.type==='arc'){
        c.strokeStyle=e.color;c.lineWidth=3*(1-f);c.beginPath();c.moveTo(e.fromX,e.fromY);
        const dx=e.x-e.fromX,dy=e.y-e.fromY;
        for(let i=1;i<5;i++){const t=i/5;c.lineTo(e.fromX+dx*t+(Math.random()-.5)*12,e.fromY+dy*t+(Math.random()-.5)*12);}
        c.lineTo(e.x,e.y);c.stroke();
      }else if(e.type==='blast'){
        c.globalAlpha=1-f;c.fillStyle=e.color;c.beginPath();c.arc(e.x,e.y,(e.radius||28)*(.45+f*.65),0,Math.PI*2);c.fill();
        c.strokeStyle='#ffe2a5';c.lineWidth=2;c.stroke();c.globalAlpha=1;
      }else{
        c.globalAlpha=1-f;
        c.fillStyle=e.color||'#fff';c.beginPath();c.arc(e.x,e.y,(e.type==='death'?16:8)*(f+.25),0,Math.PI*2);c.fill();c.globalAlpha=1;
      }
    }
  }
}
