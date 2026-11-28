import { Vector3 } from 'three';
import { createRng } from '../src/core/math.js';
import { QuakeFx } from '../src/fx/QuakeFx.js';
import { QUAKE } from '../src/game/Quake.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';

const SPEED=16, COOLDOWN=1.5;
const validVector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);

export function quakeStrip(origin,dir,pos,front,length,half){
    const x=pos.x-origin.x,z=pos.z-origin.z,along=x*dir.x+z*dir.z;
    return along>=.5&&along<=Math.min(length,front)&&Math.abs(-x*dir.z+z*dir.x)<half;
}

export class OpushkaQuake {
    constructor(spells,catalog){
        this.spells=spells;
        this.api=spells.api;
        this.catalog=catalog;
        this.waves=new Map();
        this.seen=new Map();
        this.requests=new Map();
        this.clock=0;
        const p=new Vector3(),v=new Vector3(),S=spells;
        this.fx={
            smoke:{spawn:(x,y,z,vx,vy,vz,color,size,life)=>S.smoke.spawn(p.set(x,y,z),v.set(vx,vy,vz),color,size,life,{grow:.5,alpha:.48,drag:1.15})},
            glow:{spawn:(x,y,z,vx,vy,vz,color,size,life)=>S.glow.spawn(p.set(x,y,z),v.set(vx,vy,vz),color,size*.32,life,{grav:2,drag:1})},
            debris:{spawn:(x,y,z,vx,vy,vz,color,size,life)=>S.clods.throwClod(p.set(x,y,z),v.set(vx,vy,vz),color,size*.35,life+1.5)},
            lightFlash:(point,color,intensity,time)=>S.flash(point,color,intensity*.5,time),
        };
    }

    cast(name){
        const S=this.spells,P=this.api.player(),net=this.api.net(),cost=S.noHarm?0:SPELL_COST[name];
        if(this.pending||this.clock-(this.lastCast??-Infinity)<COOLDOWN)return;
        if(P.flying||P.swimming||P.grounded===false||this.api.rig()?.limp){
            this.api.hud('Для Earthquake встаньте на землю');return;
        }
        const dir=new Vector3(-Math.sin(P.yaw),0,-Math.cos(P.yaw));
        if(this.api.armsLive()){
            if(!this.api.armRaised('L')||!this.api.armRaised('R')){
                this.api.hud('Поднимите обе руки в сторону удара');return;
            }
            const pose=this.api.pose?.(),now=performance.now();
            if(pose?.legsSeenAt&&now-pose.legsSeenAt<3000&&!(pose.stompAt&&now-pose.stompAt<2500)){
                this.api.hud('Топните ногой и сразу произнесите Earthquake');return;
            }
            const left=S.waterGrip('L'),right=S.waterGrip('R');
            if(left&&right){
                const aim=left.d.clone().add(right.d).setY(0);
                if(aim.lengthSq()>.01)dir.copy(aim.normalize());
            }
        }
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        const ground=this.api.groundH(P.pos.x,P.pos.z);
        if(this.api.waterAt(P.pos.x,P.pos.z)||Math.abs(P.pos.y-ground)>1.2){
            this.api.hud('Для Earthquake нужна поверхность суши');return;
        }
        const id=++S._seq,origin=new Vector3(P.pos.x,ground,P.pos.z);
        const data={id,name,origin:origin.toArray(),dir:dir.toArray(),seed:Math.floor(Math.random()*2**32),by:S._myId()};
        this.lastCast=this.clock;
        S.mana-=cost;
        if(net?.isClient){
            this.pending={id,cost};
            net.send({t:'opquake',mode:'ask',data});
        }else{
            this.start(data);
            net?.send({t:'opquake',mode:'start',data});
        }
    }

    valid(data){
        return Number.isSafeInteger(data?.id)&&this.catalog[data.name]?.kind==='quake'&&validVector(data.origin)&&validVector(data.dir)&&
            Number.isInteger(data.seed)&&data.seed>=0&&data.seed<2**32&&
            Math.abs(data.dir[1])<.02&&Math.abs(Math.hypot(data.dir[0],data.dir[2])-1)<.025;
    }

    message(m,net){
        const {data}=m,S=this.spells;
        if(net.isHost&&m.mode==='ask'&&m.from&&this.valid(data)){
            const old=this.requests.get(m.from);
            if(old&&old.id===data.id){
                net.sendTo(m.from,old.reply);return;
            }
            const origin=new Vector3(...data.origin),body=S._bodyOf(m.from),ground=this.api.groundH(origin.x,origin.z);
            const okay=body&&origin.distanceToSquared(body)<3**2&&Math.abs(origin.y-ground)<.55&&
                !this.api.waterAt(origin.x,origin.z)&&this.clock-(old?.time??-Infinity)>=COOLDOWN;
            const reply=okay?{t:'opquake',from:'H',mode:'start',data:{...data,by:m.from}}:
                {t:'opquake',from:'H',mode:'reject',id:data.id};
            this.requests.set(m.from,{id:data.id,time:this.clock,reply});
            if(okay){this.start(reply.data);net.send(reply);}
            else net.sendTo(m.from,reply);
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='start'&&this.valid(data))this.start(data);
        if(m.mode==='reject'&&this.pending?.id===m.id)this.refund();
        if(m.mode==='ground'&&Array.isArray(m.edits)){
            if(this.api.applySubsidence(m.edits,null,0,undefined,!!m.rise))this.waves.get(m.key)?.fx.followTerrain();
        }
    }

    refund(){
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Землетрясение не началось. Мана возвращена');
    }

    start(data){
        const key=data.by+':'+data.id;
        if(this.seen.has(key))return;
        this.seen.set(key,this.clock);
        const origin=new Vector3(...data.origin),dir=new Vector3(...data.dir).normalize(),side=new Vector3(-dir.z,0,dir.x);
        const max=data.name==='EarthquakeMaxima',length=max?32:20,half=max?4:2.4;
        if(this.waves.size>=8){
            const [oldKey,old]=this.waves.entries().next().value;
            old.fx.dispose();this.waves.delete(oldKey);
        }
        const fx=new QuakeFx(this.api.scene,this.fx,this.api.groundH);
        const nodes=fx.build(origin,dir,side,length,max?3:1,createRng(data.seed)).sort((a,b)=>a.d-b.d);
        fx.onTremor=(factor,point)=>this.shake(point,max?factor*1.6:factor*.9);
        fx.stomp();
        this.spells.sound(max?'boomMax':'thud',origin,.9);
        this.waves.set(key,{...data,origin,dir,side,fx,nodes,max,length,half,age:0,tick:0,next:0,
            hit:new Set(),ground:new Set(),pieces:new Set()});
        if(data.by===this.spells._myId()){
            if(this.pending?.id===data.id)this.pending=null;
            this.spells._succeeded(data.name);
        }
    }

    shake(p,strength){
        const S=this.spells,d=this.api.player().pos.distanceTo(p);
        if(d<QUAKE.SHAKE_R)S.shake=Math.max(S.shake,strength*(1-d/QUAKE.SHAKE_R));
    }

    update(dt){
        this.clock+=dt;
        const net=this.api.net();
        if(this.pending&&!net?.isClient)this.refund();
        for(const [key,time] of this.seen)if(this.clock-time>16)this.seen.delete(key);
        for(const [id,request] of this.requests)if(this.clock-request.time>16)this.requests.delete(id);
        for(const [key,w] of this.waves){
            const previous=w.age*SPEED,front=Math.min((w.age+=dt)*SPEED,w.length);
            w.fx.update(dt,w.age,w.age*SPEED);
            if(previous<=w.length){
                const point=w.origin.clone().addScaledVector(w.dir,front);
                point.y=this.api.groundH(point.x,point.z);
                this.shake(point,w.max?1.6:.9);
                if(!net?.isClient){
                    this.hit(w,front,net);
                    if((w.tick-=dt)<=0||front===w.length){
                        w.tick=.13;
                        this.terrain(w,key,front,net);
                    }
                }
            }
            if(w.age>w.length/SPEED+9){w.fx.dispose();this.waves.delete(key);}
        }
    }

    terrain(w,key,front,net){
        const nodes=[];
        while(w.next<w.nodes.length&&w.nodes[w.next].d<=front+.75)nodes.push(w.nodes[w.next++]);
        if(!nodes.length)return;
        const edits=this.api.quakeTerrain(nodes,w.side,w.max,w.ground,w.by);
        if(edits.length){
            w.fx.followTerrain();
            net?.send({t:'opquake',mode:'ground',key,edits,rise:w.max});
        }
        for(const node of nodes){
            if(this.api.waterAt(node.at.x,node.at.z))continue;
            this.api.loot?.()?.blast(node.at,w.max?5:3.5,w.by);
            this.api.village?.()?.blast(node.at,w.max?10:3,w.half,w.pieces,w.by);
        }
    }

    hit(w,front,net){
        const S=this.spells,spell=this.catalog[w.name],dir=w.dir.clone().negate();
        for(const target of S._targets()){
            const who=target.id??target.pg??S._myId(),pos=target.base||target.pg?.pos;
            if(!pos||who===w.by||w.hit.has(who)||Math.abs(pos.y-this.api.groundH(pos.x,pos.z))>1.15||
                this.api.waterAt(pos.x,pos.z)||!quakeStrip(w.origin,w.dir,pos,front,w.length,w.half))continue;
            if(target.flying||target.kind==='me'&&(this.api.player().flying||this.api.player().swimming))continue;
            w.hit.add(who);
            if(S.shields.some(s=>s.by===who&&s.sphere&&!s.dead))continue;
            if(target.kind==='me')S.hurtMe(w.name,dir,w.by);
            if(target.kind==='friend')net?.sendTo(who,{t:'opimpact',from:'H',who,by:w.by,spell:w.name,dir:dir.toArray()});
            if(target.kind==='resident')this.api.village().hit(target.npc,spell.hp,dir,w.by,{push:spell.push,up:spell.toss,stun:spell.stun});
            if(target.kind==='pig')S._pigHit(target.i,w.name,dir,1);
        }
    }
}
