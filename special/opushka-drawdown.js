import { Vector3 } from 'three';
import { DRAWDOWN, depthOf, pressOf } from '../src/game/Drawdown.js';

const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);

export function pressSurface(name,point,state,grid,allowed) {
    const {step,half,size}=grid,r=DRAWDOWN[name].r;
    const x0=Math.max(1,Math.ceil((point.x-r+half)/step)),x1=Math.min(size-2,Math.floor((point.x+r+half)/step));
    const z0=Math.max(1,Math.ceil((point.z-r+half)/step)),z1=Math.min(size-2,Math.floor((point.z+r+half)/step));
    const edits=[];
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
        const x=i*step-half,z=j*step-half,index=j*size+i;
        const impulse=pressOf(name,Math.hypot(x-point.x,z-point.z));
        if(impulse<=0||!allowed(x,z,index))continue;
        const before=state.get(index)||0;
        if(before>=DRAWDOWN[name].deep)continue;
        const after=Math.min(DRAWDOWN[name].deep,before+impulse);
        state.set(index,after);
        const drop=depthOf(name,after)-depthOf(name,before);
        if(drop)edits.push([index,drop]);
    }
    return edits;
}

export class OpushkaDrawdown {
    constructor(spells){
        this.spells=spells;
        this.api=spells.api;
        this.mine=null;
        this.channels=new Map();
        this.lastStarted=new Map();
        this.clock=0;
    }

    aim(origin,direction){
        if(direction.y>-.05)return null;
        const end=origin.clone().addScaledVector(direction,DRAWDOWN.REACH);
        const hit=this.spells._worldHit(origin,end,0,true);
        if(hit?.kind!=='ground'||this.api.waterAt(hit.p.x,hit.p.z)||
            Math.abs(hit.p.y-this.api.groundH(hit.p.x,hit.p.z))>.6)return null;
        return hit.p;
    }

    start(name,origin,direction){
        if(this.mine||this.clock-(this.localStarted??-Infinity)<1.5||this.api.armRaised?.()===false)return false;
        const point=this.aim(origin,direction);
        if(!point)return false;
        this.mine={id:++this.spells._seq,name,point,next:DRAWDOWN[name].every,age:0};
        this.localStarted=this.clock;
        this.request('start',origin,direction);
        return true;
    }

    request(mode,origin,direction){
        const {id,name}=this.mine,net=this.api.net();
        const m={t:'opdrawdown-request',mode,id,name,o:origin?.toArray(),d:direction?.toArray()};
        if(net?.isClient)net.send(m);
        else this.requested(m,this.spells._myId());
    }

    requested(m,by){
        if(!by||!Number.isSafeInteger(m.id)||this.api.net()?.isClient)return;
        const existing=this.channels.get(by);
        if(m.mode==='stop'){
            if(existing?.id===m.id)this.channels.delete(by);
            return;
        }
        if(m.mode==='start'){
            if(existing||this.clock-(this.lastStarted.get(by)??-Infinity)<1.5||!this.spells.supportsDrawdown(m.name))return;
        }else if(m.mode!=='press'||!existing||existing.id!==m.id||this.clock-existing.last<DRAWDOWN[existing.name].every*.75)return;
        let point=null;
        if(vector(m.o)&&vector(m.d)){
            const origin=new Vector3(...m.o),direction=new Vector3(...m.d);
            const body=this.spells._bodyOf(by);
            if(body&&origin.distanceToSquared(body)<=6**2&&Math.abs(direction.lengthSq()-1)<.025)point=this.aim(origin,direction);
        }
        const channel=m.mode==='start'?{id:m.id,name:m.name,last:0,press:new Map(),point}:existing;
        if(point)channel.point=point;
        if(!channel.point)return;
        if(m.mode==='start')this.lastStarted.set(by,this.clock);
        channel.last=this.clock;
        this.channels.set(by,channel);
        const edits=this.api.pressTerrain(channel.name,channel.point,channel.press,DRAWDOWN[channel.name].r,by);
        if(edits.length){
            this.effects(channel.name,channel.point);
            if(by===this.spells._myId())this.spells._succeeded(channel.name);
            this.api.net()?.send({t:'opdrawdown',by,name:channel.name,p:channel.point.toArray(),edits});
        }
    }

    receive(m){
        if(!DRAWDOWN[m.name]?.r||!vector(m.p)||!Array.isArray(m.edits))return;
        const point=new Vector3(...m.p);
        if(!this.api.applySubsidence(m.edits,point,DRAWDOWN[m.name].r,m.by))return;
        this.effects(m.name,point);
        if(m.by===this.spells._myId())this.spells._succeeded(m.name);
    }

    effects(name,point){
        const r=DRAWDOWN[name].r;
        this.spells.masonryDust(point,r*.38,true);
        const max=name==='DrawdownMaxima';
        this.spells.sound('thud',point,max ? .8 : .62);
        if(this.api.player().pos.distanceTo(point)<r+6)this.spells.shake=Math.max(max ? .5 : .3,this.spells.shake);
    }

    stop(){
        if(!this.mine)return;
        this.request('stop');
        this.mine=null;
    }

    update(dt){
        this.clock+=dt;
        if(this.channels.size)for(const [id,channel] of this.channels){
            if(this.clock-channel.last>5)this.channels.delete(id);
        }
        for(const [id,time] of this.lastStarted)if(this.clock-time>5)this.lastStarted.delete(id);
        const active=this.mine,S=this.spells;
        if(!active)return;
        if((active.age+=dt)>DRAWDOWN.MAX_T||S.me.dead||S.me.stun>0||S.me.frozen>0||this.api.rig()?.limp||
            S.me.wandOut||this.api.wandHeld?.()===false){this.stop();return;}
        const rule=DRAWDOWN[active.name],fee=dt*rule.drain;
        if(!S.noHarm){
            if(S.mana<fee){this.stop();this.api.hud('Мана кончилась. Земля больше не проседает');return;}
            S.mana-=fee;
        }
        active.dust=(active.dust||0)-dt;
        if(active.dust<=0){
            active.dust=.09;
            const {o}=S.aim(false);
            S.glow.spawn(o.lerp(active.point,Math.random()),new Vector3(0,-.4,0),0xb19b74,.047,.36,{drag:1});
        }
        if((active.next-=dt)>0)return;
        active.next+=rule.every;
        const {o,d}=S.aim(false);
        const point=this.aim(o,d);
        if(point)active.point=point;
        this.request('press',point?o:null,point?d:null);
    }
}
