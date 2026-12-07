import { Mesh, Vector3 } from 'three';
import { waveSurface } from '../src/fx/WaveSurface.js';
import { newWave, stepWave, WaveAim, WAVE, waveHits, wavePush, waveTouch } from '../src/game/WaveAttack.js';
import { waveSource } from '../src/game/WaveSource.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { BLOCK } from '../src/world/Terrain.js';

const NEAR=14;
const vector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const waiting=w=>w&&(w.phase==='rise'||w.phase==='aim');
const key=(by,id)=>by+':'+id;

export function waveWater(api,point) {
    const topLayer=(x,z)=>Math.floor(api.groundH(x,z));
    const voxels={
        topLayer,
        get:(x,y,z)=>api.waterAt(x,z)&&y<=0&&y>topLayer(x,z)?BLOCK.WATER:BLOCK.AIR,
    };
    return !!api.waterAt(point.x,point.z)&&!!waveSource(voxels,point);
}

export class OpushkaWave {
    constructor(spells, catalog) {
        this.spells=spells;
        this.api=spells.api;
        this.catalog=catalog;
        this.waves=new Map();
        this.impacts=new Map();
        this.clock=0;
        this.env={
            surface:(x,z)=>{
                const water=this.api.waterAt(x,z);
                return {water,y:water ? 0 : this.api.groundH(x,z)};
            },
            solid:(x,y,z)=>this.api.solid(x,y,z)>.03||this.api.village()?.solidAt(x,y,z)||
                this.spells.breakthrough?.blocks(x,y,z,.04,.12),
        };
    }

    cast(name) {
        const S=this.spells,me=S._myId(),net=this.api.net(),P=this.api.player();
        if(this.pending||this.active(me))return;
        const primary=this.api.wandHand?.()||'R';
        const side=this.api.wandHeld?.()?primary:[primary,primary==='R'?'L':'R'].find(hand=>this.api.armRaised(hand)!==false);
        const grip=side&&S.waterGrip(side);
        if(!grip){this.api.hud('Поднимите руку и покажите на воду');return;}
        const {p,d}=grip;
        let source=null;
        for(let distance=.5;distance<NEAR;distance+=.5){
            const at=p.clone().addScaledVector(d,distance);
            if(this.api.solid(at.x,at.y,at.z)>.025)break;
            if(at.y<=.08&&this.api.waterAt(at.x,at.z)){source=at.setY(0);break;}
        }
        if(!source||!waveWater(this.api,source)||S._worldHit(p,source,0)){
            this.api.hud('Покажите на реку, озеро или океан рядом');return;
        }
        const cost=S.noHarm?0:SPELL_COST[name];
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        const dir=source.clone().sub(P.pos).setY(0);
        if(dir.lengthSq()<.09)dir.set(d.x,0,d.z);
        if(dir.lengthSq()<.09)dir.set(-Math.sin(P.yaw),0,-Math.cos(P.yaw));
        dir.normalize();
        const data={id:++S._seq,name,at:source.toArray(),dir:dir.toArray(),by:me};
        S.mana-=cost;
        if(net?.isClient){
            this.pending={id:data.id,side,from:d,cost};
            net.send({t:'opwave',mode:'ask',data});
        }else{
            this.start(data,side,d);
            net?.send({t:'opwave',mode:'raise',data});
        }
    }

    valid(data) {
        return Number.isSafeInteger(data?.id)&&this.catalog[data.name]?.kind==='wave'&&vector(data.at)&&vector(data.dir)&&
            Math.abs(data.at[1])<.06&&this.direction(data.dir);
    }

    direction(dir) {
        return vector(dir)&&Math.abs(dir[1])<.02&&Math.abs(Math.hypot(dir[0],dir[2])-1)<.03;
    }

    message(m,net) {
        const data=m.data,S=this.spells;
        if(net.isHost&&m.from){
            if(m.mode==='ask'&&this.valid(data)){
                if(this.waves.has(key(m.from,data.id)))return;
                const body=S._bodyOf(m.from),point=new Vector3(...data.at);
                if(this.active(m.from)||!body||body.distanceToSquared(point)>(NEAR+2)**2||!waveWater(this.api,point)||
                    S._worldHit(body.clone().add(new Vector3(0,1.28,0)),point,0)){
                    net.sendTo(m.from,{t:'opwave',mode:'reject',from:'H',id:data.id});return;
                }
                const raised={...data,by:m.from};
                this.start(raised);
                net.send({t:'opwave',mode:'raise',data:raised});
                return;
            }
            const w=this.waves.get(key(m.from,m.id));
            if(!waiting(w))return;
            if(!this.command(w,m.mode,m.dir))return;
            net.send({t:'opwave',mode:m.mode,id:m.id,dir:m.dir,by:m.from});
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending?.id===m.id&&this.pending){this.refund();return;}
        if(m.mode==='raise'&&this.valid(data)&&typeof data.by==='string'){
            const mine=data.by===S._myId()&&this.pending?.id===data.id?this.pending:null;
            this.start(data,mine?.side,mine?.from);
            if(mine)this.pending=null;
            return;
        }
        if(m.mode==='hit'&&m.who===S._myId()&&this.catalog[m.name]?.kind==='wave'&&this.direction(m.dir)&&
            Number.isSafeInteger(m.id)&&Number.isFinite(m.push)&&m.push>=0&&m.push<=40&&Number.isFinite(m.up)&&m.up>=0&&m.up<=6){
            const id=key(m.by,m.id);
            if(this.impacts.has(id))return;
            this.impacts.set(id,this.clock);
            S.hurtMe(m.name,new Vector3(...m.dir),m.by,{hp:0,push:m.push,up:m.up});
            return;
        }
        const w=this.waves.get(key(m.by,m.id));
        if(waiting(w))this.command(w,m.mode,m.dir);
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Волну не удалось поднять');
    }

    start(data,side,from) {
        const id=key(data.by,data.id);
        if(this.waves.has(id))return;
        const origin=new Vector3(...data.at),[dx,,dz]=data.dir;
        const w=newWave(data.name,data.by,origin,dx,dz);
        const {geometry,material,uniforms}=waveSurface(),mesh=new Mesh(geometry,material);
        mesh.frustumCulled=false;
        mesh.renderOrder=6;
        w.id=data.id;
        w.mesh=mesh;
        w.uniforms=uniforms;
        w.spray=0;
        this.api.scene.add(mesh);
        this.waves.set(id,w);
        this.spells.sound('splash',origin,.69);
        if(side){
            w.aim=new WaveAim(Math.atan2(dx,dz),from);
            w.side=side;
            w.netT=0;
            this.api.hud('Покажите, куда направить волну, и толкните рукой или задержите её');
            this.spells._succeeded(w.name);
        }
    }

    remove(w) {
        w.mesh.removeFromParent();
        w.mesh.material.dispose();
        this.waves.delete(key(w.by,w.id));
    }

    active(who) {
        for(const w of this.waves.values())if(w.by===who&&waiting(w))return w;
        return null;
    }

    command(w,mode,dir) {
        if(mode==='drop'){
            w.h0=w.h;
            w.phase='fall';
            w.t=0;
            return true;
        }
        if(!['aim','go'].includes(mode)||!this.direction(dir))return false;
        [w.tdx,,w.tdz]=dir;
        if(mode==='go'){
            w.dx=w.tdx;w.dz=w.tdz;
            w.phase='roll';
            w.t=0;
            this.spells.sound('gust',new Vector3(w.x,w.base,w.z),.75);
        }
        return true;
    }

    send(w,mode,dir,net) {
        if(!this.command(w,mode,dir))return;
        net?.send({t:'opwave',mode,id:w.id,dir,by:w.by});
    }

    stop() {
        const w=this.active(this.spells._myId());
        if(!w)return;
        this.send(w,'drop',null,this.api.net());
    }

    aim(w,dt,net) {
        const S=this.spells,grip=S.waterGrip(w.side);
        const wand=this.api.wandHeld?.()&&w.side===this.api.wandHand?.();
        const raised=grip&&(wand||this.api.armRaised(w.side)!==false)&&!S.me.dead&&!this.api.rig()?.limp;
        if(w.phase==='rise')return;
        const decision=w.aim.step(dt,{raised,dir:grip?.d,hand:grip?.p});
        const dir=[Math.sin(w.aim.yaw),0,Math.cos(w.aim.yaw)];
        if(decision){
            this.send(w,decision,dir,net);
        }else if((w.netT-=dt)<=0){
            w.netT=WAVE.NET_AIM;
            this.send(w,'aim',dir,net);
        }else this.command(w,'aim',dir);
    }

    update(dt) {
        this.clock+=dt;
        const S=this.spells,net=this.api.net();
        if(this.pending&&!net?.isClient)this.refund();
        for(const [id,at] of this.impacts)if(this.clock-at>15)this.impacts.delete(id);
        for(const w of this.waves.values()){
            stepWave(w,dt,this.env);
            if(w.phase==='gone'){this.remove(w);continue;}
            if(waiting(w)){
                if(w.aim)this.aim(w,dt,net);
                else if(net?.isHost&&w.age>WAVE.RISE+WAVE.MAX_HOLD+.3)this.send(w,'drop',null,net);
            }
            const point=new Vector3(w.x,w.base+.25,w.z);
            if(waveHits(w)){
                if(!net?.isClient)this.hit(w,point,net);
                S.extinguishWhere(at=>waveTouch(w,at)>0&&!S._worldHit(point,at,0));
            }
            this.draw(w,dt,point);
        }
    }

    draw(w,dt,point) {
        const uniforms=w.uniforms,span=uniforms.uBases.value;
        uniforms.uWave.value.set(w.h,w.curl,this.clock,w.phase==='break' ? .76 : .12);
        uniforms.uPlace.value.set(w.x,w.z,w.dx,w.dz);
        uniforms.uWidth.value=w.F.width;
        for(let i=0;i<span.length;i++){
            const side=(i/(span.length-1)-.5)*w.F.width;
            const surface=waiting(w)||w.phase==='fall'?w.o.y:this.env.surface(w.x-side*w.dz,w.z+side*w.dx).y;
            span[i]+=(surface-span[i])*Math.min(1,dt*10);
        }
        w.mesh.visible=w.h>.015;
        if(waveHits(w)&&(w.spray-=dt)<=0){
            w.spray=.24;
            if(w.water)this.spells.waterBurst(point,Math.min(1.15,w.h*.4),.24);
            for(let i=0;i<12;i++){
                const cross=(Math.random()-.5)*w.F.width;
                const at=point.clone().add(new Vector3(-w.dz*cross,w.h*.65,w.dx*cross));
                const v=new Vector3(w.dx*(1+Math.random()*2),Math.random()*2,w.dz*(1+Math.random()*2));
                this.spells.glow.spawn(at,v,0xd4f7ff,.035,.48,{grav:6,drag:.85});
            }
        }
    }

    hit(w,point,net) {
        const S=this.spells,dir=new Vector3(w.dx,0,w.dz);
        for(const target of S._targets()){
            const who=target.id??target.pg??S._myId();
            const k=waveTouch(w,target.c);
            if(!k||w.hit.has(who)||S._worldHit(point,target.c,0)||S._shieldHit(point,target.c,w.by))continue;
            w.hit.add(who);
            const v=wavePush(w,k),up=v.y,push=Math.hypot(v.x,v.z);
            if((target.kind==='me'||target.kind==='friend')&&S.boards?.stableUnderWave(who,dir,push))continue;
            if(target.kind==='me')S.hurtMe(w.name,dir,w.by,{hp:0,push,up});
            if(target.kind==='friend')net?.sendTo(who,{t:'opwave',mode:'hit',from:'H',who,by:w.by,id:w.id,name:w.name,dir:dir.toArray(),up,push});
            if(target.kind==='resident')this.api.village().hit(target.npc,0,dir,w.by,{push,up,stun:this.catalog[w.name].stun,hostile:true});
            if(target.kind==='pig'){
                target.pg.vel.addScaledVector(dir,push).setY(up);
                target.pg.ko=Math.max(target.pg.ko||0,1.3);
                target.pg.state='ko';
            }
        }
        this.api.blowItems?.((at,entry)=>{
            if(w.hit.has(entry))return null;
            const k=waveTouch(w,at);
            if(!k||S._worldHit(point,at,0))return null;
            w.hit.add(entry);
            return wavePush(w,k).multiplyScalar(.38);
        });
    }
}
