import * as THREE from 'three';
import { PART, inWindow, turnAxis, windowCells } from '../src/game/WaterPart.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';

export const WATER_PART_VIEW_LIMIT=8;
const name='WaterPart',closeTime=.38,sendInterval=.12,wallInterval=.10;
const vec=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const clamp01=value=>Math.max(0,Math.min(1,value));

export class OpushkaWaterPart {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.runs=new Map();
        this.latest=new Map();
        this.clock=0;
        this.wallTime={value:0};
        this.pending=null;
    }

    get mine() {const run=this.runs.get(this.spells._myId());return run&&run.closedAt==null?run:null;}

    direction(grip) {
        if(!grip||grip.d.lengthSq()<.8)return null;
        const pitch=Math.asin(Math.max(-1,Math.min(1,grip.d.y)));
        if(pitch<PART.PITCH_MIN||pitch>PART.PITCH_MAX)return null;
        return new THREE.Vector3(grip.d.x,0,grip.d.z).normalize();
    }

    candidate(side=this.api.wandHand?.()||'R') {
        const {spells:S,api}=this,wand=side===(api.wandHand?.()||'R')&&api.wandHeld?.();
        if(!wand&&api.element?.()!=='water'||api.armRaised(side)===false)return null;
        const grip=S.waterGrip(side),axis=this.direction(grip);
        return axis?{side,grip,axis}:null;
    }

    waterAhead(p,d) {
        let wet=0;
        for(const c of windowCells(p.x,p.z,d.x,d.z))
            if(this.api.rawWaterAt(c.x,c.z)&&++wet>=PART.NEED_COLS)return true;
        return false;
    }

    cast() {
        const {spells:S,api}=this,P=api.player(),net=api.net();
        if(this.mine||this.pending){api.hud('Вода уже расступается. Скажите «Стоп», чтобы сомкнуть её');return;}
        if(this.runs.size>=WATER_PART_VIEW_LIMIT&&!this.runs.has(S._myId())){api.hud('Слишком много проходов уже открыто');return;}
        if(P.swimming||P.flying){api.hud('Встаньте на берег или на дно и направьте палочку на воду');return;}
        const primary=api.wandHand?.()||'R',aim=this.candidate(primary)||this.candidate(primary==='L'?'R':'L');
        if(!aim){api.hud('Направьте поднятую палочку или руку мага воды вперёд');return;}
        if(!this.waterAhead(P.pos,aim.axis)){api.hud('Направьте палочку на воду озера, реки или моря');return;}
        const cost=S.noHarm?0:SPELL_COST[name]*elementK(api.element(),name);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        const id=++S._seq;
        S.mana-=cost;
        S.noteInvisibleAction(S._myId());
        if(net?.isClient){
            this.pending={id,cost,until:this.clock+6,side:aim.side};
            net.send({t:'opwaterpart',mode:'ask',id,o:aim.grip.p.toArray(),d:aim.grip.d.toArray()});
            return;
        }
        this.start(S._myId(),id,P.pos,aim.axis,aim.side);
    }

    start(by,id,p,d,side) {
        const run=this.begin({by,id,p:p.toArray(),d:d.toArray(),age:0},side);
        this.api.net()?.send({t:'opwaterpart',mode:'start',by,id,p:p.toArray(),d:d.toArray(),age:0});
        return run;
    }

    begin(data,side=null) {
        const old=this.runs.get(data.by);
        if(old?.id===data.id)return old;
        if(old)this.remove(old);
        const axis=new THREE.Vector3(...data.d),p=new THREE.Vector3(...data.p);
        const run={by:data.by,id:data.id,p,axis,desired:axis.clone(),side,age:data.age,
            closedAt:null,nextWall:0,nextSend:0,award:false,low:false,wetAt:this.clock+.22,waitPose:this.clock+2};
        this.runs.set(run.by,run);
        if(run.by===this.spells._myId())this.api.hud('Вода расступается. Идите вперёд, за вами она сомкнётся');
        return run;
    }

    shape(run) {
        const close=run.closedAt==null?1:1-clamp01((this.clock-run.closedAt)/closeTime);
        const reach=run.age*PART.WAVE;
        return {ahead:Math.min(PART.AHEAD,reach)*close,behind:Math.min(PART.BEHIND,reach)*close,
            half:Math.min(PART.WIDTH*.5,reach)*close};
    }

    dryAt(x,z,except=null) {
        for(const run of this.runs.values()){
            if(run===except)continue;
            const {ahead,behind,half}=this.shape(run);
            if(half>.015&&inWindow(run.p.x,run.p.z,run.axis.x,run.axis.z,x,z,half*2,ahead,behind))return true;
        }
        return false;
    }

    stop(why='stop') {
        const run=this.mine;
        if(!run){
            if(!this.pending)return false;
            this.api.net()?.send({t:'opwaterpart',mode:'stop',id:this.pending.id});
            this.refund();
            return true;
        }
        this.close(run);
        this.api.net()?.send({t:'opwaterpart',mode:'stop',by:run.by,id:run.id});
        if(why==='mana')this.api.hud('Мана закончилась. Вода смыкается');
        else if(why==='stop')this.api.hud('Вода смыкается');
        return true;
    }

    close(run) {
        if(run.closedAt!=null)return;
        run.closedAt=this.clock;
        this.spells.sound('splash',run.p,.7);
    }

    remove(run) {
        this.runs.delete(run.by);
        if(!run.wall)return;
        run.wall.removeFromParent();
        run.wall.geometry.dispose();
        run.wall.material.dispose();
    }

    update(dt) {
        this.clock+=dt;
        this.wallTime.value=this.clock;
        const {spells:S,api}=this,net=api.net(),me=S._myId();
        if(this.pending&&(!net?.isClient||this.clock>this.pending.until))this.stop('timeout');
        if(!this.runs.size&&!this.visibleMasks)return false;
        for(const run of this.runs.values()){
            run.age+=dt;
            if(run.closedAt!=null){
                if(this.clock>=run.closedAt+closeTime){this.remove(run);continue;}
            }else{
                const peer=run.by!==me?api.remotes().get(run.by):null;
                const p=run.by===me?api.player().pos:peer?.P.pos;
                if((!p&&this.clock>=run.waitPose)||peer?.dead||run.age>=PART.MAX_T){this.close(run);continue;}
                if(p)run.p.copy(p);
                if(run.by===me)this.updateMine(run,dt,net);
                else this.turn(run,dt);
            }
            if(this.clock>=run.nextWall){run.nextWall=this.clock+wallInterval;this.wall(run);}
        }
        this.renderMasks();
        return !!this.mine;
    }

    turn(run,dt) {
        const {ax,az}=turnAxis(run.axis.x,run.axis.z,run.desired.x,run.desired.z,PART.TURN*dt);
        run.axis.set(ax,0,az);
    }

    updateMine(run,dt,net) {
        const {spells:S,api}=this;
        const drain=S.noHarm?0:PART.DRAIN*elementK(api.element(),name)*dt;
        if(S.me.dead||S.me.stun>0||S.me.frozen>0||S.imperius?.mine||api.player().flying){this.stop('interrupted');return;}
        if(!S.noHarm&&S.mana<=drain){S.mana=0;this.stop('mana');return;}
        S.mana-=drain;
        const aim=this.candidate(run.side);
        if(aim)run.desired.copy(aim.axis);
        this.turn(run,dt);
        if(net&&this.clock>run.nextSend&&(!run.sentAxis||run.sentAxis.distanceToSquared(run.axis)>.0004)){
            run.nextSend=this.clock+sendInterval;
            (run.sentAxis??=new THREE.Vector3()).copy(run.axis);
            net.send({t:'opwaterpart',mode:'aim',by:run.by,id:run.id,d:run.axis.toArray()});
        }
        if(!run.award&&this.clock>=run.wetAt){
            run.wetAt=this.clock+.22;
            const {ahead,behind,half}=this.shape(run);
            if(windowCells(run.p.x,run.p.z,run.axis.x,run.axis.z,half*2,ahead,behind).some(c=>api.rawWaterAt(c.x,c.z))){
                run.award=true;S._succeeded(name);S.sound('splash',run.p,.6);
            }
        }
        if(!run.low&&!S.noHarm&&S.mana<PART.LOW_MANA&&api.rawWaterAt(run.p.x,run.p.z)){
            run.low=true;api.hud('Осталось мало маны. Выйдите на берег');
        }
    }

    renderMasks() {
        const U=this.api.U;
        if(!U?.uWaterCuts)return;
        let i=0;
        for(const run of this.runs.values()){
            if(i>=WATER_PART_VIEW_LIMIT)break;
            const {ahead,behind,half}=this.shape(run);
            U.uWaterCuts.value[i].set(run.p.x,run.p.z,run.axis.x,run.axis.z);
            U.uWaterCutBounds.value[i].set(ahead,behind,half);
            i++;
        }
        this.visibleMasks=i;
        for(;i<WATER_PART_VIEW_LIMIT;i++)U.uWaterCutBounds.value[i].set(0,0,0);
    }

    wall(run) {
        const {ahead,behind,half}=this.shape(run);
        if(half<.04){if(run.wall)run.wall.visible=false;return;}
        if(!run.wall){
            const geometry=new THREE.BufferGeometry();
            geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6*3*190),3).setUsage(THREE.DynamicDrawUsage));
            const material=new THREE.MeshBasicMaterial({color:0x32696e,transparent:true,opacity:.63,side:THREE.DoubleSide,depthWrite:false});
            material.onBeforeCompile=shader=>{
                shader.uniforms.uPartTime=this.wallTime;
                shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vPartPoint;')
                    .replace('#include <begin_vertex>','#include <begin_vertex>\nvPartPoint=position;');
                shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vPartPoint;uniform float uPartTime;')
                    .replace('#include <color_fragment>',`#include <color_fragment>
                        float depth=max(0.,-vPartPoint.y);
                        float phase=vPartPoint.x*.79+vPartPoint.z*.97+uPartTime*1.8;
                        float striation=pow(.5+.5*sin(phase+sin(vPartPoint.y*2.7-phase*.4)),6.);
                        float froth=exp(-depth*12.)*(.58+.42*sin(phase*3.4));
                        diffuseColor.rgb*=mix(1.07,.47,smoothstep(.25,5.,depth));
                        diffuseColor.rgb+=striation*vec3(.024,.061,.066)+froth*vec3(.25,.39,.40);
                        diffuseColor.a=clamp(diffuseColor.a+.25*froth-.18*exp(-depth),.36,.91);`);
            };
            run.wall=new THREE.Mesh(geometry,material);
            run.wall.frustumCulled=false;
            run.wall.renderOrder=2;
            this.api.scene.add(run.wall);
        }
        const {x,z}=run.p,a=run.axis,attribute=run.wall.geometry.attributes.position;
        let n=0;
        const edge=(s0,t0,s1,t1,ox,oz)=>{
            const samples=Math.max(1,Math.ceil(Math.hypot(s1-s0,t1-t0))),step=1/samples;
            const point=(s,t)=>[x+s*a.x-t*a.z,z+s*a.z+t*a.x];
            for(let k=0;k<samples;k++){
                const f=k*step,g=f+step;
                const [x0,z0]=point(s0+(s1-s0)*f,t0+(t1-t0)*f),[x1,z1]=point(s0+(s1-s0)*g,t0+(t1-t0)*g);
                const mx=(x0+x1)*.5+ox*.25,mz=(z0+z1)*.5+oz*.25;
                if(!this.api.rawWaterAt(mx,mz)||this.dryAt(mx,mz,run))continue;
                const y0=Math.min(0,this.api.groundH(x0,z0)),y1=Math.min(0,this.api.groundH(x1,z1));
                const top=.025;
                attribute.setXYZ(n++,x0,top,z0);attribute.setXYZ(n++,x0,y0,z0);attribute.setXYZ(n++,x1,y1,z1);
                attribute.setXYZ(n++,x0,top,z0);attribute.setXYZ(n++,x1,y1,z1);attribute.setXYZ(n++,x1,top,z1);
            }
        };
        edge(-behind,-half,ahead,-half,a.z,-a.x);
        edge(-behind,half,ahead,half,-a.z,a.x);
        edge(-behind,-half,-behind,half,-a.x,-a.z);
        edge(ahead,-half,ahead,half,a.x,a.z);
        run.wall.visible=n>0;
        run.wall.geometry.setDrawRange(0,n);
        attribute.needsUpdate=true;
    }

    receive(m,net) {
        const {spells:S,api}=this,me=S._myId();
        if(net.isHost){
            const by=m.from,peer=api.remotes().get(by),run=this.runs.get(by);
            if(!peer?.target||!Number.isSafeInteger(m.id))return;
            if(m.mode==='ask'&&vec(m.o)&&vec(m.d)){
                if(m.id<=(this.latest.get(by)??-1))return;
                this.latest.set(by,m.id);
                const pose=peer.target,p=new THREE.Vector3(pose.x,pose.y,pose.z),o=new THREE.Vector3(...m.o);
                const d=new THREE.Vector3(...m.d),axis=Math.abs(d.lengthSq()-1)<.12&&this.direction({d});
                const floor=api.groundH(p.x,p.z),swimming=api.waterAt(p.x,p.z)&&p.y<-.65&&p.y>floor+.25;
                if((!run||run.closedAt!=null)&&!peer.dead&&!peer.P.flying&&!swimming&&
                    (run||this.runs.size<WATER_PART_VIEW_LIMIT)&&axis&&
                    p.distanceToSquared(o)<4**2&&this.waterAhead(p,axis))this.start(by,m.id,p,axis,null);
                else net.sendTo(by,{t:'opwaterpart',from:'H',mode:'reject',id:m.id});
                return;
            }
            if(!run||run.id!==m.id||run.closedAt!=null)return;
            if(m.mode==='stop'){
                this.close(run);
                net.send({t:'opwaterpart',mode:'stop',by,id:m.id});
            }
            if(m.mode==='aim'&&vec(m.d)&&Math.abs(Math.hypot(m.d[0],m.d[2])-1)<.1){
                run.desired.set(m.d[0],0,m.d[2]).normalize();
                net.send({t:'opwaterpart',mode:'aim',by,id:m.id,d:run.desired.toArray()});
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending?.id===m.id){this.refund();return;}
        if(typeof m.by!=='string'||!Number.isSafeInteger(m.id))return;
        const run=this.runs.get(m.by);
        if(m.mode==='start'&&vec(m.p)&&vec(m.d)&&Number.isFinite(m.age)&&m.age>=0&&m.age<PART.MAX_T){
            if(m.by===me){
                if(this.pending?.id!==m.id)return;
                const {side}=this.pending;
                this.pending=null;
                this.begin(m,side);
            }else this.begin(m);
            return;
        }
        if(!run||run.id!==m.id||run.closedAt!=null)return;
        if(m.mode==='stop')this.close(run);
        if(m.mode==='aim'&&m.by!==me&&vec(m.d))run.desired.fromArray(m.d).setY(0).normalize();
    }

    sync(id,net) {
        for(const run of this.runs.values())if(run.closedAt==null)
            net.sendTo(id,{t:'opwaterpart',from:'H',mode:'start',by:run.by,id:run.id,p:run.p.toArray(),d:run.axis.toArray(),age:run.age});
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Вода не расступилась. Мана возвращена');
    }

    removePeer(by) {
        const run=this.runs.get(by);
        if(run)this.close(run);
        this.latest.delete(by);
    }

    disconnect() {
        if(this.pending)this.refund();
        for(const run of this.runs.values())this.remove(run);
        this.latest.clear();
        this.renderMasks();
    }
}
