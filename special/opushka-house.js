import { Vector3 } from 'three';
import { BLOCK } from '../src/world/Terrain.js';
import { HOUSE_LEVELS, HOUSE_REACH, MAGIC_TIME, MAX_LEVEL, TREE_RADIUS } from '../src/world/MagicHouse.js';
import { HOUSE_MAGIC, countPile, missingFor } from '../src/game/HouseMagic.js';
import { cleanClaim, stockOf, stockTake } from '../src/game/Stock.js';
import { HouseMagicFx } from '../src/fx/HouseMagicFx.js';
import { Chest } from '../src/entities/Chest.js';
import { ITEM_INFO, newUid } from '../src/game/ItemTypes.js';
import { earthIsDay } from '../src/game/TimeTurn.js';
import { BED_COLORS, bedColorName } from '../src/game/BedRules.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';

const V3=Vector3, point=new V3(), velocity=new V3(), NAME='CreateHouse', IMPROVE='ImproveHouse', FIRST_SITE=10000;
const validVector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const SIZE=[[7,5.8],[9,6.8],[11,7.6],[13,8.5],[15,9.4]];
function planOf(rec){
    const [width,depth]=SIZE[rec.level-1];
    return {dx:0,dz:0,width,depth,style:rec.level===5?'manor':'cottage',
        variant:rec.id%5,yaw:rec.yaw,level:rec.level};
}
const kindOf=item=>item.kind==='wool'?'wool':
    (item.kind==='blocks'||item.kind==='res')&&item.block===BLOCK.SAND?'sand':null;

export class OpushkaHouse {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.records=new Map();
        this.furniture=new Map();
        this.sleepPeers=new Map();
        this.deposits=new Map();
        this.furnitureAt=0;
        this.lastId=FIRST_SITE-1;
        this.clock=0;
    }

    inventory() {
        const inv=this.api.inventory();
        return {inventory:inv,items:{held:{left:inv.held.L,right:inv.held.R},releaseHand:side=>inv.release(side==='left'?'L':'R')}};
    }

    aim(pos,o,d,free,improve=false) {
        for(let i=0;i<HOUSE_MAGIC.AIM;i+=6){
            const hit=this.spells._worldHit(o.clone().addScaledVector(d,i),o.clone().addScaledVector(d,i+6),0,true);
            if(hit?.kind==='ground'||improve&&hit?.kind==='house')return hit.p;
            if(hit)return null;
        }
        if(!free)return null;
        const h=new V3(d.x,0,d.z);
        if(h.lengthSq()<.01)h.set(0,0,-1);
        const p=pos.clone().addScaledVector(h.normalize(),HOUSE_MAGIC.AHEAD);
        return p.setY(this.api.groundH(p.x,p.z));
    }

    cast(name=NAME) {
        const S=this.spells,{api}=this,net=api.net(),free=!!S.noHarm,improve=name===IMPROVE;
        if(this.job||this.pending){api.hud('Дождитесь окончания строительства');return;}
        if(!free&&!api.wandHeld()){api.hud('Возьмите палочку и укажите место для дома');return;}
        const {o,d}=S.aim(free&&!api.wandHeld()),pos=api.player().pos;
        const at=this.aim(pos,o,d,free,improve);
        if(!at){api.hud(improve?'Укажите на дом, созданный магией':'Укажите палочкой на землю в пределах 30 м');return;}
        const target=improve?this.improveTarget(at,pos,free):null;
        if(target?.why){api.hud(target.why);return;}
        const level=(target?.rec.level||0)+1,cost=free?0:HOUSE_LEVELS[level].mana*elementK(api.element(),name);
        if(S.mana<cost){api.hud('Для строительства нужно '+cost+' маны');return;}
        const inv=stockOf(this.inventory()),id=++S._seq;
        if(net?.isClient){
            const onGround=countPile(this.pile(at,pos).map(entry=>entry.item));
            inv.sand+=onGround.sand;inv.wool+=onGround.wool;
            S.mana-=cost;
            this.pending={id,cost,until:this.clock+8,at,pos:pos.clone(),level,house:target?.rec.id};
            net.send({t:'ophouse',a:'ask',id,inv,o:o.toArray(),d:d.toArray(),level,house:target?.rec.id});
        }else{
            const why=this.start(at,pos,inv,S._myId(),id,free,target?.rec);
            if(why){api.hud(why);return;}
            S.mana-=cost;
        }
    }

    bedTarget(origin,direction,player){
        const hit=this.spells._worldHit(origin,origin.clone().addScaledVector(direction,12),0);
        const direct=hit?.part?.bed?.blanket;
        if(direct&&!direct.broken)return {town:hit.town,blanket:direct};

        let best=null,bestScore=Infinity,near=null;
        const offset=new V3();
        for(const town of this.api.village().active)for(const home of town.homes)for(const bed of home.beds||[]){
            const blanket=bed.blanket;
            if(blanket.broken)continue;
            const center=blanket.mesh.position;
            const distance=offset.subVectors(center,origin).length();
            const along=offset.dot(direction);
            const off=offset.addScaledVector(direction,-Math.max(0,along)).length();
            const score=off/Math.max(1,distance)+(off<2.4?0:1);
            const aimed=distance<=15&&along>=-1&&off<3&&score<bestScore;
            const beside=!near&&player&&bed.stand.distanceToSquared(player)<.8**2;
            if(!aimed&&!beside)continue;
            const sight=this.spells._worldHit(origin,center,0);
            if(sight&&sight.part?.bed!==bed)continue;
            if(aimed){best={town,blanket};bestScore=score;}
            if(beside)near={town,blanket};
        }
        return best||near;
    }

    castColor(color){
        const S=this.spells,{api}=this,net=api.net();
        if(!color){api.hud('Назовите цвет · «Change a color синий»');return;}
        if(this.colorPending||this.clock<(this.colorReady||0))return;
        const main=api.wandHand(),off=main==='L'?'R':'L';
        const hand=!api.wandHeld()&&api.armsLive()?S.waterGrip(api.armRaised(main)?main:off):null;
        const {o,d}=hand?{o:hand.p,d:hand.d}:S.aim(false);
        const target=this.bedTarget(o,d,api.player().pos);
        if(!target){api.hud('Покажите на кровать в пределах 12 м');return;}
        if(target.blanket.bedColor===color){api.hud('Кровать уже этого цвета');return;}
        const cost=S.noHarm?0:SPELL_COST.ChangeColor*elementK(api.element(),'ChangeColor');
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        S.mana-=cost;
        this.colorReady=this.clock+1.2;
        if(net?.isClient){
            const id=++S._seq;
            this.colorPending={id,cost,until:this.clock+8};
            net.send({t:'ophouse',a:'color-ask',id,o:o.toArray(),d:d.toArray(),color});
        }else this.dyeBed(target,color,S._myId());
    }

    dyeBed({town,blanket},color,by,id){
        if(!town.dyeBlanket(blanket,color))return false;
        this.colorEffect(blanket,color,by);
        this.api.net()?.send({t:'ophouse',a:'color',town:town.id,key:blanket.key,color,by,id});
        return true;
    }

    colorEffect(blanket,color,by){
        const S=this.spells,p=blanket.mesh.position;
        S.flash(p,BED_COLORS[color].hex,1.1,.27);
        S.sound('cast',p,.34);
        if(by!==S._myId())return;
        S._succeeded('ChangeColor');
        this.api.hud('Кровать стала: '+bedColorName(color));
    }

    refundColor(){
        const S=this.spells,pending=this.colorPending;
        if(!pending)return;
        S.mana=Math.min(S.maxMana,S.mana+pending.cost);
        this.colorPending=null;
    }

    improveTarget(at,pos,free) {
        let rec=null,dist=HOUSE_MAGIC.NEAR_HOUSE;
        for(const home of this.records.values()){
            const r=Math.hypot(at.x-home.x,at.z-home.z);
            if(r<dist){rec=home;dist=r;}
        }
        if(!rec)return {why:'Рядом нет дома, созданного магией'};
        if(rec.level>=MAX_LEVEL)return {why:'Дом уже пятого уровня'};
        const plan=planOf(rec),c=Math.cos(rec.yaw),s=Math.sin(rec.yaw),x=pos.x-rec.x,z=pos.z-rec.z;
        if(Math.abs(x*c-z*s)<plan.width*.5&&Math.abs(z*c+x*s)<plan.depth*.5)return {why:'Выйдите из дома, чтобы его улучшить'};
        const wait=HOUSE_MAGIC.IMPROVE_WAIT-(Date.now()-rec.t)/1000;
        if(!free&&wait>0)return {why:'До следующего улучшения '+Math.ceil(wait)+' с'};
        return {rec};
    }

    siteProblem(rec) {
        const v=this.api.village(),plan=planOf(rec),{x,y,z,yaw}=rec;
        for(const house of this.records.values())if(house.id!==rec.id&&Math.hypot(x-house.x,z-house.z)<HOUSE_REACH*2)return 'Слишком близко к другому дому, созданному магией';
        for(const house of v.homes){
            if(house.magicId===rec.id)continue;
            const otherRadius=Math.hypot(house.width,house.depth)*.5;
            if(Math.hypot(x-house.x,z-house.z)<otherRadius+7)return 'Здесь уже есть постройка';
        }
        const c=Math.cos(yaw),s=Math.sin(yaw);
        const side=plan.variant%3===1?-1:1;
        const corners=[-plan.width*.5,0,plan.width*.5];
        if(rec.level===5)corners.push(side*plan.width*.89);
        for(const u of corners)for(const w of [-plan.depth*.5,0,plan.depth*.5]){
            const px=x+u*c+w*s,pz=z-u*s+w*c,g=this.api.groundH(px,pz);
            if(Math.abs(px)>614||Math.abs(pz)>614||this.api.waterAt(px,pz)&&g<.04)return 'Выберите сухое место для дома';
            if(Math.abs(g-y)>1.6+(rec.level-1)*.42||this.api.solid(px,g-.55,pz)<.04)return 'Для фундамента нужен ровный прочный грунт';
            if(this.spells.bridge?.blocks(px,g,pz,0,2)||this.spells.breakthrough?.blocks(px,g,pz,0,2))return 'Мешает другая постройка';
        }
        return null;
    }

    siteOccupied(rec) {
        const c=Math.cos(rec.yaw),s=Math.sin(rec.yaw),plan=planOf(rec);
        const inside=p=>{
            if(!p||p.y>rec.y+5.5||p.y<rec.y-1.5)return false;
            const x=p.x-rec.x,z=p.z-rec.z;
            return Math.abs(c*x-s*z)<plan.width*.5+.42&&Math.abs(s*x+c*z)<plan.depth*.5+.42;
        };
        if(inside(this.api.player().pos))return true;
        for(const remote of this.api.remotes().values())if(inside(remote.P?.pos))return true;
        for(const person of this.api.village().people)if(!person.dead&&inside(person.pos))return true;
        for(const pig of this.api.pigs)if(!pig.dead&&inside(pig.pos))return true;
        return false;
    }

    pile(at,pos) {
        return (this.api.loose()||[]).filter(entry=>!entry.onTake&&entry.model&&kindOf(entry.item)&&
            (entry.model.position.distanceToSquared(at)<HOUSE_MAGIC.PILE_R**2||
             entry.model.position.distanceToSquared(pos)<HOUSE_MAGIC.PILE_R**2));
    }

    start(at,pos,inv,by,id,free,prior=null) {
        if(this.job)return 'Дождитесь окончания строительства';
        const x=prior?.x??Math.round(at.x),z=prior?.z??Math.round(at.z),y=prior?.y??this.api.groundH(x,z);
        if(!prior&&Math.abs(at.y-y)>1.7)return 'Для дома нужна открытая площадка';
        const level=(prior?.level||0)+1;
        const rec=prior?{...prior,level}:{id:this.lastId+1,x,y,z,
            yaw:Math.round(Math.atan2(pos.x-x,pos.z-z)/(Math.PI*.5))*Math.PI*.5,level,owner:by,t:0};
        const problem=this.siteProblem(rec);
        if(problem)return problem;
        const pile=this.pile(at,pos),onGround=countPile(pile.map(entry=>entry.item));
        const trees=this.api.aliveTrees(x,z,TREE_RADIUS).sort((a,b)=>
            (a.x-x)**2+(a.z-z)**2-(b.x-x)**2-(b.z-z)**2);
        const need=HOUSE_LEVELS[level],has={wool:onGround.wool+inv.wool,sand:onGround.sand+inv.sand};
        const missing=missingFor(level,has,trees.length);
        if(missing&&!free)return 'Не хватает материалов: '+missing.join(', ');
        const spend={},ground={},piles=[];
        for(const k of ['sand','wool']){
            const use=free?Math.min(need[k],has[k]):need[k];
            ground[k]=Math.min(use,onGround[k]);
            spend[k]=use-ground[k];
            if(spend[k])piles.push([pos.x,pos.y,pos.z,k==='sand'?1:0]);
        }
        if(by===this.spells._myId()&&!stockTake(this.inventory(),spend))return 'Не хватает материалов в инвентаре';
        this.usePile(pile,ground,piles);
        this.lastId=Math.max(this.lastId,rec.id);
        const packet={t:'ophouse',a:'start',id,rec,by,spend,piles,trees:trees.slice(0,need.trees),age:0};
        this.begin(packet);
        this.api.net()?.send(packet);
        return null;
    }

    usePile(pile, amounts, visuals) {
        for(const entry of pile){
            const kind=kindOf(entry.item),use=Math.min(entry.item.count||1,amounts[kind]);
            if(!use)continue;
            const p=entry.model.position;
            if(visuals?.length<8)visuals.push([p.x,p.y,p.z,kind==='sand'?1:0]);
            amounts[kind]-=use;
            entry.item.count=(entry.item.count||1)-use;
            if(entry.item.count<=0)this.api.consumeHousePile(entry);
        }
    }

    spendGuest(claim,pending) {
        const pile=this.pile(pending.at,pending.pos),onGround=countPile(pile.map(entry=>entry.item));
        const need=cleanClaim(claim),ground={sand:Math.min(need.sand,onGround.sand),wool:Math.min(need.wool,onGround.wool)};
        if(!stockTake(this.inventory(),{sand:need.sand-ground.sand,wool:need.wool-ground.wool}))return false;
        this.usePile(pile,ground);
        return true;
    }

    begin(packet) {
        const {rec,age,trees,piles,by,id}=packet,{x,y,z}=rec,point=new V3(x,y+.3,z);
        const level=rec.level,local=by===this.spells._myId(),plan=planOf(rec);
        this.job={rec,by,trees,id,t:age,level,x,y,z,piles,
            rect:{x0:x-plan.width*.5,x1:x+plan.width*.5,z0:z-plan.depth*.5,z1:z+plan.depth*.5},
            noWand:0,heartbeat:0,lastHold:age,nextTree:0,local,hp:local?this.spells.me.hp:null,
            win:[[x,y+1.4,z+plan.depth*.5],[x,y+Math.min(3.5,level*1.5),z-plan.depth*.5]],
            beds:[[x-plan.width*.4,y,z-plan.depth*.3]]};
        if(!this.fx){
            this.fx=new HouseMagicFx(this.api.scene);
            const S=this.spells;
            const emit={spawn:(x,y,z,vx,vy,vz,color,size,life,options)=>
                S.glow.spawn(point.set(x,y,z),velocity.set(vx,vy,vz),color,size,life,options)};
            this.fxApi={glow:emit,sparks:emit,lightFlash:(p,color,power,time)=>S.flash(p,color,power,time)};
        }
        this.spells.flash(point,0xffe4a4,4,.6);
        this.spells.sound('earth',point,.6);
        if(local){
            this.spells.noteInvisibleAction(by);
            this.api.hud(this.spells.noHarm?'Дом строится':'Дом строится · удерживайте палочку');
        }
    }

    update(dt) {
        this.clock+=dt;
        if(this.colorPending&&(!this.api.net()?.isClient||this.clock>=this.colorPending.until))this.refundColor();
        const S=this.spells,net=this.api.net(),job=this.job;
        if(this.pending&&(!net?.isClient||this.clock>=this.pending.until)){
            S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
            this.pending=null;
        }
        this.stepHome(dt,net);
        if(!job){this.fx?.idle(dt,this.fxApi);return;}
        if(job.local&&job.t<MAGIC_TIME){
            const take=HOUSE_LEVELS[job.level].drain*Math.min(dt,MAGIC_TIME-job.t)*elementK(this.api.element(),job.level===1?NAME:IMPROVE);
            job.noWand=S.noHarm||this.api.wandHeld()?0:job.noWand+dt;
            if(S.me.dead||S.me.stun||S.me.frozen||S.me.hp<job.hp||job.noWand>HOUSE_MAGIC.GRACE||!S.noHarm&&S.mana<take){
                if(net?.isClient)net.send({t:'ophouse',a:'break',id:job.id});
                else this.finish(false);
                if(net?.isClient)this.applyFinish(job.rec,false);
                return;
            }
            if(!S.noHarm)S.mana-=take;
        }
        job.t+=dt;
        if(job.t<MAGIC_TIME)this.fx.update(job,dt,this.fxApi);
        else this.fx.idle(dt,this.fxApi);
        if(net?.isClient){
            if(job.local&&(job.heartbeat-=dt)<=0){job.heartbeat=1;net.send({t:'ophouse',a:'hold',id:job.id});}
            return;
        }
        if(!job.local&&job.t-job.lastHold>3.5){this.finish(false);return;}
        while(job.nextTree<job.trees.length&&job.t>=(job.nextTree+1)*MAGIC_TIME*.7/job.trees.length){
            const tree=job.trees[job.nextTree++];
            this.api.houseTakeTree(tree.i);
            net?.send({t:'ophouse',a:'tree',i:tree.i});
        }
        if(job.t>=MAGIC_TIME&&!this.siteOccupied(job.rec)){
            const {x,z,yaw}=job.rec,plan=planOf(job.rec),c=Math.cos(yaw),s=Math.sin(yaw);
            for(const tree of this.api.aliveTrees(x,z,Math.hypot(plan.width,plan.depth)*.5)){
                const dx=tree.x-x,dz=tree.z-z;
                if(Math.abs(c*dx-s*dz)>plan.width*.5||Math.abs(s*dx+c*dz)>plan.depth*.5)continue;
                this.api.houseTakeTree(tree.i);
                net?.send({t:'ophouse',a:'tree',i:tree.i});
            }
            this.finish(true);
        }
        else if(job.t>MAGIC_TIME+12)this.finish(false);
    }

    finish(ok) {
        const {rec}=this.job;
        if(ok)rec.t=Date.now();
        this.applyFinish(rec,ok);
        this.api.net()?.send({t:'ophouse',a:'finish',rec,ok});
    }

    applyFinish(rec,ok) {
        const job=this.job?.rec.id===rec.id?this.job:null;
        if(job)this.job=null;
        const p=new V3(rec.x,rec.y,rec.z),S=this.spells;
        if(ok){
            this.add({...rec,t:rec.t||Date.now()});
            if(job)this.fx.finish(job,this.fxApi);
            S.flash(p,0xffe3aa,5,.75);
            S.sound('earth',p,.75);
            if(job?.local)S._succeeded(job.level===1?NAME:IMPROVE);
        }else if(job){
            S.igniteSpot(p,8,true,job.by);
            if(job.local)this.api.hud('Строительство прервалось · начался пожар');
        }
    }

    add(rec,state) {
        const previous=this.records.get(rec.id);
        if(previous&&previous.level>=rec.level)return;
        if(previous){
            for(const room of this.furniture.values()){
                if(room.rec.id!==rec.id)continue;
                if(this.resting===room)this.wake();
                room.open=false;
                this.showStore(room);
                room.chest?.dispose();
                this.furniture.delete(room.key);
            }
        }
        this.lastId=Math.max(this.lastId,rec.id);
        const plan=planOf(rec),home=this.api.village().addPlayerHome(rec,plan,state);
        this.records.set(rec.id,rec);
        this.api.houseInterior(home);
        const town=this.api.village().playerHome(rec.id),w=plan.width*.5,d=plan.depth*.5;
        rec.store=Array.isArray(rec.store)?rec.store:[];
        rec.extraStores=Array.isArray(rec.extraStores)?rec.extraStores:[];
        this.mountStorage(rec,home,rec.id,town.localPoint(home,w-.75,.15,d-1.70),rec.store);
        if(rec.level>=3){
            rec.extraStores[0]||=[];
            this.mountStorage(rec,home,-(rec.id*8+1),town.localPoint(home,-w+.75,2.64,d-1.28),rec.extraStores[0]);
        }
        if(rec.level>=5){
            rec.extraStores[1]||=[];
            this.mountStorage(rec,home,-(rec.id*8+2),town.localPoint(home,w-.80,.15,.18),rec.extraStores[1]);
        }
    }

    mountStorage(rec,home,key,pos,items) {
        const replace=next=>{
            if(key===rec.id)rec.store=next;
            else rec.extraStores[-key-rec.id*8-1]=next;
        };
        this.furniture.set(key,{home,rec,key,pos,items,replace,shown:new Set(),away:0});
    }

    nearChest(p,r=1.45) {
        for(const room of this.furniture.values()){
            if(room.home.ruined||!room.chest)continue;
            const {pos}=room;
            if(Math.abs(pos.y+.6-p.y)<1.15&&Math.hypot(pos.x-p.x,pos.z-p.z)<r)return room;
        }
        return null;
    }

    touch(hand,p) {
        const room=this.nearChest(p,.8);
        if(!room||room.chest.isOpen)return false;
        const net=this.api.net();
        if(net?.isClient)net.send({t:'ophouse',a:'open',id:room.key});
        else this.chestOpen(room,true);
        return true;
    }

    chestOpen(room,open,share=true) {
        room.open=open;
        if(open)room.chest?.open();
        else room.chest?.close();
        this.showStore(room);
        if(share)this.api.net()?.send({t:'ophouse',a:'chest',id:room.key,open,items:room.items});
    }

    deposit(item,p) {
        const room=this.nearChest(p,.62);
        if(!room?.open||room.chest.animating||room.items.length>=20)return false;
        const net=this.api.net(),entry={...item,uid:newUid()};
        if(net?.isClient){
            this.deposits.set(entry.uid,{item,position:p.clone()});
            net.send({t:'ophouse',a:'deposit',id:room.key,item:entry});
        }
        else{
            room.items.push(entry);
            this.chestOpen(room,true);
        }
        return true;
    }

    showStore(room) {
        const inv=this.api.inventory();
        for(const uid of room.shown)if(!room.open||!room.chest||!room.items.some(item=>item.uid===uid)){
            inv.removeLoose(uid);
            room.shown.delete(uid);
        }
        if(!room.open||!room.chest)return;
        for(const item of room.items){
            if(room.shown.has(item.uid))continue;
            const i=room.items.indexOf(item),p=room.pos.clone(),a=i*2.4;
            p.x+=.19*Math.cos(a);p.z+=.19*Math.sin(a);p.y+=.85+.115*i;
            inv.placeLoose(item,p,0,(hand)=>{
                if(inv.held[hand]||hand===inv.main&&inv.wandInHand())return false;
                const net=this.api.net();
                if(net?.isClient)net.send({t:'ophouse',a:'take',id:room.key,uid:item.uid,hand});
                else if(inv.takeInHand(item,hand)){
                    room.items.splice(room.items.indexOf(item),1);
                    this.chestOpen(room,true);
                    return true;
                }
                return false;
            });
            room.shown.add(item.uid);
        }
    }

    stepHome(dt,net) {
        if(!net?.isClient&&this.deposits.size){
            const inv=this.api.inventory();
            for(const {item,position} of this.deposits.values())inv.placeLoose(item,position);
            this.deposits.clear();
        }
        if(!this.furniture.size)return;
        const {spells:S,api}=this,P=api.player();
        this.furnitureAt-=dt;
        if(this.furnitureAt<=0){
            this.furnitureAt=.30;
            for(const room of this.furniture.values()){
                const p=room.pos,near=P.pos.distanceToSquared(p)<34**2;
                if(room.home.ruined){
                    if(room.chest){room.chest.dispose();room.chest=null;}
                    if(!net?.isClient&&room.items.length){
                        for(const item of room.items.splice(0))api.inventory().placeLoose(item,p.clone().add(new V3(Math.random()-.5,.2,Math.random()-.5)));
                        this.chestOpen(room,false);
                    }else this.showStore(room);
                }else if(near&&!room.chest){
                    room.chest=new Chest(api.scene,p,'loot',room.home.yaw, 'home-'+room.key,{scale:.78});
                    if(room.open)room.chest.setOpenInstant();
                    this.showStore(room);
                }else if(!near&&room.chest){
                    room.chest.dispose();room.chest=null;
                    this.showStore(room);
                }
                if(net?.isClient||!room.open)continue;
                const nearby=P.pos.distanceToSquared(p)<7**2||[...api.remotes().values()].some(r=>r.P?.pos.distanceToSquared(p)<7**2);
                room.away=nearby?0:room.away+.30;
                if(room.away>=3)this.chestOpen(room,false);
            }
        }
        for(const room of this.furniture.values())room.chest?.update(dt);
        if(!api.playing()||S.me.dead){this.wake();return;}
        if(this.resting){
            const room=this.resting,bed=this.restBed;
            if(room.home.ruined||bed.parts.every(part=>part.broken)||P.pos.distanceToSquared(bed.stand)>3**2){
                this.wake();
                return;
            }
            this.sleepTime+=dt;
            if(earthIsDay(api.axisPhase())){
                if((this.healAt-=dt)<=0){if(S.me.hp>0)S.me.hp=Math.min(S.me.maxHp||20,S.me.hp+1);this.healAt=5;}
                return;
            }
            if(this.sleepTime>=3&&!this.ready){
                this.ready=true;
                net?.send({t:'ophouse',a:'sleep',id:room.key,bed:this.restCraftedBed,ready:true});
            }
            if(this.ready&&!net?.isClient&&[...api.remotes()].every(([id,remote])=>remote.dead||this.sleepPeers.has(id))){
                this.completeSleep();
                net?.send({t:'ophouse',a:'dawn'});
                this.sleepPeers.clear();
            }
        }else if(P.grounded&&P.crouch&&P.vel.lengthSq()<.42){
            let room,bedIndex,crafted;
            for(const item of this.furniture.values()){
                if(item.key!==item.rec.id||item.rec.owner!==S._myId()||item.home.ruined)continue;
                const index=item.home.beds.findIndex(b=>b.parts.some(part=>!part.broken)&&b.stand.distanceToSquared(P.pos)<1.65**2);
                crafted=index<0?S.beds.nearest(item,P.pos):null;
                if(index<0&&!crafted)continue;
                room=item;bedIndex=index;break;
            }
            this.crouchTime=room?(this.crouchTime||0)+dt:0;
            if(room&&this.crouchTime>=1.5){
                this.resting=room;this.restBed=crafted?.bed||room.home.beds[bedIndex];this.restBedIndex=bedIndex;
                this.restCraftedBed=crafted?.id;
                this.sleepTime=0;this.healAt=5;this.crouchTime=0;
                P.sleepHome=crafted?.home||room.home;P.sleepBed=this.restBed.pose;P.vel.set(0,0,0);
                api.hud('Вы легли · прыжок, чтобы встать');
            }
        }else this.crouchTime=0;
    }

    wake() {
        if(!this.resting)return false;
        const rec=this.resting.rec;
        this.resting=null;this.restBed=null;this.ready=false;this.crouchTime=0;
        this.api.player().sleepHome=null;
        this.api.player().sleepBed=null;
        this.api.net()?.send({t:'ophouse',a:'sleep',id:rec.id,ready:false});
        return true;
    }

    completeSleep() {
        if(this.resting&&this.ready){
            this.spawnId=this.resting.rec.id;
            this.spawnBed=this.restBedIndex;
            this.spawnCraftedBed=this.restCraftedBed;
        }
        this.api.houseDawn();
        this.wake();
        this.api.hud('Наступило утро');
    }

    spawnAt() {
        const room=this.furniture.get(this.spawnId),home=room?.home;
        const bed=this.spawnCraftedBed?this.spells.beds.bedInRoom(this.spawnCraftedBed,room)?.bed:home?.beds?.[this.spawnBed||0];
        return bed&&!home.ruined&&bed.parts.some(part=>!part.broken)?bed.stand:null;
    }

    snapshot() {
        return [...this.records.values()];
    }

    restore(records,states) {
        for(const rec of records||[])if(this.validRecord(rec))this.add(rec,states?.[rec.id]);
    }

    validRecord(rec){
        return Number.isSafeInteger(rec?.id)&&rec.id>=FIRST_SITE&&Number.isFinite(rec.x)&&Number.isFinite(rec.y)&&
            Number.isFinite(rec.z)&&Number.isFinite(rec.yaw)&&Number.isInteger(rec.level)&&rec.level>=1&&rec.level<=MAX_LEVEL&&Math.abs(rec.x)<=614&&Math.abs(rec.z)<=614;
    }

    sync(id,net){
        if(this.job){
            const j=this.job;
            net.sendTo(id,{from:'H',t:'ophouse',a:'start',id:j.id,rec:j.rec,by:j.by,trees:j.trees,piles:j.piles,age:j.t});
        }
        for(const rec of this.records.values()){
            const town=this.api.village().playerHome(rec.id);
            net.sendTo(id,{from:'H',t:'ophouse',a:'record',rec,state:town?.snapshot(),open:[...this.furniture.values()].filter(room=>room.rec===rec&&room.open).map(room=>room.key)});
        }
    }

    receive(m,net){
        const id=m.from,room=this.furniture.get(m.id);
        if(!net.isClient){
            if(id&&m.a==='color-ask'){
                const peer=this.api.remotes().get(id),p=peer?.target;
                if(!p||peer.dead||!Number.isSafeInteger(m.id))return;
                let target;
                if(typeof m.color==='string'&&Object.hasOwn(BED_COLORS,m.color)&&validVector(m.o)&&validVector(m.d)){
                    const o=new V3(...m.o),d=new V3(...m.d);
                    if(o.distanceToSquared(p)<16&&Math.abs(d.lengthSq()-1)<.15)target=this.bedTarget(o,d.normalize(),new V3(p.x,p.y,p.z));
                }
                if(!target||!this.dyeBed(target,m.color,id,m.id))net.sendTo(id,{t:'ophouse',a:'color-deny',id:m.id});
                return;
            }
            if(id&&m.a==='deposit'&&!room){
                net.sendTo(id,{t:'ophouse',a:'deposit-result',uid:m.item?.uid,accepted:false});return;
            }
            if(room&&id&&['open','deposit','take','sleep'].includes(m.a)){
                const p=this.api.remotes().get(id)?.P?.pos,near=!!p&&p.distanceToSquared(room.pos)<3.4**2&&!room.home.ruined;
                if(m.a==='deposit'){
                    const accepted=!!(near&&room.open&&room.items.length<20&&Object.hasOwn(ITEM_INFO,m.item?.kind)&&
                        typeof m.item.uid==='string');
                    if(accepted&&!room.items.some(item=>item.uid===m.item.uid)){
                        room.items.push(m.item);this.chestOpen(room,true);
                    }
                    net.sendTo(id,{t:'ophouse',a:'deposit-result',uid:m.item?.uid,accepted});
                }else if(m.a==='sleep'){
                    const crafted=this.spells.beds.bedInRoom(m.bed,room);
                    const beds=m.bed?(crafted?[crafted.bed]:[]):room.home.beds;
                    if(p&&!room.home.ruined&&m.ready&&room.rec.owner===id&&beds.some(bed=>bed.parts.some(part=>!part.broken)&&p.distanceToSquared(bed.stand)<3**2))this.sleepPeers.set(id,m.id);
                    else this.sleepPeers.delete(id);
                }else if(near){
                    if(m.a==='open')this.chestOpen(room,true);
                    else if(m.a==='take'&&room.open&&(m.hand==='L'||m.hand==='R')){
                        const index=room.items.findIndex(item=>item.uid===m.uid);
                        if(index>=0){
                            const [item]=room.items.splice(index,1);
                            net.sendTo(id,{t:'ophouse',a:'item',item,hand:m.hand});
                            this.chestOpen(room,true);
                        }
                    }
                }
                return;
            }

            if(m.a==='ask'&&id&&Number.isSafeInteger(m.id)&&validVector(m.o)&&validVector(m.d)){
                const peer=this.api.remotes().get(id),pose=peer?.target,o=new V3(...m.o),d=new V3(...m.d);
                const pos=pose&&new V3(pose.x,pose.y,pose.z);
                if(!pos||peer.dead||pos.distanceTo(o)>4||d.lengthSq()<.8||d.lengthSq()>1.25){
                    net.sendTo(id,{t:'ophouse',a:'deny',id:m.id,why:'Направьте палочку на землю рядом с собой'});return;
                }
                const improve=Number.isSafeInteger(m.house);
                const at=this.aim(pos,o,d.normalize(),false,improve),target=at&&improve?this.improveTarget(at,pos,false):null;
                let why=target?.why;
                if(!at)why='Укажите палочкой на землю или дом в пределах 30 м';
                else if(improve&&(!target?.rec||target.rec.id!==m.house||target.rec.level+1!==m.level))
                    why||='Дом уже изменился или выбран другой дом';
                if(!why)why=this.start(at,pos,cleanClaim(m.inv),id,m.id,false,target?.rec);
                if(why)net.sendTo(id,{t:'ophouse',a:'deny',id:m.id,why});
            }else if(id&&id===this.job?.by&&m.id===this.job.id){
                if(m.a==='break')this.finish(false);
                else if(m.a==='hold')this.job.lastHold=this.job.t;
            }
            return;
        }
        if(id!=='H')return;
        const local=this.spells._myId();
        if(m.a==='color'){
            const town=this.api.village().active.find(t=>t.id===m.town);
            const part=town?.parts.find(p=>p.key===m.key);
            if(town?.dyeBlanket(part,m.color))this.colorEffect(part,m.color,m.by);
            if(m.by===local&&this.colorPending?.id===m.id)this.colorPending=null;
            return;
        }
        if(m.a==='color-deny'){
            if(this.colorPending?.id===m.id){this.refundColor();this.api.hud('Кровать уже перекрашена или не видна');}
            return;
        }
        if(m.a==='deny'&&m.id===this.pending?.id){
            this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+this.pending.cost);
            this.pending=null;
            this.api.hud(m.why);
        }else if(m.a==='start'&&this.validRecord(m.rec)){
            if(m.by===local){
                if(m.id!==this.pending?.id||m.rec.level!==this.pending.level||!this.spendGuest(m.spend,this.pending)){
                    net.send({t:'ophouse',a:'break',id:m.id});return;
                }
                this.pending=null;
            }
            this.begin(m);
        }else if(m.a==='finish'&&this.validRecord(m.rec))this.applyFinish(m.rec,m.ok);
        else if(m.a==='record'&&this.validRecord(m.rec)){
            this.add(m.rec,m.state);
            for(const key of Array.isArray(m.open)?m.open:[]){
                const opened=this.furniture.get(key);
                if(opened)opened.open=true;
            }
        }else if(m.a==='chest'&&room&&Array.isArray(m.items)){
            room.items=m.items;
            room.replace(room.items);
            this.chestOpen(room,m.open,false);
        }else if(m.a==='item'&&m.item){
            const inv=this.api.inventory();
            if(!inv.takeInHand(m.item,m.hand)&&!inv.storeItem(m.item))inv.placeLoose(m.item,this.api.player().pos);
        }else if(m.a==='deposit-result'){
            const pending=this.deposits.get(m.uid);
            if(pending&&!m.accepted)this.api.inventory().placeLoose(pending.item,pending.position);
            this.deposits.delete(m.uid);
        }else if(m.a==='dawn')this.completeSleep();
        else if(m.a==='tree'&&Number.isSafeInteger(m.i))this.api.houseTakeTree(m.i);
    }
}
