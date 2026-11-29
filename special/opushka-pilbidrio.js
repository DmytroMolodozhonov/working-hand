import { Vector3 } from 'three';
import { DEATH, dropSpot, skeletonModel } from '../src/game/Death.js';
import { StrongMagic } from '../src/game/StrongMagic.js';
import { STRONG, pilbidrioBursts } from '../src/game/StrongSpells.js';
import { ITEM_INFO, disposeModel } from '../src/game/ItemTypes.js';
import { WEAPON_SPECS } from '../src/entities/WeaponModels.js';

const DAMAGE=STRONG.Pilbidrio.dmg;
const point=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const handOK=hand=>hand==='L'||hand==='R';
const validGear=item=>item&&typeof item.kind==='string'&&(Object.hasOwn(ITEM_INFO,item.kind)||item.kind==='res')&&
    (item.kind!=='weapon'||Object.hasOwn(WEAPON_SPECS,item.type))&&
    (item.count===undefined||Number.isInteger(item.count)&&item.count>0&&item.count<=1000000);

export class OpushkaPilbidrio {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.bones=new Map();
        this.drops=new Map();
        this.pending=new Set();
        this.fx=new StrongMagic({fx:{
            lightFlash:(p,color,size,life)=>spells.flash(p,color,size*.4,life),
            spark:(p,color,size,v,life)=>spells.glow.spawn(p,v,color,size*.26,life,{grav:2,drag:1.3}),
            debris:{spawn:(x,y,z,vx,vy,vz,color,size,life,{gravity=9.8}={})=>spells.smoke.spawn(
                new Vector3(x,y,z),new Vector3(vx,vy,vz),color,size*.48,life,{grav:gravity,solid:true})},
        }});
    }

    burstAt(base,kind,scale=1) {
        const at=base.clone().add(new Vector3(0,scale*.87,0));
        this.fx.burstLook(at,scale,kind);
        this.spells.sound('fxPilbidrio',at,.75);
    }

    hitLiving(target,direction,by) {
        const {api}=this;
        const net=api.net();
        if(net?.isClient)return;
        const resident=target.kind==='resident',creature=resident?target.npc:api.pigs[target.i];
        if(!creature||creature.dead)return;
        if(!pilbidrioBursts(creature.hp??20)){
            if(resident)api.village().hit(creature,DAMAGE,direction,by);
            else creature.hp-=DAMAGE;
            return;
        }
        this.burstAt(creature.pos,'flesh',resident ? .87 : .6);
        if(resident){
            api.village().hit(creature,DAMAGE,direction,by);
            api.village().dropBurstGear(creature);
            creature.burst=true;
            creature.rig.holder.visible=false;
        }else{
            creature.dead=true;
            creature.hp=0;
            creature.ko=1e9;
            creature.state='ko';
            creature.deadAt=performance.now();
            creature.burst=true;
            creature.root.visible=false;
            net?.send({t:'oppilbidrio',mode:'pig',i:target.i,p:creature.pos.toArray()});
        }
    }

    shieldHit(shield,direction,by) {
        const {spells,api}=this;
        if(!shield){this.hitPlayer(DAMAGE,by);return;}
        if(shield.gods){
            this.hitPlayer(DAMAGE*spells.godsShield.hit('Pilbidrio',direction,1,true),by);
            return;
        }
        if(spells.noHarm)return;
        const cost=STRONG.Pilbidrio.cost*.5;
        const breaks=spells.mana<cost;
        spells.mana=Math.max(0,spells.mana-cost);
        if(!breaks)return;
        shield.dead=true;
        api.net()?.send({t:'opshield-shatter',id:shield.castId},true);
        this.hitPlayer(DAMAGE,by);
    }

    hitPlayer(amount,by) {
        const {spells,api}=this;
        if(spells.noHarm||spells.me.dead||!(amount>0))return;
        if(amount<DAMAGE||!pilbidrioBursts(spells.me.hp)){
            spells._damage(amount,by);
            return;
        }
        this.recordDeath('bones');
        spells.me.burst=true;
        spells._damage(DAMAGE,by);
    }

    recordDeath(stage) {
        const {spells,api}=this,{pos,faceYaw}=api.player();
        const base=pos.clone();
        const floor=api.liftFloor?.(base.x,base.z,base.y+.5);
        if(Number.isFinite(floor))base.y=floor;
        if(stage==='bones')this.burstAt(pos,'flesh');
        const owner=spells._myId();
        const id=owner+':bones:'+Date.now().toString(36)+':'+(++spells._seq);
        const legacy=spells.captureLegacy();
        const data={id,owner,p:base.toArray(),yaw:faceYaw,stage,look:api.heroLook?.(),hand:api.wandHand?.(),hasPower:!!legacy};
        if(!this.addBones(data,legacy))return false;
        const inventory=api.inventory?.(),gear=inventory?.takeDeathGear()||[];
        spells.me.wandOut=null;
        spells._wandLampOff();
        this.dropGear(data,gear);
        api.net()?.send({t:'oppilbidrio',mode:'bones',d:data,burst:pos.toArray(),gear});
        return true;
    }

    addBones({id,owner,p,yaw,stage,age,look,hand,seal,spent,hasPower},legacy=null) {
        if(typeof id!=='string'||typeof owner!=='string'||id.length>160||!id.startsWith(owner+':bones:')||
            !point(p)||!Number.isFinite(yaw)||this.bones.has(id))return false;
        const body=stage==='body';
        const bone={id,owner,p,yaw,stage:body?'body':'bones',age:Number.isFinite(age)?Math.max(0,age):body?0:DEATH.BODY_S,look,hand,
            legacy:spent?null:legacy,hasPower:!spent&&!!(legacy||hasPower),seal:seal||null,spent:!!spent,model:null};
        this.bones.set(id,bone);
        if(bone.stage==='body'&&bone.age<DEATH.BODY_S&&this.api.makeDeathAvatar){
            this.api.makeDeathAvatar(bone).then(model=>{
                if(bone.stage==='body')bone.model=model;
                else this.removeModel(model);
            }).catch(()=>{
                if(bone.stage==='body')this.drawBones(bone);
            });
        }else this.drawBones(bone);
        return true;
    }

    removeModel(model) {
        if(!model)return;
        model.removeFromParent();
        disposeModel(model);
    }

    drawBones(bone) {
        this.removeModel(bone.model);
        const model=skeletonModel();
        const [x,y,z]=bone.p;
        bone.p=[x,this.api.liftFloor?.(x,z,y+.55)??y,z];
        model.position.fromArray(bone.p);
        model.rotation.y=bone.yaw;
        model.scale.setScalar(.61);
        bone.stage='bones';
        bone.model=model;
        this.api.scene.add(model);
    }

    ageBodies(dt) {
        for(const [id,bone] of this.bones){
            bone.age+=dt;
            if(bone.stage==='body'&&bone.age>=DEATH.BODY_S)this.drawBones(bone);
            if(!bone.hasPower&&!bone.seal&&bone.age>=DEATH.BODY_S+DEATH.BONES_S){
                this.removeModel(bone.model);
                this.bones.delete(id);
            }
        }
    }

    snapshot() {
        return [...this.bones.values()].map(({model,...bone})=>bone);
    }

    restore(records) {
        if(Array.isArray(records))for(const record of records)if(record)this.addBones(record,record.legacy);
    }

    dropGear(record,gear) {
        const inv=this.api.inventory?.(),net=this.api.net();
        if(!inv||!Array.isArray(gear))return;
        const base=new Vector3(...record.p);
        const items=gear.slice(0,48).filter(validGear);
        items.forEach((item,i)=>{
            const {x,z}=dropSpot(i,items.length,.8);
            const id=record.id+':'+i;
            const entry=inv.dropLoose(net?{...item,uid:id}:item,base.clone().add(new Vector3(x,.46,z)),new Vector3(x*1.25,1.6,z*1.25));
            if(net){
                entry.onTake=hand=>this.takeGear(id,hand);
                this.drops.set(id,entry);
            }
        });
    }

    takeGear(id,hand) {
        const net=this.api.net(),entry=this.drops.get(id),inv=this.api.inventory();
        if(!entry||this.pending.has(id))return false;
        if(net?.isClient){
            this.pending.add(id);
            setTimeout(()=>this.pending.delete(id),800);
            net.send({t:'oppilbidrio',mode:'take',id,hand});
            return false;
        }
        if(!inv.takeInHand(entry.item,hand))return false;
        this.clearDrop(id);
        net?.send({t:'oppilbidrio',mode:'gone',id});
        return true;
    }

    clearDrop(id) {
        const entry=this.drops.get(id);
        if(!entry)return;
        this.drops.delete(id);
        this.api.inventory().discardLoose(entry);
    }

    sync(id,net) {
        for(const {model,legacy,...d} of this.bones.values()){
            net.sendTo(id,{t:'oppilbidrio',mode:'state',from:'H',d});
        }
        for(const [key,entry] of this.drops){
            net.sendTo(id,{t:'oppilbidrio',mode:'drop',from:'H',id:key,item:entry.item,p:entry.model.position.toArray()});
        }
    }

    message(m,net) {
        if(net.isHost){
            if(m.mode==='take'&&handOK(m.hand)){
                const entry=this.drops.get(m.id),peer=this.api.remotes().get(m.from);
                if(!entry||!peer?.target||peer.dead||peer.P.pos.distanceToSquared(entry.model.position)>3**2)return;
                this.clearDrop(m.id);
                net.send({t:'oppilbidrio',mode:'gone',id:m.id});
                net.sendTo(m.from,{t:'oppilbidrio',mode:'grant',from:'H',id:m.id,item:entry.item,hand:m.hand});
                return;
            }
            if(m.mode!=='bones')return;
        }else if(!net.isClient||m.from!=='H')return;
        if(m.mode==='pig'&&Number.isInteger(m.i)&&point(m.p)){
            const pig=this.api.pigs[m.i];
            if(!pig)return;
            pig.burst=true;
            pig.root.visible=false;
            this.burstAt(new Vector3(...m.p),'flesh',.6);
        }else if(m.mode==='state'&&m.d)this.addBones(m.d);
        else if(m.mode==='drop'&&typeof m.id==='string'&&validGear(m.item)&&point(m.p)&&!this.drops.has(m.id)){
            const entry=this.api.inventory().placeLoose(m.item,new Vector3(...m.p),0,hand=>this.takeGear(m.id,hand));
            this.drops.set(m.id,entry);
        }else if(m.mode==='gone')this.clearDrop(m.id);
        else if(m.mode==='grant'&&handOK(m.hand)&&validGear(m.item)){
            const inv=this.api.inventory();
            this.pending.delete(m.id);
            if(!inv.takeInHand(m.item,m.hand)&&!inv.storeItem(m.item))inv.placeLoose(m.item,this.api.player().pos,.28);
        }else if(m.mode==='bones')this.receiveDeath(m,net);
    }

    receiveDeath(m,net) {
        const {d,burst}=m;
        if(!d||!point(d.p)||!point(burst)||this.bones.has(d.id))return;
        if(net.isHost){
            const peer=this.api.remotes().get(m.from);
            if(!peer?.target||peer.P.pos.distanceToSquared(new Vector3(...burst))>4**2||d.owner!==m.from||
                Math.hypot(d.p[0]-burst[0],d.p[2]-burst[2])>.1)return;
        }
        if(!this.addBones(d))return;
        this.dropGear(d,m.gear);
        if(d.stage!=='body')this.burstAt(new Vector3(...burst),'flesh');
        if(net.isHost)net.send({t:'oppilbidrio',mode:'bones',d,burst,gear:Array.isArray(m.gear)?m.gear.slice(0,48).filter(validGear):[]});
    }
}
