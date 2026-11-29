import { Vector3 } from 'three';
import { HouseWards, WARD, bodyPush } from '../src/game/HouseWards.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';

const V3=Vector3,up=new V3(0,1,0),point=new V3();
const safePoint=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const wardOps=new Set(['new','set','grow','grant','feed','inv','vis','dispel']);

export class OpushkaHouseWards extends HouseWards {
    constructor(spells) {
        const api=spells.api,group={get position(){return api.player().pos;}},remotes=new Map();
        const cost=name=>(SPELL_COST[name]??0)*elementK(api.element?.(),name);
        const game={
            get authority(){return !api.net()?.isClient;},
            get scene(){return api.scene;},
            get net(){return api.net();},
            get localId(){return spells._myId();},
            get config(){return {mode:spells.noHarm?'creative':'opushka'};},
            character:{group},remotes,
            hud:{setVoice:message=>api.hud(message),toast:message=>api.hud(message)},
            playerName:id=>api.nameOf(id),
            combat:{
                get enabled(){return !spells.noHarm;},
                get dead(){return spells.me.dead;},
                get frozen(){return spells.me.frozen;},
                get stunned(){return spells.me.stun;},
                get fatigue(){return spells.mana;},
                set fatigue(value){spells.mana=value;},
                costOf:cost,
                check:name=>!spells.noHarm&&spells.mana<cost(name)?'wardNoMana':null,
                pay:name=>{if(!spells.noHarm)spells.mana-=cost(name);},
                drain:value=>{
                    if(spells.noHarm)return true;
                    if(spells.mana<value)return false;
                    spells.mana-=value;
                    return true;
                },
                damage:(hp,by)=>spells._damage(hp,by),
            },
            impact:{apply:({v})=>{const p=api.player();p.vel.add(v);p.vy=Math.max(1.2,p.vy);p.grounded=false;}},
            fx:{
                spark:(pos,color,size,vel,time)=>spells.glow.spawn(pos,vel,color,size,time),
                lightFlash:(pos,color,power,time)=>spells.flash(pos,color,power,time),
            },
            sound:{
                playWhoosh:()=>spells.sound('whoosh',api.player().pos,.22),
                playCrack:(pos,vol)=>spells.sound('stoneHit',pos,vol),
                playExplosion:(pos,_eye,vol)=>spells.sound('blast',pos,vol),
                playFrozenHit:pos=>spells.sound('freeze',pos,.64),
                playClang:()=>spells.sound('hit',api.player().pos,.4),
            },
            sync:{
                wardOp:op=>api.net()?.send({t:'opward',op}),
                wards:(list,gone)=>api.net()?.send({t:'opward',list,gone}),
            },
        };
        super(game);
        this.spells=spells;
        this.api=api;
        game.terrain={data:{raycast:(o,d,len)=>this.traceSite(o,d,len)?.p||null}};
        game.fx.lightning=()=>{};
    }

    keyOf(peerId) {
        const {net,localId}=this.game;
        if(!net?.active)return 'local';
        const id=peerId==='local'?localId:peerId;
        return (id===localId?net.pid:net.players.get(id)?.pid)||'op:'+id;
    }

    traceSite(o,d,len) {
        for(let i=0;i<len;i+=5){
            const a=o.clone().addScaledVector(d,i),b=o.clone().addScaledVector(d,Math.min(len,i+5));
            const hit=this.spells._worldHit(a,b,0,false,null,true);
            if(hit)return hit;
        }
        return null;
    }

    _hand() {
        const S=this.spells,api=this.api;
        if(S.me.dead||S.me.frozen||S.me.stun)return null;
        const free=S.noHarm&&!api.wandHeld?.();
        if(!free&&(!api.wandHeld?.()||S.me.wandOut)||api.armRaised?.()===false)return null;
        const side=api.wandHand?.()||'R',hand=free&&api.armsLive()?S.waterGrip(side):null;
        if(hand)return {side,o:hand.p,d:hand.d};
        const {o,d}=S.aim(false);
        return {side,o,d};
    }

    _aimHouse(o,d) {
        const hit=this.traceSite(o,d,WARD.AIM);
        if(!hit)return {why:'noHouse'};
        const home=hit.part?.home;
        if(!home)return {at:hit.p};
        const {x,y,z,width,depth}=home,town=hit.town;
        const c=new V3(x,y,z);
        let need=0;
        for(const part of town.parts){
            if(part.home!==home||part.broken)continue;
            const {min,max}=part.bounds;
            need=Math.max(need,Math.hypot(Math.max(x-min.x,max.x-x),Math.max(0,max.y-y),Math.max(z-min.z,max.z-z)));
        }
        if(!Number.isFinite(need))need=Math.hypot(width,depth)*.5;
        return {house:{c,floor:y,need},at:hit.p};
    }

    // The heightfield is already the land behind the disappearing house.
    _makeDisc() { return null; }

    _groundY(c,r) {
        const heights=[];
        for(let i=0;i<16;i++){
            const a=i*Math.PI/8;
            heights.push(this.api.groundH(c.x+Math.cos(a)*(r+1.5),c.z+Math.sin(a)*(r+1.5)));
        }
        return heights.sort((a,b)=>a-b)[8];
    }

    _casterHand(w,key=w.owner) {
        if(key===this.myKey)return super._casterHand(w,key);
        for(const [id,remote] of this.api.remotes()){
            if(this.keyOf(id)!==key||remote.dead)continue;
            const rig=remote.rig,wand=rig?.fingers?.[rig.activeHand||'R']?.wand;
            if(wand?.visible){
                wand.updateWorldMatrix(true,false);
                return {o:wand.getWorldPosition(new V3()),d:up.clone().transformDirection(wand.matrixWorld)};
            }
            const p=remote.P.pos;
            return {o:new V3(p.x,p.y+1.45,p.z),d:new V3(-Math.sin(remote.P.yaw),0,-Math.cos(remote.P.yaw))};
        }
        return null;
    }

    _creatures(dt) {
        const village=this.api.village(),residents=village?.people||[];
        for(const ward of this.list.values()){
            for(const person of residents)this.pushCreature(ward,person,person.id,dt,
                d=>village.hit(person,WARD.SHOVE_HP,d,null,{push:WARD.SHOVE_V,up:1,stun:.4}));
            this.api.pigs.forEach((pig,i)=>{
                this.pushCreature(ward,pig,'pig:'+i,dt,d=>{
                    pig.vel.addScaledVector(d,WARD.SHOVE_V);
                    pig.hp=Math.max(1,pig.hp-WARD.SHOVE_HP);
                });
            });
        }
    }

    pushCreature(ward,actor,id,dt,shove) {
        if(actor.dead)return;
        const p=actor.pos,push=bodyPush(ward,p.x,p.y,p.y+1.75,p.z,.37);
        if(!push)return;
        const k=push.depth<1.2?1:Math.min(1,5*dt/push.depth);
        p.x+=push.x*k;p.z+=push.z*k;
        this._wake(ward,point.set(p.x,p.y+1,p.z));
        if(push.depth<1.2&&this._pressing(id,push.depth/Math.max(.001,dt),dt))shove(new V3(push.x,0,push.z).normalize());
    }

    update(dt) {
        if(this.list.size){
            const peers=this.api.remotes(),remotes=this.game.remotes;
            for(const id of remotes.keys())if(!peers.has(id))remotes.delete(id);
            for(const [id,remote] of peers){
                let r=remotes.get(id);
                if(!r){r={};remotes.set(id,r);}
                r.dead=remote.dead;r.position=remote.P.pos;
            }
        }
        super.update(dt);
    }

    stopFeed() {
        if(this.auth||!this.feeding?.acc)return super.stopFeed();
        const pending=this.feeding;
        this._sendFeed(pending,pending.acc,false);
        pending.acc=0;
        this.feeding=null;
        this.log.push({ev:'feedEnd',id:pending.id});
        return true;
    }

    sync(id,net) {
        if(this.list.size)net.sendTo(id,{t:'opward',list:this.netList()});
    }

    receive(m,net) {
        if(net.isClient){
            if(m.from==='H'&&Array.isArray(m.list))this.applyNet(m.list,m.gone);
            return;
        }
        const op=m.op;
        if(!m.from||!op||!wardOps.has(op.op)||typeof op.id!=='string'||op.id.length>60)return;
        if(op.op==='new'){
            const remote=this.api.remotes().get(m.from),p=remote?.target;
            if(!p||remote.dead||!safePoint(op.c)||!safePoint(op.f)||!safePoint(op.a)||this.list.size>=96)return;
            if(point.fromArray(op.f).distanceToSquared(p)>4**2||point.fromArray(op.c).distanceToSquared(p)>(WARD.AIM+20)**2)return;
        }
        if(op.op==='grant'){
            const ward=this.list.get(op.id),remote=this.api.remotes().get(m.from),p=remote?.target;
            if(!ward||!p||remote.dead||op.to===m.from||!net.players.has(op.to)||
                Math.hypot(p.x-ward.c.x,p.y+1-ward.c.y,p.z-ward.c.z)>=ward.r+WARD.GRANT_NEAR)return;
        }
        this.apply(op,m.from);
    }
}
