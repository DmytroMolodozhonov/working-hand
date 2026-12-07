import { Vector3 } from 'three';
import { boatModel, BOAT_DIM, BOAT_SEATS, revealBoat } from '../src/entities/BoatModel.js';
import { NAVIGARE_COST, navigationStarted, steering } from './opushka-navigare.js';
import { BOAT, driveStep } from '../src/game/Boats.js';
import { applyAimOffset, aimOffset, steadyDir } from '../src/game/AimHold.js';
import { BLOCK, isWood } from '../src/world/Terrain.js';

const NAME='CreateBoat', UP=new Vector3(0,1,0), SCALE=.65;
const DEPTH=.6*SCALE, REACH=12, HALF_L=BOAT_DIM.L*SCALE*.5;
const shape=(p,n=3)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const isLog=i=>i?.kind==='logs'||(i?.kind==='res'||i?.kind==='blocks')&&isWood(i.block);
const message=(act,data)=>({t:'opboat',act,...data});

export class OpushkaBoats {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.list=new Map();
        this.counter=0;
        this.clock=0;
        this.requests=new Map();
        this.sample={};
    }

    water(x,z,out) {
        return this.spells.boards.water(x,z,this.api.boardTime(),out);
    }

    placement(o,d,owner,free) {
        const api=this.api,tree=api.boardTree(o,d,owner,REACH);
        if(tree){
            return {p:new Vector3(tree.x,tree.y,tree.z),tree:free?undefined:tree.i};
        }
        const hit=this.spells._worldHit(o,o.clone().addScaledVector(d,14),0,true);
        if(hit?.kind==='ward')return null;
        const p=hit?.p||o.clone().addScaledVector(d,6);
        if(Math.max(Math.abs(p.x),Math.abs(p.z))>api.boardLimit())return null;
        return {p};
    }

    stacks(point) {
        const inv=this.api.inventory();
        const near=inv.loose.filter(row=>isLog(row.item)&&row.model.position.distanceToSquared(point)<=3.5**2);
        if(near.reduce((sum,row)=>sum+(row.item.count||1),0)>=BOAT.WOOD)return near;
        return inv.slots.flatMap((item,index)=>isLog(item)?[{item,index}]:[]);
    }

    debit(rows) {
        if(rows.reduce((sum,row)=>sum+(row.item.count||1),0)<BOAT.WOOD)return null;
        const inv=this.api.inventory(),used=[];
        let left=BOAT.WOOD;
        for(const row of rows){
            const n=Math.min(left,row.item.count||1);
            if(!n)break;
            used.push({block:row.item.block??BLOCK.PLANKS,count:n});
            row.item.count=(row.item.count||1)-n;
            if(!row.item.count){
                if(row.index!=null)inv.slots[row.index]=null;
                else inv.discardLoose(row);
            }
            left-=n;
        }
        inv._render();
        return used;
    }

    restoreWood(parts) {
        const inv=this.api.inventory(),P=this.api.player();
        for(const {block,count} of parts||[]){
            const left=inv.addResource(block,count);
            if(left)inv.placeLoose({kind:'res',block,count:left},P.pos.clone(),.22);
        }
    }

    cast() {
        const {spells:S,api}=this,P=api.player(),net=api.net(),free=S.noHarm;
        if(this.pending)return;
        if(this.list.size>=BOAT.MAX){api.hud('В мире уже много лодок');return;}
        const aim=S.builder.aim();
        if(!aim){api.hud('Поднимите руку и укажите на дерево');return;}
        const cost=free?0:BOAT.COST;
        if(S.mana<cost){api.hud('Для лодки нужно 15 маны');return;}
        const plan=this.placement(aim.o,aim.d,S._myId(),free);
        if(!plan){api.hud('Здесь нельзя поставить лодку');return;}
        const kit=plan.tree===undefined&&!free;
        const material=kit?this.debit(this.stacks(plan.p)):null;
        if(kit&&!material){api.hud('Покажите на дерево или приготовьте 10 брёвен');return;}
        const token=++S._seq;
        S.mana-=cost;
        if(net?.isClient){
            this.pending={token,cost,material,net};
            net.send(message('create',{token,tree:plan.tree,kit,o:aim.o.toArray(),d:aim.d.toArray(),yaw:P.yaw}));
        }else{
            this.create(plan,P.yaw,S._myId(),token);
            this.success();
        }
    }

    success() {
        const S=this.spells;
        S.noteInvisibleAction(S._myId());
        S._succeeded(NAME);
        this.api.hud('Из дерева складывается лодка');
    }

    deny() {
        if(!this.pending)return;
        const {cost,material}=this.pending;
        this.pending=null;
        this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+cost);
        this.restoreWood(material);
    }

    create(plan,yaw,who,token) {
        const p=plan.p,water=this.water(p.x,p.z);
        const y=water.depth>DEPTH?water.surface+water.h-BOAT.DRAFT*SCALE:this.api.liftFloor(p.x,p.z,p.y+.6);
        const data={id:++this.counter,p:[p.x,y,p.z],r:[0,yaw,0],build:0,st:'build',seats:[null,null]};
        this.mount(data);
        this.api.houseTakeTree(plan.tree);
        this.api.net()?.send(message('new',{data,who,token,tree:plan.tree}));
        this.spells.sound('earth',p,.55);
    }

    valid(data) {
        return Number.isSafeInteger(data?.id)&&data.id>0&&shape(data.p)&&shape(data.r)&&
            Math.max(Math.abs(data.p[0]),Math.abs(data.p[2]))<=this.api.boardLimit()+1&&Math.abs(data.p[1])<250&&
            ['build','ground','float','lift'].includes(data.st)&&Number.isFinite(data.build)&&data.build>=0&&data.build<=1&&
            Array.isArray(data.seats)&&data.seats.length===2&&data.seats.every(v=>v===null||typeof v==='string');
    }

    mount(data) {
        if(!this.valid(data))return null;
        let b=this.list.get(data.id);
        if(b)return b;
        const model=boatModel();
        model.scale.setScalar(SCALE);
        this.api.scene.add(model);
        b={id:data.id,model,st:data.st,build:data.build,seats:[...data.seats],owner:data.owner??null,
            pitch:data.r[0],yaw:data.r[1],roll:data.r[2],vy:0,u:data.u||0,motionAt:0,drive:data.drive??null};
        model.position.fromArray(data.p);
        this.place(b);
        revealBoat(b,b.build);
        this.list.set(b.id,b);
        this.counter=Math.max(this.counter,b.id);
        return b;
    }

    data(b) {
        return {id:b.id,p:b.model.position.toArray(),r:[b.pitch,b.yaw,b.roll],
            build:b.build,st:b.st,seats:[...b.seats],owner:b.owner,u:b.u,
            drive:b.drive&&{by:b.drive.by,token:b.drive.token,stop:b.drive.stop}};
    }

    place(b) {
        b.model.rotation.set(b.pitch,b.yaw,b.roll,'YXZ');
        b.model.updateMatrixWorld();
    }

    apply(b,data,smooth=false) {
        b.st=data.st;b.build=Math.max(b.build,data.build);
        b.seats=[...data.seats];b.owner=data.owner??null;
        b.u=Number.isFinite(data.u)?data.u:0;
        b.drive=data.drive??null;
        if(smooth){
            b.goal??={p:new Vector3(),r:[]};
            b.goal.p.fromArray(data.p);
            b.goal.r=data.r;
        }else{
            b.goal=null;
            b.model.position.fromArray(data.p);
            [b.pitch,b.yaw,b.roll]=data.r;
            this.place(b);
        }
        revealBoat(b,b.build);
    }

    get mine() { return this.seatFor(this.spells._myId()); }

    seatFor(me) {
        for(const boat of this.list.values()){
            const seat=boat.seats.indexOf(me);
            if(seat>=0)return {boat,seat};
        }
        return null;
    }

    findSeat(p,id) {
        let best=null,dist=BOAT.MOUNT_R**2;
        for(const b of this.list.values()){
            if(id!=null&&b.id!==id||b.build<1||b.owner||b.seats.every(Boolean))continue;
            const d=b.model.position.distanceToSquared(p);
            if(d<dist){best=b;dist=d;}
        }
        return best;
    }

    seat(b,id) {
        if(b.seats.includes(id))return;
        for(const other of this.list.values())if(other.seats.includes(id))return;
        const k=b.seats.indexOf(null);
        if(k<0)return;
        b.seats[k]=id;
        this.send(b);
    }

    unseat(b,id) {
        const i=b.seats.indexOf(id);
        if(i<0)return;
        b.seats[i]=null;
        if(b.drive?.by===id)b.drive.stop=true;
        this.send(b);
    }

    seatPoint(b,i,out=new Vector3()) {
        const seat=BOAT_SEATS[i];
        return b.model.localToWorld(out.set(seat.x,seat.y,seat.z));
    }

    playerStep(dt,jump) {
        const {api,spells:S}=this,P=api.player(),net=api.net(),me=S._myId(),slot=this.mine;
        const pose=api.pose()?.jump;
        const gesture=pose&&this.jumps!=null&&pose.jumps>this.jumps;
        if(pose)this.jumps=pose.jumps;
        const pressed=!!gesture||jump;
        const blocked=S.me.dead||P.locked||api.rig()?.limp||P.flying;
        if(slot){
            const {boat,seat}=slot;
            if(this.exitBoat===boat.id&&this.clock<this.exitUntil)return null;
            if(blocked||pressed){
                this.exitBoat=boat.id;this.exitUntil=this.clock+.9;this.seatAt=this.clock+.9;
                if(net?.isClient)net.send(message('out',{id:boat.id}));
                else this.unseat(boat,me);
                if(blocked)return null;
                const anchor=this.seatPoint(boat,seat),right=new Vector3(Math.cos(boat.yaw),0,-Math.sin(boat.yaw));
                const span=BOAT_DIM.B*SCALE*.5+.62;
                const left=anchor.clone().addScaledVector(right,-span),r=anchor.clone().addScaledVector(right,span);
                P.pos.copy(api.groundH(left.x,left.z)>api.groundH(r.x,r.z)?left:r);
                P.vy=3;P.grounded=false;P.swimming=false;P.fallTop=null;P.fallEntry=null;
                return {jump:true};
            }
            P.pos.copy(this.seatPoint(boat,seat));
            P.grounded=true;P.flying=false;P.swimming=false;P.vy=0;P.jumpPrep=0;P.fallTop=null;P.fallEntry=null;
            P.vel.set(-Math.sin(boat.yaw)*boat.u,0,-Math.cos(boat.yaw)*boat.u);
            return {riding:true,jump:true,boat,seat};
        }
        if(!pressed||blocked||this.clock<(this.seatAt||0)||S.boards.rider(me))return null;
        const b=this.findSeat(P.pos);
        if(!b)return null;
        if(net?.isClient)net.send(message('in',{id:b.id}));
        else this.seat(b,me);
        this.seatAt=this.clock+.45;
        return {jump:true};
    }

    navigate(cost) {
        const {boat:b}=this.mine||{};
        if(!b)return false;
        const {spells:S,api}=this,net=api.net(),me=S._myId();
        if(this.navPending||b.drive&&!b.drive.stop){
            api.hud('Лодка уже плывёт под Navigare');
            return true;
        }
        if(b.st!=='float'){
            api.hud('Лодка должна быть на воде');
            return true;
        }
        const token=++S._seq;
        S.mana-=cost;
        if(net?.isClient){
            this.navPending={id:b.id,token,cost,net};
            net.send(message('navigate',{id:b.id,token}));
        }else{
            this.beginDrive(b,me,token);
            navigationStarted(S,b.model,'Лодка');
        }
        return true;
    }

    beginDrive(b,by,token) {
        b.drive={by,token,stop:false,turn:0,seen:this.clock};
        this.send(b);
    }

    refundDrive() {
        if(!this.navPending)return;
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.navPending.cost);
        this.navPending=null;
    }

    stopDrive() {
        const me=this.spells._myId(),net=this.api.net();
        const b=this.mine?.boat;
        if(!b||b.drive?.by!==me||b.drive.stop)return false;
        if(net?.isClient)net.send(message('brake',{id:b.id}));
        else this.brake(b);
        return true;
    }

    brake(b) {
        if(!b.drive||b.drive.stop)return;
        b.drive.stop=true;
        this.send(b);
    }

    steerClient(net) {
        const b=this.mine?.boat;
        if(!b||b.drive?.by!==net.localId||b.drive.stop||this.clock<(this.steerAt||0))return;
        this.steerAt=this.clock+.1;
        const turn=steering(this.api,b.yaw);
        net.send(message('steer',{id:b.id,turn}));
    }

    drive(b,dt,w) {
        const D=b.drive;
        if(!D)return;
        if(!b.seats.includes(D.by)||w.depth<=DEPTH)D.stop=true;
        const own=D.by===this.spells._myId();
        const turn=own?steering(this.api,b.yaw):this.clock-D.seen<.65?D.turn:0;
        driveStep(b,D.stop?0:turn,dt,!D.stop);
        const p=b.model.position,dx=-Math.sin(b.yaw),dz=-Math.cos(b.yaw);
        const nx=p.x+dx*b.u*dt*SCALE,nz=p.z+dz*b.u*dt*SCALE;
        if(b.u>.03){
            const edge=this.api.boardLimit(),bow=new Vector3(nx+dx*HALF_L,w.surface+.49,nz+dz*HALF_L);
            const from=new Vector3(p.x,w.surface+.49,p.z);
            if(Math.abs(bow.x)>edge||Math.abs(bow.z)>edge||this.water(bow.x,bow.z).depth<=DEPTH||
                this.spells._worldHit(from,bow,.19)){
                b.u=Math.max(0,b.u-dt*5);
            }else{
                p.x=nx;p.z=nz;
            }
        }
        if(D.stop&&b.u<=.01){b.drive=null;this.send(b);}
    }

    wake(b) {
        const p=b.model.position;
        if(b.u<=1.8||this.clock<(b.wakeAt||0)||p.distanceToSquared(this.api.player().pos)>75**2)return;
        b.wakeAt=this.clock+.26;
        this.spells.waterBurst(new Vector3(p.x+Math.sin(b.yaw)*HALF_L,this.api.waterLevelAt(p.x,p.z),
            p.z+Math.cos(b.yaw)*HALF_L),.35,.22);
    }

    aimBoat(o,d,who) {
        const far=o.clone().addScaledVector(d,15);
        const obstacle=this.spells._worldHit(o,far,.04);
        let selected=null,t=obstacle?.t??1;
        for(const b of this.list.values()){
            if(b.build<1||b.owner&&b.owner!==who||b.seats.some(Boolean))continue;
            const p=b.model.position,hull=p.clone().addScaledVector(UP,.35);
            const hit=this.spells.sphereSegment(o,far,hull,1.15);
            if(hit!==null&&hit<t){selected=b;t=hit;}
        }
        return selected;
    }

    tryLift(o,d,cost) {
        const S=this.spells,net=this.api.net(),me=S._myId();
        if(this.lift){this.release();return true;}
        if(this.pendingLift)return true;
        const b=this.aimBoat(o,d,me);
        if(!b)return false;
        const data={id:b.id,o:o.toArray(),d:d.toArray()};
        if(net?.isClient){
            this.pendingLift={...data,cost,until:this.clock+3};
            net.send(message('lift',data));
        }else{
            this.beginLift(b,me);
            this.localLift(b,o,d,cost);
        }
        return true;
    }

    beginLift(b,by) {
        b.owner=by;b.st='lift';b.vy=0;b.u=0;b.drive=null;b.motionAt=this.clock;
        this.send(b);
    }

    localLift(b,o,d,cost) {
        const S=this.spells,off=b.model.position.clone().sub(o);
        this.lift={b,off:aimOffset(d,off),distance:Math.max(1,off.length()),steady:{},time:0,sendAt:0};
        if(!S.noHarm)S.mana=Math.max(0,S.mana-cost);
        S._succeeded('Levitation');
        S.sound('cast',b.model.position,.6);
    }

    release() {
        if(!this.lift)return;
        const {b}=this.lift,net=this.api.net();
        this.lift=null;
        if(net?.isClient)net.send(message('drop',{id:b.id,p:b.model.position.toArray()}));
        else this.drop(b);
    }

    drop(b) {
        b.owner=null;b.st='ground';b.vy=0;
        this.send(b);
    }

    liftStep(dt) {
        const L=this.lift,S=this.spells;
        if(!L)return;
        if(S.me.dead||S.me.stun||S.me.frozen||this.api.wandHeld()===false||L.b.owner!==S._myId()||(L.time+=dt)>24){
            this.release();return;
        }
        const {o,d}=S.aim(false),dir=steadyDir(L.steady,d,dt),p=L.b.model.position;
        L.off.dp*=Math.exp(-dt*1.6);
        const next=o.clone().addScaledVector(applyAimOffset(dir,L.off,new Vector3()),L.distance);
        const ground=this.api.liftFloor(next.x,next.z,p.y+.8);
        next.y=Math.max(next.y+.7,ground+.36);
        next.lerp(p,Math.exp(-dt*7));
        const edge=this.api.boardLimit();
        next.x=clamp(next.x,-edge,edge);next.z=clamp(next.z,-edge,edge);
        if(!S._worldHit(p.clone().addScaledVector(UP,.38),next.clone().addScaledVector(UP,.38),.08)){
            p.copy(next);
        }
        if(this.clock>=L.sendAt){
            L.sendAt=this.clock+.1;
            const net=this.api.net();
            if(net?.isClient)net.send(message('move',{id:L.b.id,p:p.toArray()}));
            else this.send(L.b,true);
        }
    }

    surface(b,dt) {
        const p=b.model.position,s=this.water(p.x,p.z,this.sample),gy=this.api.liftFloor(p.x,p.z,p.y+.44);
        const wet=s.depth>DEPTH&&s.surface>gy+.1;
        if(b.drive)this.drive(b,dt,s);
        const desired=wet?s.surface+s.h-BOAT.DRAFT*SCALE:gy;
        if(p.y>desired+.19&&b.st!=='float'){
            b.vy-=12*dt;
            p.y=Math.max(desired,p.y+b.vy*dt);
            return;
        }
        b.vy=0;b.st=wet?'float':'ground';
        p.y+=(desired-p.y)*Math.min(1,dt*7);
        const hx=-Math.sin(b.yaw),hz=-Math.cos(b.yaw),rx=Math.cos(b.yaw),rz=-Math.sin(b.yaw);
        const pitch=wet?clamp(Math.atan(-s.gx*hx-s.gz*hz),-.34,.34):0;
        const roll=wet?clamp(Math.atan(s.gx*rx+s.gz*rz),-.29,.29):0;
        const k=Math.min(1,dt*4);
        b.pitch+=(pitch-b.pitch)*k;b.roll+=(roll-b.roll)*k;
    }

    send(b,pose=false) {
        this.api.net()?.send(message(pose?'pose':'state',{data:this.data(b)}));
    }

    disconnect() {
        this.deny();
        this.refundDrive();
        this.pendingLift=null;
        this.lift=null;
        for(const b of this.list.values()){
            b.seats.fill(null);
            if(b.owner)this.drop(b);
            b.drive=null;b.u=0;
        }
    }

    snapshot() {
        return [...this.list.values()].map(b=>({...this.data(b),st:b.st==='lift'?'ground':b.st,owner:null,seats:[null,null],u:0,drive:null}));
    }

    restore(series) {
        for(const data of (Array.isArray(series)?series:[]).slice(0,BOAT.MAX))this.mount(data);
    }

    sync(id,net) {
        for(const b of this.list.values())net.sendTo(id,message('snapshot',{from:'H',data:this.data(b)}));
    }

    receive(m,net) {
        const S=this.spells;
        if(net.isHost){
            const from=m.from,remote=this.api.remotes().get(from),p=S.boards.remote(from);
            if(!p||!remote)return;
            if(m.act==='create'){
                if(!Number.isSafeInteger(m.token)||m.token<1||!shape(m.o)||!shape(m.d)||!Number.isFinite(m.yaw))return;
                if(m.token<=(this.requests.get(from)||0))return;
                this.requests.set(from,m.token);
                const o=new Vector3(...m.o),d=new Vector3(...m.d);
                const plan=o.distanceToSquared(p)<=10&&Math.abs(d.lengthSq()-1)<.08&&this.placement(o,d.normalize(),from,S.noHarm);
                if(!plan||m.tree!==plan.tree||!S.noHarm&&plan.tree===undefined&&!m.kit||this.list.size>=BOAT.MAX){
                    net.sendTo(from,message('denied',{from:'H',token:m.token}));
                    return;
                }
                this.create(plan,m.yaw,from,m.token);
                return;
            }
            const b=this.list.get(m.id);
            if(!b)return;
            if(m.act==='in'&&this.findSeat(p,b.id))this.seat(b,from);
            else if(m.act==='out')this.unseat(b,from);
            else if(m.act==='navigate'){
                if(Number.isSafeInteger(m.token)&&m.token>0&&b.st==='float'&&b.seats.includes(from)&&(!b.drive||b.drive.stop))
                    this.beginDrive(b,from,m.token);
                else net.sendTo(from,message('nav-denied',{from:'H',id:b.id,token:m.token}));
            }else if(m.act==='steer'&&b.drive?.by===from&&!b.drive.stop&&Number.isFinite(m.turn)){
                b.drive.turn=clamp(m.turn,-1.6,1.6);b.drive.seen=this.clock;
            }else if(m.act==='brake'&&b.drive?.by===from)this.brake(b);
            else if(m.act==='lift'&&shape(m.o)&&shape(m.d)){
                const o=new Vector3(...m.o),d=new Vector3(...m.d);
                if(o.distanceToSquared(p)<=10&&Math.abs(d.lengthSq()-1)<.08&&this.aimBoat(o,d.normalize(),from)===b){
                    this.beginLift(b,from);
                }
            }else if((m.act==='move'||m.act==='drop')&&b.owner===from&&shape(m.p)){
                const limit=this.api.boardLimit(),next=new Vector3(...m.p);
                if(Math.abs(next.x)<=limit&&Math.abs(next.z)<=limit&&next.distanceToSquared(p)<20**2&&
                    !S._worldHit(b.model.position.clone().addScaledVector(UP,.4),next.clone().addScaledVector(UP,.4),.06)){
                    b.model.position.copy(next);b.motionAt=this.clock;
                    if(m.act==='move')this.send(b,true);
                }
                if(m.act==='drop')this.drop(b);
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.act==='nav-denied'){
            if(this.navPending?.id===m.id&&this.navPending.token===m.token)this.refundDrive();
            return;
        }
        if(m.act==='denied'){
            if(this.pending?.token===m.token)this.deny();
            return;
        }
        if(!this.valid(m.data))return;
        const b=this.mount(m.data);
        if(m.act==='new'){
            this.api.houseTakeTree(m.tree);
            if(m.who===net.localId&&this.pending?.token===m.token){this.pending=null;this.success();}
            this.spells.sound('earth',b.model.position,.45);
        }
        if(m.act==='state'||m.act==='pose'){
            if(m.act==='pose'&&b.owner===net.localId)return;
            this.apply(b,m.data,m.act==='pose');
            if(this.navPending?.id===b.id&&b.drive?.by===net.localId&&b.drive.token===this.navPending.token){
                this.navPending=null;
                navigationStarted(S,b.model,'Лодка');
            }
            if(this.pendingLift?.id===b.id&&b.owner===net.localId){
                const {o,d,cost}=this.pendingLift;
                this.pendingLift=null;
                this.localLift(b,new Vector3(...o),new Vector3(...d),cost);
            }
        }
    }

    update(dt) {
        this.clock+=dt;
        const {api,spells:S}=this,net=api.net();
        if(this.pending&&(net!==this.pending.net||!net.hostConn?.open))this.deny();
        if(this.navPending&&(net!==this.navPending.net||!net.hostConn?.open))this.refundDrive();
        if(net?.isClient)this.steerClient(net);
        if(this.pendingLift&&this.clock>=this.pendingLift.until)this.pendingLift=null;
        this.liftStep(dt);
        if(!this.list.size)return;
        const send=net?.isHost&&this.clock>=(this.broadcastAt||0);
        if(send)this.broadcastAt=this.clock+.17;
        for(const b of this.list.values()){
            if(b.build<1){
                b.build=Math.min(1,b.build+dt/BOAT.BUILD_T);
                revealBoat(b,b.build);
                if(b.build===1&&b.st==='build'){
                    b.st='ground';
                    if(!net?.isClient)this.send(b);
                }
                if(b.build<1&&b.model.position.distanceToSquared(api.player().pos)<25**2&&(b.effectAt||0)<=this.clock){
                    b.effectAt=this.clock+.085;
                    for(let i=0;i<5;i++){
                        const a=Math.random()*Math.PI*2,off=new Vector3(Math.sin(a)*1.6,Math.random()*1.3,Math.cos(a)*1.6);
                        S.glow.spawn(b.model.position.clone().add(off),off.clone().multiplyScalar(-1.1).setY(.7),0xe7ad67,.085,.5);
                    }
                }
                continue;
            }
            if(net?.isClient){
                if(b.owner!==net.localId&&b.goal){
                    b.model.position.lerp(b.goal.p,1-Math.exp(-dt*14));
                    b.pitch=b.goal.r[0];b.yaw=b.goal.r[1];b.roll=b.goal.r[2];
                    this.place(b);
                    if(b.st==='float')this.wake(b);
                }
                continue;
            }
            const me=S._myId();
            for(const p of b.seats)if(p&&p!==me&&!S.boards.remote(p))this.unseat(b,p);
            if(b.owner){
                if(b.owner!==me&&(!S.boards.remote(b.owner)||this.clock-b.motionAt>4))this.drop(b);
                else continue;
            }
            const previous=b.st;
            this.surface(b,dt);
            this.place(b);
            if(b.st==='float')this.wake(b);
            if(b.st!==previous)this.send(b);
            else if(send&&(b.st==='float'||b.vy))this.send(b,true);
        }
        if(net?.isHost)for(const [id] of this.requests)if(!api.remotes().has(id))this.requests.delete(id);
    }
}
