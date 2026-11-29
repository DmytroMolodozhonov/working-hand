import { Vector3 } from 'three';
import { TORNADO, tornadoPush } from '../src/world/TornadoWeather.js';
import { OCEAN, spoutPush } from '../src/world/OceanWeather.js';
import { OCEAN_STORM } from '../src/game/OceanStorm.js';
import { TornadoSummonFx, TORNADO_FX } from '../src/fx/TornadoSummonFx.js';
import { WaterspoutFx } from '../src/fx/WaterspoutFx.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';
import { WATER_KIND } from './opushka-world.js';

const name='Tornado';
const coastProbes=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
const vec=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const clamp01=value=>Math.min(1,Math.max(0,value));

export class OpushkaTornado {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.runs=new Map();
        this.latest=new Map();
        this.clock=0;
        this.pending=null;
        this.beams=[];
        this.freeBeams=[];
    }

    sea(x,z) { return this.api.waterAt(x,z)===WATER_KIND.SEA; }

    nearSea(p) {
        return this.sea(p.x,p.z)||coastProbes.some(([dx,dz])=>this.sea(p.x+dx*25,p.z+dz*25));
    }

    deepSea(x,z) {
        return this.sea(x,z)&&this.api.groundH(x,z)<-3.5&&coastProbes.every(([dx,dz])=>this.sea(x+dx*34,z+dz*34));
    }

    dry(x,z,r) {
        const api=this.api;
        return !api.waterAt(x,z)&&api.groundH(x,z)>.05&&
            coastProbes.every(([dx,dz])=>!api.waterAt(x+dx*r,z+dz*r));
    }

    placeFor(p,yaw) {
        const sea=this.nearSea(p),dx=-Math.sin(yaw),dz=-Math.cos(yaw);
        const steps=sea?[OCEAN_STORM.SUMMON_AHEAD,70,95,30,120]:[TORNADO.SUMMON_AHEAD,60,35,80];
        for(const distance of steps){
            const x=p.x+dx*distance,z=p.z+dz*distance;
            if(sea?this.deepSea(x,z):this.dry(x,z,TORNADO.SUMMON_WATER_MARGIN*.6))return {x,z,land:!sea};
        }
        return null;
    }

    cast() {
        const {spells:S,api}=this,P=api.player(),net=api.net();
        if(this.pending)return;
        const aim=S.weather.raisedGrip();
        if(!aim||!api.skyOpen(aim.grip.p)){api.hud('Направьте палочку или руку вверх под открытым небом');return;}
        const place=this.placeFor(P.pos,P.yaw);
        if(!place){api.hud('Смерчу нужна сухая земля или глубокое море впереди');return;}
        const cost=S.noHarm?0:SPELL_COST[name]*elementK(api.element(),name);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        S.mana-=cost;
        S.noteInvisibleAction(S._myId());
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost,until:this.clock+6};
            net.send({t:'optornado',mode:'ask',id,o:aim.grip.p.toArray(),d:aim.grip.d.toArray()});
            return;
        }
        this.start(S._myId(),id,aim.grip.p,place);
        S._succeeded(name);
    }

    makeCallFx() {
        const {spells:S,api}=this,P=api.player();
        this.callFx=new TornadoSummonFx({
            scene:api.scene,camera:api.camera,
            get localId(){return S._myId();},character:{group:{position:P.pos}},
            storm:{start:(_p,seconds)=>S.weather.storm.startRain(seconds)},
            spells:{_jagged:(a,b,count,jitter,life)=>this.beam(a,b,count,jitter,life)},
            fx:{get shake(){return S.shake;},set shake(value){S.shake=value;},
                spark:(p,c,size,v,life)=>S.glow.spawn(p,v,c,size,life,{drag:1.9}),
                lightFlash:(p,c,power,life)=>S.flash(p,c,power,life)},
            sound:{playInspiriusCast:p=>S.sound('inspCast',p,.75),
                playInspiriusZap:p=>S.sound('inspZap',p,.39),
                playThunder:power=>S.sound('boom',P.pos,.48*power),
                playRumble:p=>S.sound('boom',p,.63),
            },
        });
    }

    beam(from,to,segments,jitter,life) {
        const S=this.spells;
        let last=from;
        for(let i=1;i<=segments;i++){
            const point=from.clone().lerp(to,i/segments);
            if(i<segments)point.add(new Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).multiplyScalar(jitter));
            const mesh=this.freeBeams.pop()||S._makeBeam(0x86afff,0xc5d8ff);
            S._setBeam(mesh,last,point,.082);
            this.beams.push({mesh,left:life});
            last=point;
        }
    }

    start(by,id,from,place) {
        const {spells:S,api}=this,net=api.net();
        const data={t:'optornado',mode:'start',from:'H',by,id,o:from.toArray(),x:place.x,z:place.z,land:place.land,
            phase:Math.random()*Math.PI*2,spin:Math.random()<.5?-1:1,age:0};
        this.begin(data);
        net?.send(data);
        if(by===S._myId())api.hud(place.land?'Из туч спускается пыльный смерч':'Из туч над морем спускается смерч');
        return data;
    }

    begin(data) {
        const key=data.by+':'+data.id;
        if(this.runs.has(key))return;
        const {land,age,x,z}=data;
        const life=land?TORNADO.SUMMON_LIFE:OCEAN_STORM.SUMMON_LIFE;
        if(age>=TORNADO_FX.DESCEND+life)return;
        const run={...data,key,castId:data.id,age,life,x0:x,z0:z,y:land?this.api.groundH(x,z):0,k:0,tearAt:0,flung:new Map(),soil:new Map()};
        this.runs.set(key,run);
        const family=[...this.runs.values()].filter(other=>other.land===land),max=land?TORNADO.MAX_SUMMONED:OCEAN_STORM.MAX_SUMMONED;
        if(family.length>max)this.runs.delete(family[0].key);
        if(age<TORNADO_FX.BEAM){
            if(!this.callFx)this.makeCallFx();
            this.callFx.start(new Vector3(...data.o),{x,z,y:land?1:0,ground:run.y},data.spin,data.by);
        }
    }

    update(dt) {
        this.clock+=dt;
        if(this.pending&&(!this.api.net()?.isClient||this.clock>this.pending.until))this.refund();
        if(!this.runs.size&&!this.callFx)return;
        const land=[],sea=[],authority=!this.api.net()?.isClient;
        this.callFx?.update(dt);
        for(let i=this.beams.length-1;i>=0;i--){
            const b=this.beams[i];b.left-=dt;
            if(b.left<=0){b.mesh.visible=false;this.freeBeams.push(b.mesh);this.beams.splice(i,1);}
        }
        for(const [key,run] of this.runs){
            run.age+=dt;
            const age=run.age-TORNADO_FX.DESCEND;
            if(age<=0)continue;
            if(age>=run.life){this.runs.delete(key);continue;}
            const [rx,rz]=run.land?TORNADO.SUMMON_ROAM:OCEAN_STORM.SUMMON_ROAM;
            const reach=clamp01(age/(run.land?50:60));
            const x=run.x0+Math.sin(age/(run.land?37:41)+run.phase)*rx*reach;
            const z=run.z0+Math.sin(age/(run.land?27:29)+run.phase*1.7)*rz*reach;
            if(run.land?this.dry(x,z,6):this.deepSea(x,z)){run.x=x;run.z=z;}
            if(run.land&&this.api.waterAt(run.x,run.z)){this.runs.delete(key);continue;}
            run.y=run.land?this.api.groundH(run.x,run.z):0;
            run.k=clamp01(Math.min(age/5,(run.life-age)/(run.land?TORNADO.FADE:OCEAN.FADE)));
            run.born=run.phase*10;
            run.id=run.key;
            (run.land?land:sea).push(run);
            this.affect(run,dt,authority);
        }
        if(land.length&&!this.landFx)this.landFx=new WaterspoutFx(this.api.scene,null,{land:true,tint:[.78,.66,.50]});
        if(sea.length&&!this.seaFx)this.seaFx=new WaterspoutFx(this.api.scene,null);
        this.landFx?.update(dt,this.clock,land,0,null);
        this.seaFx?.update(dt,this.clock,sea,0,null);
    }

    affect(run,dt,authority) {
        const {spells:S,api}=this,player=api.player(),me=S._myId();
        if(run.k<.05)return;
        const push=run.land?tornadoPush:spoutPush;
        const range=run.land?TORNADO.PULL:OCEAN.PULL;
        const near=p=>Math.hypot(p.x-run.x,p.z-run.z)<range;
        const apply=(target,p,id)=>{
            if(!run.land&&p.y<-OCEAN_STORM.DEEP)return;
            const ground=run.land?api.groundH(p.x,p.z):0,height=p.y-ground;
            const flow=push(run,p.x,height,p.z);
            if(!flow)return;
            const velocity=new Vector3(flow.vx,0,flow.vz);
            target.vel.addScaledVector(velocity,dt*1.65);
            if(flow.vy>0){target.vy=Math.max(target.vy,flow.vy);target.grounded=false;}
            if(height>(run.land?14:OCEAN_STORM.FLING_AT)&&flow.core&&this.clock>(run.flung.get(id)??-1)){
                const away=new Vector3(p.x-run.x,0,p.z-run.z);
                if(away.lengthSq()<.01)away.copy(velocity);
                target.vel.addScaledVector(away.normalize(),22);
                run.flung.set(id,this.clock+OCEAN_STORM.FLING_EVERY);
            }
        };
        if(!S.me.dead&&near(player.pos)&&!S.circle?.visual.busy&&api.skyOpen(player.pos.clone().add(new Vector3(0,1.1,0))))apply(player,player.pos,me);
        if(!authority)return;
        const village=api.village();
        for(const npc of village?.people??[]){
            if(npc.dead||!near(npc.pos)||!api.skyOpen(npc.pos.clone().add(new Vector3(0,1.1,0))))continue;
            apply(npc,npc.pos,npc.id);
            if(run.land&&Math.hypot(npc.pos.x-run.x,npc.pos.z-run.z)<42)
                npc.diePanic={origin:new Vector3(run.x,run.y,run.z),time:1};
        }
        for(let i=0;i<api.pigs.length;i++){
            const animal=api.pigs[i];
            if(!animal.dead&&near(animal.pos)&&api.skyOpen(animal.pos.clone().add(new Vector3(0,.7,0))))apply(animal,animal.pos,'pig:'+i);
        }
        if(run.land&&run.k>.35&&this.clock>=run.tearAt&&this.anyPlayerNear(run,300)){
            run.tearAt=this.clock+TORNADO.TICK;
            const angle=run.age*19+run.phase,r=2.6+2.2*Math.sin(run.age*2.9);
            const p=new Vector3(run.x+Math.sin(angle)*r,run.y,run.z+Math.cos(angle)*r);
            p.y=api.groundH(p.x,p.z);
            const edits=api.tornadoTerrain?.(p,run.soil,run.by);
            const part=p.clone().add(new Vector3(0,2.8,0));
            const damaged=!!village?.blast(part,.78,4.2,undefined,run.by)?.size;
            if(edits||damaged)api.net()?.send({t:'optornado',mode:'ground',by:run.by,edits,part:damaged?part.toArray():null});
        }
    }

    anyPlayerNear(run,distance) {
        const near=p=>Math.hypot(p.x-run.x,p.z-run.z)<distance;
        if(near(this.api.player().pos))return true;
        for(const peer of this.api.remotes().values())if(!peer.dead&&near(peer.P.pos))return true;
        return false;
    }

    receive(m,net) {
        const {spells:S,api}=this;
        if(net.isHost&&m.mode==='ask'&&typeof m.from==='string'&&Number.isSafeInteger(m.id)&&vec(m.o)&&vec(m.d)){
            const previous=this.latest.get(m.from);
            if(previous&&m.id<=previous.id){
                const active=this.runs.get(m.from+':'+m.id);
                if(m.id===previous.id&&(active||previous.mode==='reject'))
                    net.sendTo(m.from,active?{...previous,age:active.age}:previous);
                return;
            }
            const peer=api.remotes().get(m.from),pose=peer?.target;
            const p=pose&&new Vector3(pose.x,pose.y,pose.z),from=new Vector3(...m.o),d=new Vector3(...m.d);
            const okay=p&&!peer.dead&&p.distanceToSquared(from)<4**2&&Math.abs(d.lengthSq()-1)<.12&&d.y>=.5&&api.skyOpen(from);
            const place=okay?this.placeFor(p,pose.yaw):null;
            if(place){this.latest.set(m.from,this.start(m.from,m.id,from,place));return;}
            const reject={t:'optornado',mode:'reject',from:'H',id:m.id};
            this.latest.set(m.from,reject);
            net.sendTo(m.from,reject);
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&m.id===this.pending?.id){this.refund();return;}
        if(m.mode==='ground'){
            if(Array.isArray(m.edits))api.applySubsidence(m.edits,null,0,m.by,false,1);
            if(vec(m.part))api.village()?.blast(new Vector3(...m.part),.78,4.2,undefined,m.by);
            return;
        }
        if(m.mode!=='start'||typeof m.by!=='string'||typeof m.land!=='boolean'||!Number.isSafeInteger(m.id)||!vec(m.o)||
            ![m.x,m.z,m.phase,m.age].every(Number.isFinite)||m.spin!==1&&m.spin!==-1||m.age<0)return;
        this.begin(m);
        if(m.by===S._myId()&&m.id===this.pending?.id){
            this.pending=null;
            S._succeeded(name);
            api.hud(m.land?'Из туч спускается пыльный смерч':'Из туч над морем спускается смерч');
        }
    }

    sync(id,net) {
        for(const run of this.runs.values())net.sendTo(id,{t:'optornado',mode:'start',from:'H',by:run.by,id:run.castId,o:run.o,
            x:run.x0,z:run.z0,land:run.land,phase:run.phase,spin:run.spin,age:run.age});
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Смерч не появился. Мана возвращена');
    }
}
