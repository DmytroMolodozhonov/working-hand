import { Vector3 } from 'three';
import { SunRay } from '../src/game/SunRay.js';
import { SUNRAY, angleDeg, packPower, sunPower } from '../src/game/SunRayRules.js';

const handKey = side => side==='left'?'L':'R';
const position = value => Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const earthPower = sunPower(2);

export class OpushkaSunRay extends SunRay {
    constructor(spells) {
        const api=spells.api;
        const side=()=>api.wandHand?.()==='L'?'left':'right';
        super({
            scene:api.scene,
            get localId(){return spells._myId();},
            get camera(){return api.camera;},
            get remotes(){return api.remotes();},
            get isDeadLocal(){return !!spells.me.dead;},
            character:{
                group:{get position(){return api.player().pos;}},
                isArmRaised:hand=>api.wandHeld?.()!==false&&!spells.me.wandOut&&(!api.armsLive()||api.armRaised?.(handKey(hand))),
            },
            wandSide:side,
            wandMagic:{tip:(origin,dir)=>{
                const aim=spells.aim(false);
                origin.copy(aim.o);
                dir.copy(aim.d);
                return origin;
            }},
            world:{trueSun:out=>out.copy(api.sunDirection())},
            collision:{ceilingAt:(x,z,y)=>api.stormCeiling?.(new Vector3(x,y,z))??Infinity},
            get swim(){return {underwater:api.player().pos.y<-.5&&!!api.player().swimming};},
            get storm(){return spells.weather.storm;},
            combat:{
                check:()=>!spells.noHarm&&spells.mana<SUNRAY.COST?'Не хватает маны':null,
                pay:()=>{if(!spells.noHarm)spells.mana-=SUNRAY.COST;},
            },
            hud:{setVoice:text=>api.hud(text.replace(/<[^>]+>/g,''))},
            fx:{
                get shake(){return spells.shake;},
                set shake(value){spells.shake=value;},
                spark:(point,color,size,velocity,life)=>{
                    if(color===0x2a2620)spells.smoke.spawn(point,velocity,color,size,life,{grow:.65,alpha:.4});
                    else spells.glow.spawn(point,velocity,color,size*.36,life,{grav:0});
                },
                lightFlash:(point,color,strength,time)=>spells.flash(point,color,strength*.45,time),
            },
            sound:{playSpellFx:(key,point)=>spells.sound(key==='fxSunRayFire'?'sunburst':'gust',point||api.player().pos,.67)},
        });
        this.api=api;
        this.spells=spells;
        this.game.spells={cast:(name,o,d,side,by)=>name==='SunRay'?this.start(o,d,by,side):this.fire(o,d,by,side)};
        this.game.sync={
            spell:(name,o,d,side)=>{
                const aim=name==='SunRay'?spells.aim(false):null;
                this.publish(name==='SunRay'?'charge':'fire',{o:(aim?.o||o).toArray(),d:(aim?.d||d).clone().normalize().toArray(),side});
            },
            stopSpells:()=>this.publish('stop'),
        };
        this.remoteCharges=new Map();
    }

    publish(mode,data={}) {
        this.api.net()?.send({t:'opsunray',mode,by:this.spells._myId(),...data});
    }

    cancel(why='stop') {
        const stopped=super.cancel(why);
        if(stopped&&why==='quiet')this.publish('stop');
        return stopped;
    }

    message(m,net) {
        if(!m.from||m.from===this.spells._myId())return;
        if(net.isClient&&m.from==='H'){
            if(m.mode==='success'){this.spells._succeeded('SunRay');return;}
            if(m.mode==='burned'){
                if(!Array.isArray(m.residents)||m.residents.length>120||!position(m.d))return;
                const dead=new Set(m.residents.filter(id=>typeof id==='string'));
                const direction=new Vector3(...m.d);
                for(const npc of this.api.village?.()?.people||[]){
                    if(!dead.has(npc.id)||npc.dead)continue;
                    npc.hp=0;
                    npc.dead=true;
                    this.api.fallResident?.(npc,direction,2);
                }
                return;
            }
        }
        const by=net.isHost?m.from:m.by;
        if(!by||by===this.spells._myId()||net.isClient&&m.from!=='H')return;
        if(m.mode==='stop'){
            this.stopBy(by);
            this.remoteCharges.delete(by);
        }else{
            if(!position(m.o)||!position(m.d)||!['left','right'].includes(m.side))return;
            const origin=new Vector3(...m.o),dir=new Vector3(...m.d);
            const body=this.spells._bodyOf(by);
            if(Math.abs(dir.lengthSq()-1)>.025||net.isHost&&(!body||origin.distanceToSquared(body)>6**2))return;
            if(m.mode==='charge'){
                if(net.isHost){
                    const sun=this.sunDir();
                    if(this.remoteCharges.has(by)||sun.y<SUNRAY.MIN_ELEV||angleDeg(dir,sun)>SUNRAY.AIM_DEG||
                        this.api.skyOpen?.(body.clone().add(new Vector3(0,1.1,0)))===false||this.game.storm.raining&&this.game.storm.k>.5)return;
                }
                this.remoteCharges.set(by,0);
                this.start(origin,dir,by,m.side);
            }else if(m.mode==='fire'){
                const elapsed=this.remoteCharges.get(by);
                if(net.isHost&&(!Number.isFinite(elapsed)||elapsed<SUNRAY.CHARGE_T-.18||elapsed>SUNRAY.CHARGE_T+SUNRAY.HOLD_T+1))return;
                this.remoteCharges.delete(by);
                this.fire(origin,dir.multiplyScalar(packPower(earthPower)),by,m.side);
            }else return;
        }
        if(net.isHost)net.send({...m,by});
    }

    _tip(by,side,out) {
        if(by===this.spells._myId())return super._tip(by,side,out);
        const remote=this.api.remotes().get(by);
        if(!remote||remote.dead||remote.st&20)return null;
        const arm=remote.arms?.dirs?.[handKey(side)];
        if(arm?.ok||Number.isFinite(remote.P.yaw)&&Number.isFinite(remote.P.pitch)){
            const aim=this.spells._beamHand({by});
            if(aim){out.copy(aim.point);return aim.dir;}
        }
        if(this.beams.some(beam=>beam.by===by))return null;
        out.copy(remote.P.pos).add(new Vector3(0,1.4,0));
        return this.sunDir(new Vector3());
    }

    _reachOf(o,d,out) {
        out.copy(o).addScaledVector(d,SUNRAY.REACH);
        const collision=this.spells._worldHit(o,out,0);
        if(collision)out.copy(collision.p);
        return o.distanceTo(out);
    }

    update(dt) {
        if(this.busy&&(this.api.wandHeld?.()===false||this.spells.me.wandOut))this.cancel('quiet');
        super.update(dt);
        if(this.api.net()?.isClient)return;
        for(const beam of this.beams)if(!beam.hurt&&beam.t>=.16)this.burn(beam);
        for(const [by,elapsed] of this.remoteCharges){
            if(elapsed>52||!this.api.remotes().has(by))this.remoteCharges.delete(by);
            else this.remoteCharges.set(by,elapsed+dt);
        }
    }

    burn(beam) {
        beam.hurt=true;
        const S=this.spells,end=beam.E;
        const path=end.clone().sub(beam.o),length=path.length();
        if(length<=.02)return;
        path.divideScalar(length);
        let count=0;
        const residents=[];
        for(const target of S._targets()){
            if(target.kind!=='resident'&&target.kind!=='pig')continue;
            const relative=target.c.clone().sub(beam.o),along=relative.dot(path);
            if(along<0||along>=length||relative.addScaledVector(path,-along).lengthSq()>(SUNRAY.WIDTH+target.r)**2)continue;
            if(S._worldHit(beam.o,target.c,0))continue;
            count++;
            if(target.kind==='resident'){
                this.api.village()?.hit(target.npc,target.npc.hp+1,path,beam.by,{stun:3});
                residents.push(target.id);
            }else{
                const pig=target.pg;
                pig.hp=0;
                pig.dead=true;
                pig.ko=1e9;
                pig.state='ko';
                pig.deadAt=performance.now();
            }
        }
        if(residents.length)this.api.net()?.send({t:'opsunray',mode:'burned',residents,d:path.toArray()});
        if(!count)return;
        if(beam.by===S._myId())S._succeeded('SunRay');
        else this.api.net()?.sendTo(beam.by,{t:'opsunray',from:'H',mode:'success'});
    }
}
