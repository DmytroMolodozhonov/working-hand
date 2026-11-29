import { Vector3 } from 'three';
import { STRONG } from '../src/game/StrongSpells.js';
import { WARD } from '../src/game/HouseWards.js';

const E=STRONG.Electrum, reach=E.reach, cone=Math.cos(E.cone);
const blue=0x6cd8ff, white=0xf3ffff;
const validVec=array=>Array.isArray(array)&&array.length===3&&array.every(Number.isFinite);

export class OpushkaElectrum {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.links=new Map();
        this.direction=new Vector3();
        this.position=new Vector3();
        this.contactPoint=new Vector3();
        this.across=new Vector3();
        this.up=new Vector3(0,1,0);
        this.first=new Vector3();
        this.second=new Vector3();
    }

    get mine(){return this.links.get(this.spells._myId());}

    /** A charged bolt has already hit the body or its protection on the host. */
    contact(b,target,shield) {
        const S=this.spells,net=this.api.net(),me=S._myId();
        if(net?.isClient||!target)return;
        const kind=target.kind==='resident'?'npc':target.kind==='pig'?'pig':'player';
        const who=kind==='pig'?target.i:target.kind==='me'?me:target.id;
        if(who===undefined||who===b.by||typeof b.id!=='string')return;
        this.end(b.by);
        const data={mode:'begin',id:b.id,by:b.by,kind,who,d:b.dir.toArray()};
        this.add(data);
        net?.send({t:'opelectrum',...data});
        this.apply(this.links.get(b.by),E.hit,shield,true);
    }

    wardContact(b,ward) {
        const net=this.api.net();
        if(net?.isClient||typeof b.id!=='string')return;
        this.end(b.by);
        const data={mode:'begin',id:b.id,by:b.by,kind:'ward',who:ward.id,d:b.dir.toArray()};
        this.add(data);
        net?.send({t:'opelectrum',...data});
    }

    add({by,id,kind,who,d}){
        const S=this.spells;
        if(this.links.has(by))return;
        const beams=[S._makeBeam(blue,white),S._makeBeam(blue,0xbceeff),S._makeBeam(blue,0x6abcff)];
        this.links.set(by,{by,id,kind,who,dir:new Vector3(...d),age:0,off:0,time:0,beams,nextPose:0});
        if(by===S._myId())S._succeeded('Electrum');
    }

    end(by=this.spells._myId(),send=false){
        const link=this.links.get(by);
        if(!link)return;
        this.links.delete(by);
        if(link.audio){
            const {source,gain}=link.audio;
            const now=this.api.audio()?.currentTime??0;
            gain.gain.setTargetAtTime(0,now,.035);
            source.stop(now+.14);
        }
        for(const beam of link.beams){beam.removeFromParent();beam.material.dispose();}
        if(send||this.api.net()?.isHost)this.api.net()?.send({t:'opelectrum',mode:'stop',by,id:link.id});
    }

    message(m,net){
        const S=this.spells;
        if(net.isHost){
            const link=this.links.get(m.from);
            if(!link||m.id!==link.id)return;
            if(m.mode==='stop')this.end(m.from);
            if(m.mode==='aim'&&validVec(m.d)){
                const next=new Vector3(...m.d);
                if(Math.abs(next.lengthSq()-1)<.03){link.dir.copy(next);link.sampled=true;}
            }
            return;
        }
        if(m.from!=='H')return;
        if(m.mode==='begin'&&typeof m.by==='string'&&typeof m.id==='string'&&validVec(m.d)&&
            (m.kind==='pig'?Number.isInteger(m.who)&&this.api.pigs[m.who]:['npc','player','ward'].includes(m.kind)&&typeof m.who==='string')){
            this.end(m.by);
            this.add(m);
        }
        if(m.mode==='stop'&&this.links.get(m.by)?.id===m.id)this.end(m.by);
        if(m.mode==='hit'&&m.who===S._myId()&&typeof m.by==='string'&&validVec(m.d)&&
            (m.amount===E.hit||m.amount===E.dps*E.tick))
            this.hitLocal(m.amount,new Vector3(...m.d),m.by,m.shielded,m.amount===E.hit);
    }

    target(link){
        const S=this.spells,me=S._myId();
        if(link.kind==='player'){
            if(link.who===me)return S.me.dead?null:{pos:this.api.player().pos};
            const remote=this.api.remotes().get(link.who);
            return remote&&!remote.dead?{pos:remote.P.pos}:null;
        }
        if(link.kind==='ward'){
            const ward=S.wards?.list.get(link.who);
            return ward?{pos:ward.c,ward}:null;
        }
        if(link.kind==='pig'){
            const pig=this.api.pigs[link.who];
            return pig&&!pig.dead&&!((pig.net?.f||0)&1)?{pos:pig.pos,pig}:null;
        }
        const npc=this.api.village?.()?.people.find(person=>person.id===link.who&&!person.dead);
        return npc?{pos:npc.pos,npc}:null;
    }

    update(dt){
        const S=this.spells,net=this.api.net(),me=S._myId();
        for(const link of this.links.values()){
            link.age+=dt;
            const mine=link.by===me,remote=mine?null:this.api.remotes().get(link.by);
            const target=this.target(link);
            const hand=mine?S.aim(false):S._beamHand({by:link.by,dir:link.dir.toArray()});
            if(!target||!hand||mine&&(S.me.dead||S.me.frozen>0||S.me.stun>0||this.api.rig()?.limp||S.api.wandHeld?.()===false||S.me.wandOut||
                this.api.armsLive()&&this.api.armRaised?.()===false)||remote?.dead){
                if(mine||!net?.isClient)this.end(link.by,mine);
                else for(const beam of link.beams)beam.visible=false;
                continue;
            }
            const origin=mine?hand.o:hand.point,dir=mine?hand.d:link.sampled?link.dir:hand.dir;
            const end=this.position.copy(target.pos);
            end.y+=target.pig?.sc!=null?.45*(target.pig.sc||1):.95;
            let wall,aimed;
            if(target.ward){
                const hit=S._worldHit(origin,this.contactPoint.copy(origin).addScaledVector(dir,reach),0,true);
                aimed=hit?.ward===target.ward;
                wall=aimed?hit:S._worldHit(origin,end,0,true);
            }else{
                const toward=this.direction.subVectors(end,origin),distance=toward.length();
                wall=S._worldHit(origin,end,0,true);
                aimed=distance<reach&&distance>.02&&toward.multiplyScalar(1/distance).dot(dir)>cone&&!wall;
            }
            if(mine){
                if(!S.noHarm&&S.mana<E.drain*dt){S.mana=0;this.end(me,true);this.api.hud('Мана кончилась — молния погасла');continue;}
                if(!S.noHarm)S.mana-=E.drain*dt;
                if(net?.isClient&&(link.nextPose-=dt)<=0){
                    link.nextPose=.1;
                    net.send({t:'opelectrum',mode:'aim',id:link.id,d:dir.toArray()});
                }
            }
            if(mine||!net?.isClient){
                link.off=aimed?0:link.off+dt;
                if(link.off>1){this.end(link.by,mine);continue;}
            }
            const shield=wall?null:S._shieldHit(origin,end,link.by,true);
            this.draw(link,origin,wall?.p||(shield?this.contactPoint.copy(origin).lerp(end,shield.t):end));
            this.crackle(link,origin);
            if(net?.isClient||!aimed)continue;
            link.time+=dt;
            while(link.time+1e-8>=E.tick){
                link.time=Math.max(0,link.time-E.tick);
                if(target.ward)S.wards.electrumTick(link.who,WARD.ELEC_DPS*E.tick,link.by,wall.p);
                else this.apply(link,E.dps*E.tick,shield?.sh,false,dir);
            }
        }
    }

    draw(link,from,to){
        const S=this.spells;
        const across=this.across.subVectors(to,from).cross(this.up).normalize();
        const first=this.first.copy(from).lerp(to,.34).addScaledVector(across,Math.sin(link.age*101)*.21);
        const second=this.second.copy(from).lerp(to,.69).addScaledVector(across,Math.cos(link.age*127)*.29);
        S._setBeam(link.beams[0],from,first,.041);
        S._setBeam(link.beams[1],first,second,.052);
        S._setBeam(link.beams[2],second,to,.036);
        if(Math.random()<.5)S.glow.spawn(to,across.multiplyScalar(3*Math.random()).setY(2*Math.random()),white,.034,.25,{drag:2});
    }

    crackle(link,point){
        const S=this.spells, context=this.api.audio();
        if(!context||context.state!=='running')return;
        if(!link.audio){
            const buffer=S.snd?.loopElectrum;
            if(!buffer)return;
            const source=context.createBufferSource(),gain=context.createGain();
            source.buffer=buffer;source.loop=true;gain.gain.value=0;
            source.connect(gain).connect(this.api.effectsGain?.()||context.destination);
            source.onended=()=>{source.disconnect();gain.disconnect();};
            source.start();
            link.audio={source,gain};
        }
        link.audio.gain.gain.setTargetAtTime(.68/(1+.12*point.distanceTo(this.api.player().pos)),context.currentTime,.06);
    }

    apply(link,amount,shield,initial,dir=link.dir){
        const S=this.spells;
        if(shield&&shield.by!==link.who)return;
        if(link.kind==='player'){
            if(link.who===S._myId())this.hitLocal(amount,dir,link.by,!!shield,initial);
            else this.api.net()?.sendTo(link.who,{t:'opelectrum',mode:'hit',from:'H',by:link.by,who:link.who,d:dir.toArray(),amount,shielded:!!shield});
            return;
        }
        const target=this.target(link);
        if(target?.npc){
            if(shield){
                const cost=initial?E.cost/2:2.5*E.tick;
                if(target.npc.mana>=cost){target.npc.mana-=cost;return;}
                target.npc.mana=0;
                shield.dead=true;
            }
            this.api.village().hit(target.npc,amount,dir,link.by);
        }
        if(target?.pig){
            const pig=target.pig;
            pig.hp=(pig.hp??20)-amount;
            if(pig.hp<=0){pig.dead=true;pig.ko=1e9;pig.state='ko';pig.deadAt=performance.now();}
        }
    }

    hitLocal(amount,dir,by,shielded,initial){
        const S=this.spells;
        if(S.me.dead||S.noHarm)return;
        const shield=S.shields.find(sh=>sh.by===S._myId()&&!sh.dead);
        if(shield?.gods&&S.godsShield.hit('Electrum',dir,1,shielded)<=0)return;
        if(shielded&&shield&&!shield.gods){
            const cost=initial?E.cost/2:2.5*E.tick;
            if(S.mana>=cost){S.mana-=cost;return;}
            S.mana=0;
            S.shatterShield(shield);
        }
        S._damage(amount,by);
    }
}
