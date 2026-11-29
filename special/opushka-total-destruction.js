import { Vector3 } from 'three';
import { TotalDestruction, TOTAL } from '../src/game/TotalDestruction.js';
import { blastDamage } from '../src/game/Damage.js';
import { BLOCK } from '../src/world/Terrain.js';

const parameters = name => name===TOTAL.MAXIMA.NAME?TOTAL.MAXIMA:TOTAL;
const vector = value => Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaTotalDestruction {
    constructor(spells, catalog) {
        const api=this.api=spells.api;
        this.spells=spells;
        this.catalog=catalog;
        this.list=[];
        this.casts=new Map();
        const point=new Vector3(), velocity=new Vector3();
        this.effects={
            character:{group:{get position(){return api.player().pos;}}},
            world:{terrain:{data:{topLayer:(x,z)=>api.groundH(x,z)+.5}}},
            sound:{playCrack:(at,volume)=>spells.sound('thud',at,volume)},
            fx:{
                get shake(){return spells.shake;},
                set shake(value){spells.shake=value;},
                smoke:{spawn:(x,y,z,vx,vy,vz,color,size,life)=>spells.smoke.spawn(point.set(x,y,z),velocity.set(vx,vy,vz),color,size,life,{grow:.4,alpha:.52})},
                debris:{spawn:(x,y,z,vx,vy,vz,color,size,life)=>spells.clods.throwClod(point.set(x,y,z),velocity.set(vx,vy,vz),color,size,life)},
            },
        };
    }

    cast(name) {
        const S=this.spells, net=this.api.net(), player=this.api.player();
        if(this.pending||this.list.some(d=>d.by===S._myId()&&!d.collapsed))return;
        const form=parameters(name);
        if(!S.noHarm&&S.maxMana<form.MIN_MAX_MANA){this.api.hud('Нужно ячеек маны: '+form.MIN_MAX_MANA);return;}
        if(!S.noHarm&&S.mana<form.COST){this.api.hud('Не хватает маны');return;}
        const hand=[this.api.wandHand?.()||'R','L','R'].find(side=>this.api.armRaised?.(side));
        const aim=!this.api.armsLive()?S.aim(false):hand&&S.waterGrip(hand);
        if(!aim){this.api.hud('Поднимите руку и направьте на место обрушения');return;}
        const origin=aim.o||aim.p, direction=aim.d, end=origin.clone().addScaledVector(direction,TOTAL.RANGE);
        const impact=S._worldHit(origin,end,0);
        if(!impact){this.api.hud('Направьте руку на землю или строение');return;}
        const cost=S.noHarm?0:form.COST;
        const data={id:++S._seq,name,by:S._myId(),p:impact.p.toArray()};
        S.mana-=cost;
        if(net?.isClient){
            this.pending={id:data.id,cost};
            net.send({t:'optotal',mode:'ask',data});
        }else this.start(data,net);
    }

    valid(data) {
        return Number.isSafeInteger(data?.id)&&this.catalog[data.name]?.kind==='totalRuin'&&vector(data.p);
    }

    start(data,net) {
        const key=data.by+':'+data.id;
        if(this.casts.has(key))return;
        this.casts.set(key,performance.now());
        const form=parameters(data.name);
        const p=new Vector3(...data.p), R=form.RADIUS, shake=form.SHAKE;
        const sample=this.api.village?.()?.ruinSamples(p,R).map(v=>[v.x,v.y+1,v.z,BLOCK.STONE])||[];
        this.list.push({p,R,shake,by:data.by,id:data.id,name:data.name,sample,harm:form.HARM??1,t:0,collapsed:false});
        this.spells.sound('rumble',p,.9);
        if(data.by===this.spells._myId()){
            this.pending=null;
            this.api.hud('Земля задрожала');
        }
        if(net?.isHost)net.send({t:'optotal',mode:'start',data});
    }

    message(m,net) {
        const data=m.data, S=this.spells;
        if(net.isHost&&m.mode==='ask'&&m.from&&this.valid(data)){
            const from=S._bodyOf(m.from);
            if(!from||from.distanceToSquared(new Vector3(...data.p))>(TOTAL.RANGE+3)**2||this.list.some(d=>d.by===m.from&&!d.collapsed)){
                net.sendTo(m.from,{t:'optotal',from:'H',mode:'reject',id:data.id});
            }else this.start({...data,by:m.from},net);
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='start'&&this.valid(data)&&typeof data.by==='string')this.start(data,net);
        if(m.mode==='reject'&&this.pending?.id===m.id)this.refund();
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Обрушение не началось. Мана возвращена');
    }

    update(dt) {
        if(this.pending&&!this.api.net()?.isClient)this.refund();
        const now=performance.now();
        for(const [key,when] of this.casts)if(now-when>16000)this.casts.delete(key);
        for(const d of this.list){
            d.t+=dt;
            if(d.collapsed)continue;
            TotalDestruction.prototype._shake.call({game:this.effects},d,dt);
            if(d.t>=d.shake)this.collapse(d);
        }
        this.list=this.list.filter(d=>d.t<d.shake+TOTAL.FALL);
    }

    collapse(d) {
        const S=this.spells,p=d.p,R=d.R,api=this.api;
        d.collapsed=true;
        api.village?.()?.ruinRing(p,0,R*1.18,R,d.by,true,d.harm>1);
        api.totalTerrain(p,R,d.by);
        S.sound('boomMax',p,1.1);
        const distance=Math.hypot(api.player().pos.x-p.x,api.player().pos.z-p.z);
        S.shake=Math.max(S.shake,2.2*Math.max(0,1-Math.max(0,distance-R)/(R*4)));
        const reach=R+3;
        for(const target of S._targets()){
            if(target.kind==='friend'||target.kind!=='me'&&api.net()?.isClient)continue;
            const dir=target.c.clone().sub(p).setY(0),dist=dir.length();
            if(dist>=reach||Math.abs(target.c.y-p.y)>30)continue;
            if(dist>0)dir.multiplyScalar(1/dist);
            else dir.set(1,0,0);
            const k=1-dist/reach,push=3+6*k,up=(3+5*k)*Math.sqrt(d.harm);
            let hp=blastDamage(dist,R,TOTAL.POWER*d.harm);
            const owner=target.kind==='me'?S._myId():target.id;
            const shield=S.shields.find(s=>s.by===owner&&!s.dead&&!s.gods);
            if(shield)hp*=shield.sphere?.25:.5;
            hp=Math.round(hp);
            if(target.kind==='me'){
                const by=d.by===owner?null:d.by;
                if(api.player().flying)S._damage(hp,by,d.name,k);
                else S.hurtMe(d.name,dir,by,{hp,push,up,stun:3*d.harm,share:k});
            }else if(target.kind==='resident'){
                api.village().hit(target.npc,hp,dir,d.by,{push,up,stun:3*d.harm});
            }else if(target.kind==='pig'){
                const pig=target.pg;
                pig.vel.addScaledVector(dir,push).setY(up);
                pig.ko=3*d.harm;
                pig.state='ko';
                pig.hp=(pig.hp??20)-hp;
                if(pig.hp<=0){pig.dead=true;pig.deadAt=performance.now();pig.ko=1e9;}
            }
        }
        api.blowItems?.(point=>{
            if(point.distanceToSquared(p)>(R+2)**2)return null;
            return point.clone().sub(p).setY(0).normalize().multiplyScalar(4).setY(5);
        });
        for(let i=0;i<36;i++){
            const angle=Math.random()*Math.PI*2,distance=Math.sqrt(Math.random())*R;
            const drift=new Vector3(Math.cos(angle),0,Math.sin(angle));
            const at=p.clone().addScaledVector(drift,distance);
            at.y=api.groundH(at.x,at.z)+Math.random()*3;
            S.smoke.spawn(at,drift.multiplyScalar(1.8).setY(1+Math.random()*2),0x7c7567,1.8+Math.random(),3+Math.random()*2,{grow:.82,alpha:.5});
        }
        if(d.by===S._myId())S._succeeded(d.name);
    }
}
