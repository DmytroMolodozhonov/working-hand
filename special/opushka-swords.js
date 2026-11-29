import * as THREE from 'three';
import { WEAPON_SPECS } from '../src/entities/WeaponModels.js';
import { segmentToSegment } from '../src/game/SegmentContact.js';

const V3=THREE.Vector3, up=new V3(0,1,0);
const moves={
    thrust:{time:.80,start:[-.29,-.17,.23],end:[-.14,-.06,.92],windBlade:[-.18,.17,.97],hitBlade:[.02,.02,1],wind:.34,force:1.55,turn:.24,lunge:.68},
    cross:{time:1.02,start:[-.62,.11,.28],end:[.57,-.19,.60],windBlade:[-.88,.34,.30],hitBlade:[.84,-.21,.49],wind:.37,force:2.65,turn:.52,lunge:.35},
    return:{time:.91,start:[.43,.14,.31],end:[-.64,-.10,.58],windBlade:[.89,.27,.24],hitBlade:[-.82,-.15,.58],wind:.32,force:2.2,turn:-.43,lunge:.24},
    overhead:{time:1.23,start:[-.28,.54,-.21],end:[-.13,-.36,.80],windBlade:[-.16,.58,-.62],hitBlade:[-.09,-.61,.78],wind:.45,force:4.45,turn:.13,lunge:.30},
};
const stances=[
    { moves:['overhead','cross','thrust'], side:1, reach:1.67, recovery:.46, guard:[-.29,-.13,.48], blade:[-.19,.73,.67] },
    { moves:['return','thrust','cross'], side:-1, reach:1.79, recovery:.30, guard:[-.42,-.16,.45], blade:[.18,.68,.72] },
    { moves:['thrust','return','cross'], side:1, reach:1.84, recovery:.25, guard:[-.21,-.14,.57], blade:[.22,.61,.76] },
    { moves:['cross','overhead','return'], side:-1, reach:1.60, recovery:.37, guard:[-.40,-.22,.40], blade:[-.27,.89,.35] },
];
const grip=new Float32Array([.74,1.05,.52, .91,1.28,.63, .94,1.23,.62, .94,1.17,.59, .42,.75,.35]);
const eased=t=>{const k=Math.min(1,Math.max(0,t));return k*k*(3-2*k);};

export function armKnight(person, inventory, seed) {
    const model=inventory.itemModel({kind:'weapon',type:'sword'});
    model.scale.multiplyScalar(1.28);
    const hand=person.rig.fingers.R,palm=hand.hb.palm;
    palm.add(model);
    hand.grip=grip;
    model.position.set(.012,-.5*(WEAPON_SPECS.sword.handle[0]+WEAPON_SPECS.sword.handle[1])*model.scale.y-.045,0);
    model.rotation.x=Math.PI*.83;
    person.sword={model,palm,stance:stances[seed%stances.length],next:0,wait:.24,move:null,t:0,tip:null,hit:false,
        aim:new V3(0,.7,.6),guardAim:new V3(0,.7,.6),turn:0,lean:0,ready:false,follow:0};
}

export function swordFootwork(person, distance, walk) {
    const sword=person.sword, stance=sword.stance, attack=sword.move;
    const side=stance.side*(sword.next%2?1:-1);
    if(distance<.66)return walk.multiplyScalar(-.65);
    if(attack){
        const wind=attack.wind,hit=sword.t>=wind&&sword.t<wind+.25;
        return walk.multiplyScalar(hit&&distance>1.03?attack.lunge:sword.t<wind?.07:-.13);
    }
    if(distance>stance.reach+.30)return walk;
    if(distance<1.0)walk.multiplyScalar(-.42);
    else if(sword.wait>0)walk.set(-walk.z,0,walk.x).multiplyScalar(side*.28);
    else walk.multiplyScalar(distance>stance.reach?.42:.11);
    return walk;
}

function pointArm(arm, point, left=false) {
    const sign=left?1:-1;
    arm.ok=true;
    arm.u.set(sign*.24,point.y-.16,point.z*.55).normalize();
    arm.f.copy(point).add(new V3(-sign*.1,.12,.16)).normalize();
}

export function prepareSword(person, enemy, distance, dt) {
    const sword=person.sword;
    if(!sword)return;
    const arms=person.rig.arms.dirs,stance=sword.stance;
    arms.L.ok=false;
    sword.ready=!!enemy&&distance<4.0&&person.grounded&&person.hurt<=.12;
    sword.turn=0;sword.lean=0;
    sword.wait=Math.max(0,sword.wait-dt);
    if(!sword.ready){
        sword.move=null;sword.tip=null;
        sword.model.quaternion.slerp(sword.rest||(sword.rest=new THREE.Quaternion().setFromAxisAngle(new V3(1,0,0),Math.PI*.83)),1-Math.exp(-dt*12));
        return;
    }
    const yaw=Math.atan2(enemy.x-person.pos.x,enemy.z-person.pos.z);
    const facing=Math.cos(yaw-person.faceYaw)>.76;
    if(!sword.move&&facing&&distance<stance.reach&&sword.wait===0){
        const name=stance.moves[sword.next++%stance.moves.length];
        sword.move=moves[name];
        sword.t=0;sword.tip=null;sword.hit=false;
    }
    const point=new V3(...stance.guard),blade=sword.guardAim.set(...stance.blade).normalize();
    const attack=sword.move;
    if(attack){
        const speed=Math.max(.76,Math.min(1.24,Math.sqrt(78/person.mass)));
        sword.t+=dt*speed/attack.time;
        const wind=attack.wind, strikeEnd=wind+.25;
        const prime=eased(sword.t/wind),strike=eased((sword.t-wind)/.25),recover=eased((sword.t-strikeEnd)/(1-strikeEnd));
        point.lerp(new V3(...attack.start),prime).lerp(new V3(...attack.end),strike).lerp(new V3(...stance.guard),recover);
        blade.lerp(new V3(...attack.windBlade),prime).lerp(new V3(...attack.hitBlade),strike).lerp(new V3(...stance.blade),recover).normalize();
        sword.turn=attack.turn*(strike*.82-prime*.58)*(1-recover);
        sword.lean=(.22*strike-.11*prime)*(1-recover);
        if(sword.t>=1){sword.move=null;sword.tip=null;sword.wait=stance.recovery+.003*Math.max(0,person.mass-68);}
    }
    const smooth=1-Math.exp(-dt*27);
    sword.aim.lerp(blade,smooth).normalize();
    pointArm(arms.R,point);
    pointArm(arms.L,new V3(.34,-.24,.34+.09*Math.abs(sword.turn)),true);
}

export function swingSword(person, enemy, collision, impact) {
    const sword=person.sword, attack=sword?.move;
    if(!sword?.ready||!enemy)return;
    const direction=sword.aim.clone().applyAxisAngle(up,person.faceYaw);
    const aim=new THREE.Quaternion().setFromUnitVectors(up,direction);
    sword.model.quaternion.copy(sword.palm.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(aim);
    if(!attack)return;
    const spec=WEAPON_SPECS.sword;
    const root=sword.model.localToWorld(new V3(0,spec.bladeStart,0)),tip=sword.model.localToWorld(new V3(0,spec.length,0));
    if(!sword.hit&&sword.t>=attack.wind&&sword.t<=attack.wind+.30){
        const low=enemy.clone().add(new V3(0,.37,0)), high=enemy.clone().add(new V3(0,1.46,0));
        const current=segmentToSegment(root,tip,low,high);
        const sweep=sword.tip?segmentToSegment(sword.tip,tip,low,high):null;
        const contact=sweep&&sweep.dist<current.dist?sweep:current;
        if(contact.dist<.37&&!collision(root,low.clone().lerp(high,contact.k),.02)){
            sword.hit=true;
            const force=attack.force*Math.max(.81,Math.min(1.2,person.mass/78));
            impact(person,person.caster,enemy.clone().sub(person.pos).setY(0).normalize(),spec.damage+force*.45,force,
                attack===moves.thrust?low.clone().lerp(high,contact.k):null);
        }
    }
    sword.tip=tip;
}
