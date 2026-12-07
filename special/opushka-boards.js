import { Euler, Quaternion, Vector3 } from 'three';
import { boardModel } from '../src/entities/BoardModel.js';
import { nearestRail, solveOneHand, solveTwoHands } from '../src/game/BoardHold.js';
import { BoardBody, SURF, riderInput } from '../src/game/BoardPhysics.js';
import { addTransient } from '../src/game/SurfWater.js';
import { driveStep } from '../src/game/Boats.js';
import { navigationStarted, steering } from './opushka-navigare.js';
import { BUILD_SPELLS } from '../src/game/Builder.js';
import { TREE_KINDS, BLOCK, isWood } from '../src/world/Terrain.js';

const NAME='CreateBoard', WOOD=8, REACH=10;
const vec=(a,n=3)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const up=new Vector3(0,1,0);
const packet=(action,fields)=>({t:'opboard',action,...fields});
const hostPacket=(action,fields)=>packet(action,{from:'H',...fields});
const woodKind=type=>Math.max(0,TREE_KINDS.findIndex(k=>k.wood===type));

export class OpushkaBoards {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.boards=new Map();
        this.clock=0;
        this.count=0;
        this.requests=new Map();
        this.swells=this.water.bind(this);
    }

    water(x,z,t,out={}) {
        const {api}=this,kind=api.waterAt(x,z),floor=api.groundH(x,z);
        const surface=kind?api.waterLevelAt(x,z):floor;
        const [flowX,flowZ]=kind===1?api.boardFlow(x,z):[0,0];
        const k=kind===3 ? .22 : kind ? .009 : 0;
        const a=x*.55+z*.26-t*1.8,b=x*.20-z*.46+t*1.6;
        const ca=Math.cos(a),cb=Math.cos(b);
        Object.assign(out,{kind:kind?['','river','lake','sea'][kind]:'land',surface,depth:surface-floor,
            h:k*(Math.sin(a)+Math.sin(b)),gx:k*(.55*ca+.2*cb),gz:k*(.26*ca-.46*cb),
            vx:flowX*.52,vz:flowZ*.52,c:kind===3?2.96:0,dx:.904,dz:.427,breaking:0});
        for(const wave of this.spells.waves?.waves.values()||[]){
            if(wave.phase!=='roll'||Math.abs(x-wave.x)>wave.F.width+3||Math.abs(z-wave.z)>wave.F.width+3)continue;
            addTransient(out,{x:wave.x,z:wave.z,dirX:wave.dx,dirZ:wave.dz,speed:wave.F.speed,
                height:wave.h,width:wave.F.width,born:t},x,z,t);
        }
        return out;
    }

    craftPlan(o,d,p,yaw,by,wood,free) {
        const S=this.spells,api=this.api;
        const hit=S._worldHit(o,o.clone().addScaledVector(d,REACH),0,false,null,true);
        const tree=api.boardTree(o,d,by,REACH);
        let kind=wood,at;
        if(tree){
            at=new Vector3(tree.x,tree.y,tree.z);
            kind=woodKind(api.boardWood(tree.i));
        }else if(kind!=null||free){
            at=hit?.p||o.clone().addScaledVector(d,4);
        }else return null;
        const limit=api.boardLimit();
        if(Math.abs(at.x)>limit||Math.abs(at.z)>limit||Math.hypot(at.x-p.x,at.z-p.z)>15)return null;
        const w=this.water(at.x,at.z,api.boardTime());
        const wet=w.depth>SURF.GROUND_DEPTH;
        return {wood:kind??0,tree:!free?tree?.i:undefined,state:wet?'float':'stand',
            p:[at.x,wet?w.surface+w.h+SURF.T*.5:api.liftFloor(at.x,at.z,at.y+.4)+SURF.L*.38,at.z],
            q:new Quaternion().setFromEuler(new Euler(wet?0:1.2,wet?yaw:yaw+Math.PI,0,'YXZ')).toArray()};
    }

    cast() {
        const {spells:S,api}=this,inv=api.inventory(),P=api.player(),free=S.noHarm;
        if(this.pending)return;
        if(this.boards.size>=256){api.hud('В этом мире уже много досок');return;}
        const aim=S.builder.aim();
        if(!aim){api.hud('Поднимите руку и покажите на дерево');return;}
        const cost=free?0:BUILD_SPELLS[NAME].cost;
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        const stack=[inv.off,inv.main].map(hand=>({hand,item:inv.held[hand]?.item})).find(({item})=>
            item?.kind==='logs'||(item?.kind==='res'||item?.kind==='blocks')&&isWood(item.block));
        const kind=stack&&(stack.item.count??1)>=WOOD?woodKind(stack.item.block??BLOCK.PLANKS):null;
        const plan=this.craftPlan(aim.o,aim.d,P.pos,P.yaw,S._myId(),kind,free);
        if(!plan){api.hud(stack?`Нужно ${WOOD} дерева`:'Покажите на дерево в пределах 10 м');return;}
        const id=++S._seq,net=api.net();
        const spent=plan.tree===undefined&&!free?this.takeWood(stack):null;
        if(net?.isClient){
            this.pending={id,cost,spent,net};
            S.mana-=cost;
            net.send(packet('create',{id,o:aim.o.toArray(),d:aim.d.toArray(),yaw:P.yaw,
                tree:plan.tree,wood:spent?kind:null}));
        }else{
            this.create(plan);
            this.spend(cost);
        }
    }

    takeWood({hand,item}) {
        item.count-=WOOD;
        const inv=this.api.inventory();
        if(item.count===0)inv.release(hand);
        inv._render();
        return {...item,count:WOOD};
    }

    spend(cost) {
        const S=this.spells;
        S.mana=Math.max(0,S.mana-cost);
        S.noteInvisibleAction(S._myId());
        S._succeeded(NAME);
        this.api.hud('Доска готова · возьмите её за край');
    }

    fail(pending) {
        this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+pending.cost);
        if(pending.spent){
            const inv=this.api.inventory(),item=pending.spent;
            const type=item.block??BLOCK.PLANKS,left=inv.addResource(type,item.count);
            if(left)inv.placeLoose({kind:'res',block:type,count:left},this.api.player().pos.clone(),.24);
        }
        this.pending=null;
    }

    create(plan,request=null,to=null) {
        const data={...plan,id:++this.count,owner:null};
        const board=this.mount(data);
        this.api.net()?.send(packet('new',{data,request,to}));
        return board;
    }

    mount(data,quiet=false) {
        if(this.boards.has(data.id))return this.boards.get(data.id);
        this.count=Math.max(this.count,data.id);
        const model=boardModel(data.wood);
        model.position.fromArray(data.p);
        model.quaternion.fromArray(data.q);
        this.api.scene.add(model);
        const board={id:data.id,wood:data.wood,state:data.state,owner:data.owner??null,model,updated:this.clock};
        this.boards.set(board.id,board);
        if(data.tree!==undefined)this.api.houseTakeTree(data.tree);
        if(!quiet){
            this.spells.flash(model.position,0xffdfab,1.3,.42);
            this.spells.sound('earth',model.position,.45);
        }
        return board;
    }

    state(board,owner,state) {
        board.owner=owner;
        board.state=state;
        board.body=null;
        board.updated=this.clock;
        board.goal=null;
        if(state!=='ride')board.foot=null;
        const net=this.api.net();
        if(net?.isHost)net.send(packet('state',{data:this.data(board)}));
    }

    data(board) {
        return {id:board.id,wood:board.wood,state:board.state,owner:board.owner,
            p:board.model.position.toArray(),q:board.model.quaternion.toArray(),foot:board.foot};
    }

    valid(data) {
        return Number.isSafeInteger(data?.id)&&data.id>0&&Number.isInteger(data.wood)&&
            data.wood>=0&&data.wood<TREE_KINDS.length&&vec(data.p)&&vec(data.q,4)&&
            Math.abs(data.p[0])<630&&Math.abs(data.p[2])<630&&Math.abs(data.p[1])<240&&
            Math.abs(Math.hypot(...data.q)-1)<.03&&['stand','carry','fall','float','ride','rest'].includes(data.state);
    }

    snapshot() {
        return [...this.boards.values()].map(board=>{
            const data=this.data(board);
            if(data.owner)data.state='fall';
            data.owner=null;
            delete data.foot;
            return data;
        });
    }

    restore(records) {
        for(const data of Array.isArray(records)?records.slice(0,256):[])if(this.valid(data))
            this.mount({...data,state:data.state==='carry'||data.state==='ride'?'fall':data.state,owner:null},true);
    }

    sync(id,net) {
        for(const board of this.boards.values())net.sendTo(id,hostPacket('snapshot',{data:this.data(board)}));
    }

    remote(id) {
        const remote=this.api.remotes().get(id);
        return remote?.target&&!remote.dead?new Vector3(remote.target.x,remote.target.y,remote.target.z):null;
    }

    receive(m,net) {
        if(net.isHost){
            const from=m.from,p=this.remote(from);
            if(!p)return;
            if(m.action==='create'){
                if(!Number.isSafeInteger(m.id)||m.id<1||!vec(m.o)||!vec(m.d)||!Number.isFinite(m.yaw))return;
                if(m.id<=(this.requests.get(from)||0))return;
                this.requests.set(from,m.id);
                const o=new Vector3(...m.o),d=new Vector3(...m.d);
                if(o.distanceToSquared(p)>10||Math.abs(d.lengthSq()-1)>.09||this.boards.size>=256){
                    net.sendTo(from,hostPacket('denied',{id:m.id}));return;
                }
                const wood=Number.isInteger(m.wood)&&m.wood>=0&&m.wood<TREE_KINDS.length?m.wood:null;
                const plan=this.craftPlan(o,d.normalize(),p,m.yaw,from,wood,this.spells.noHarm);
                if(!plan||m.tree!==plan.tree){
                    net.sendTo(from,hostPacket('denied',{id:m.id}));return;
                }
                this.create(plan,m.id,from);
                return;
            }
            const board=this.boards.get(m.id);
            if(!board)return;
            if(m.action==='claim'){
                if(board.owner&&board.owner!==from||!['carry','ride'].includes(m.state)||
                    board.model.position.distanceToSquared(p)>5**2||m.state==='ride'&&!this.mountable(board,p,from))return;
                this.state(board,from,m.state);
            }else if(m.action==='move'&&board.owner===from){
                const data={...m,wood:board.wood,state:board.state};
                if(!this.valid(data)||new Vector3(...m.p).distanceToSquared(p)>5**2)return;
                this.moveRemote(board,data);
                net.send(packet('pose',{data:this.data(board)}));
            }else if(m.action==='release'&&board.owner===from){
                const data={...m,wood:board.wood,owner:from,state:board.state};
                if(this.valid(data)&&new Vector3(...m.p).distanceToSquared(p)<=25)this.moveRemote(board,data);
                this.state(board,null,'fall');
                board.coast=Number.isFinite(m.coast)?clamp(m.coast,0,12):0;
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.action==='denied'){
            if(this.pending?.id===m.id)this.fail(this.pending);
            return;
        }
        if(!this.valid(m.data))return;
        const board=this.mount(m.data,m.action!=='new');
        if(m.action==='new'&&m.to===net.localId&&this.pending?.id===m.request){
            this.spend(0);
            this.pending=null;
        }
        if(m.action==='state'||m.action==='pose'){
            if(m.action==='pose'&&(board.owner!==m.data.owner||board.state!==m.data.state))return;
            const wasMine=board.owner===net.localId,mine=m.data.owner===net.localId;
            const wait=this.claim;
            if(wait?.id===board.id&&mine&&m.data.state===wait.state){
                this.claim=null;
                this.begin(board,wait.state,wait.detail);
                return;
            }
            if(wasMine&&mine&&board.state===m.data.state)return;
            if(wasMine&&this.control?.id===board.id)this.control=null;
            this.moveRemote(board,m.data,m.action==='pose');
        }
    }

    moveRemote(board,data,smooth=false) {
        if(smooth){
            board.goal??={p:new Vector3(),q:new Quaternion()};
            board.goal.p.fromArray(data.p);
            board.goal.q.fromArray(data.q);
        }else{
            board.goal=null;
            board.model.position.fromArray(data.p);
            board.model.quaternion.fromArray(data.q);
        }
        board.foot=data.foot==='left'||data.foot==='right'?data.foot:null;
        board.owner=data.owner;
        board.state=data.state;
        board.updated=this.clock;
    }

    request(board,state,detail) {
        const net=this.api.net();
        if(net?.isClient){
            if(this.claim)return false;
            this.claim={id:board.id,state,detail,until:this.clock+2};
            net.send(packet('claim',{id:board.id,state}));
        }else this.begin(board,state,detail);
        return true;
    }

    begin(board,state,detail) {
        this.state(board,this.spells._myId(),state);
        this.control={id:board.id,since:this.clock,sendAt:0,...detail};
        if(state==='ride'){
            board.foot=detail.foot;
            this.control.neutral={...this.api.pose()?.torso};
            const legs=this.api.pose()?.legs;
            this.control.legs=legs?.seen?{left:{...legs.left},right:{...legs.right}}:null;
            this.control.yaw=this.api.player().yaw;
            this.control.run=0;
            this.body(board,this.control.yaw);
            this.api.hud('Гребите свободной ногой · наклон управляет доской');
        }
    }

    release() {
        const board=this.boards.get(this.control?.id),driven=this.control?.drive;
        this.control=null;
        if(!board)return;
        const coast=driven?Math.max(0,board.body?.u||0):0;
        if(this.api.net()?.isClient)this.api.net().send(packet('release',{...this.data(board),coast}));
        this.state(board,null,'fall');
        board.coast=coast;
    }

    freeHand(hand) {
        const inv=this.api.inventory();
        return !inv.held[hand]&&(hand!==inv.main||!inv.wandInHand());
    }

    touch(hand,p) {
        if(!this.freeHand(hand)||this.boards.get(this.control?.id)?.state==='ride')return false;
        const me=this.spells._myId();
        for(const board of this.boards.values()){
            if(board.owner&&board.owner!==me||this.control&&this.control.id!==board.id||
                p.distanceToSquared(board.model.position)>7.5)continue;
            const local=p.clone().sub(board.model.position).applyQuaternion(board.model.quaternion.clone().invert());
            const rail=nearestRail(local);
            if(rail.d>SURF.GRAB_REACH)continue;
            const grip=new Vector3(rail.x,rail.y,rail.z);
            if(this.control)this.control.grips[hand]=grip;
            else if(!this.request(board,'carry',{grips:{[hand]:grip},theta:0}))return false;
            return true;
        }
        return false;
    }

    hold(board,control,dt) {
        const inv=this.api.inventory(),rig=this.api.rig(),P=this.api.player();
        const hands=[];
        for(const [side,grip] of Object.entries(control.grips)){
            const palm=rig?.fingers?.[side]?.hb.palm;
            if(inv.grip[side]===false||!palm||!this.freeHand(side)){delete control.grips[side];continue;}
            if(inv.grip[side]===true)hands.push({p:palm.getWorldPosition(new Vector3()),grip,side});
        }
        if(!Object.keys(control.grips).length){this.release();return;}
        if(!hands.length){
            control.missing=(control.missing||0)+dt;
            if(control.missing>.45)this.release();
            return;
        }
        control.missing=0;
        const yaw=P.faceYaw-Math.PI,fwd=new Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
        const right=new Vector3(Math.cos(yaw),0,-Math.sin(yaw));
        const torso={center:P.pos.clone().addScaledVector(up,.99),fwd,right,up,halfX:.25,halfY:.7,halfZ:.22};
        const floorY=(x,z)=>this.api.liftFloor(x,z,board.model.position.y+.25);
        const surfaceY=(x,z)=>this.api.waterAt(x,z)?this.api.waterLevelAt(x,z):null;
        const [a,b]=hands;
        let pose;
        if(b){
            pose=solveTwoHands({gA:a.grip,gB:b.grip,hA:a.p,hB:b.p,torso,floorY,surfaceY,prevTheta:control.theta});
            control.theta=pose.theta;
            if(pose.slip)delete control.grips[pose.slip==='A'?a.side:b.side];
        }else{
            const lat=a.p.clone().sub(P.pos).dot(right);
            const tuck=Math.abs(lat)>.24&&a.p.y<P.pos.y+1.15?{out:right.clone().multiplyScalar(Math.sign(lat)),fwd,up,
                hipCenter:new Vector3(P.pos.x,a.p.y,P.pos.z),halfX:.26}:null;
            pose=solveOneHand({g:a.grip,h:a.p,tuck,torso,floorY,surfaceY});
        }
        const ease=1-Math.exp(-dt*22);
        board.model.position.lerp(pose.pos,ease);
        board.model.quaternion.slerp(pose.quat,ease);
        this.transmit(board,control);
    }

    transmit(board,control) {
        if(this.clock<control.sendAt)return;
        control.sendAt=this.clock+.1;
        const net=this.api.net(),data=this.data(board);
        if(net?.isClient)net.send(packet('move',data),false);
        else net?.send(packet('pose',{data}));
    }

    body(board,yaw) {
        const p=board.model.position;
        if(yaw===undefined){
            const nose=new Vector3(0,0,-1).applyQuaternion(board.model.quaternion);
            yaw=Math.atan2(-nose.x,-nose.z);
        }
        return board.body=new BoardBody({x:p.x,y:p.y,z:p.z,yaw});
    }

    mountable(board,p,by=this.spells._myId()) {
        if(board.owner&&board.owner!==by||!['float','carry'].includes(board.state))return false;
        const b=board.model.position,w=this.water(b.x,b.z,this.api.boardTime());
        if(w.depth<=SURF.GROUND_DEPTH||b.y>w.surface+w.h+.6||p.y>b.y+1.2)return false;
        const q=new Vector3(p.x-b.x,0,p.z-b.z).applyQuaternion(board.model.quaternion.clone().invert());
        return Math.hypot(Math.max(0,Math.abs(q.x)-SURF.W*.5),Math.max(0,Math.abs(q.z)-SURF.L*.5))<=SURF.MOUNT_REACH;
    }

    nearby() {
        const p=this.api.player().pos;
        let best=null,dist=Infinity;
        for(const board of this.boards.values()){
            const d=p.distanceToSquared(board.model.position);
            if(d>=dist||d>25||this.control&&this.control.id!==board.id||!this.mountable(board,p))continue;
            best=board;dist=d;
        }
        return best;
    }

    mountGesture(dt,pose,jump) {
        if(this.claim)return false;
        const board=this.nearby(),legs=pose?.legs;
        if(!board){this.step=null;return false;}
        if(!pose)return jump&&this.request(board,'ride',{foot:'left'});
        if(!legs?.seen){
            this.march=pose.isRunning&&pose.runIntensity>.35?(this.march||0)+dt:0;
            if(this.march>.7){this.march=0;return this.request(board,'ride',{foot:'left'});}
            this.step=null;
            return false;
        }
        this.march=0;
        const last=this.step;
        this.step={id:board.id,legs:{left:{...legs.left},right:{...legs.right}},raised:{...last?.raised}};
        if(last?.id!==board.id){this.step.raised={};return false;}
        for(const foot of ['left','right']){
            if(legs[foot].lifts>last.legs[foot].lifts)this.step.raised[foot]=this.clock+3;
            if(this.step.raised[foot]>=this.clock&&legs[foot].plants>last.legs[foot].plants){
                this.step=null;
                return this.request(board,'ride',{foot});
            }
        }
        return false;
    }

    navigate(cost) {
        const b=this.boards.get(this.control?.id),S=this.spells;
        if(b?.state!=='ride'||!b.body||b.body.fallen)return false;
        if(this.control.drive&&!this.control.drive.stop){
            this.api.hud('Доска уже плывёт под Navigare');
            return true;
        }
        this.control.drive={stop:false};
        S.mana-=cost;
        navigationStarted(S,b.model,'Доска');
        return true;
    }

    stopDrive() {
        if(!this.control?.drive||this.control.drive.stop)return false;
        this.control.drive.stop=true;
        return true;
    }

    drive(control,body,dt) {
        const D=control.drive;
        if(!D)return;
        const u=body.u;
        driveStep(body,D.stop?0:steering(this.api,body.yaw),dt,!D.stop);
        if(!D.stop)body.u=Math.max(u,body.u);
        else if(body.u<=.05)control.drive=null;
    }

    playerStep(dt,input) {
        const P=this.api.player(),S=this.spells,pose=this.api.pose(),board=this.boards.get(this.control?.id);
        if(S.me.dead||this.api.rig()?.limp||P.locked||P.flying||S.waterVortex?.bubbles.trap(S._myId())){
            if(board)this.release();
            return null;
        }
        if(board?.state!=='ride'){
            const consumed=this.mountGesture(dt,pose,input.jump);
            return consumed?{jump:true}:null;
        }
        const control=this.control,body=board.body||this.body(board),legs=pose?.legs,age=this.clock-control.since;
        const paddle=control.foot==='left'?'right':'left';
        let strokes=0;
        if(legs?.seen&&control.legs&&control.foot){
            if(age>.45&&legs[control.foot].lifts>control.legs[control.foot].lifts){this.release();return null;}
            if(body.riding&&legs[paddle].lifts>control.legs[paddle].lifts)control.foot=null;
            else strokes=clamp(legs[paddle].strokes-control.legs[paddle].strokes,0,4);
        }
        control.legs=legs?.seen?{left:{...legs.left},right:{...legs.right}}:null;
        if(!legs?.seen&&control.foot){
            const run=pose?(pose.isRunning?pose.runIntensity||.5:0):Math.max(0,input.forward);
            control.run+=dt*run*2.2;
            strokes=Math.floor(control.run);control.run-=strokes;
            if(P.crouch)control.crouched=true;
            else if(control.crouched&&body.riding){control.crouched=false;control.foot=null;}
        }
        if(!pose&&input.edge&&age>.38){this.release();return {jump:true};}
        if(pose?.torso&&age<.8)control.neutral={...pose.torso};
        const steer=pose&&age>.8?riderInput(pose.torso,control.neutral):{lean:pose?0:input.side*.54,trim:0};
        const arms=this.api.rig()?.arms?.dirs;
        const armsOut=arms?.L?.ok&&arms?.R?.ok&&arms.L.u.x*arms.R.u.x<-.4&&arms.L.f.x*arms.R.f.x<-.4;
        this.drive(control,body,dt);
        const events=body.step(dt,this.swells,{mode:control.foot?'one':'stand',strokes,strokeSide:paddle,
            ...steer,crouch:P.crouch,armsOut,t:this.api.boardTime()});
        board.foot=control.foot;
        this.place(board,body);
        this.transmit(board,control);
        for(const e of events){
            if(e.type==='caught')this.api.hud('Волна подхватила доску · встаньте обеими ногами');
            if(e.type==='fall'){
                this.release();
                if(e.cause!=='shore')S.waterBurst(P.pos,.5,.65);
                return null;
            }
        }
        const old=P.pos.clone();
        P.pos.set(body.x,body.y+SURF.T*.5,body.z);
        if(this.spells._worldHit(old.clone().addScaledVector(up,.65),P.pos.clone().addScaledVector(up,.65),.12)){
            P.pos.copy(old);
            body.x=old.x;body.z=old.z;body.u=0;this.place(board,body);
            this.release();return null;
        }
        P.vel.set(-Math.sin(body.yaw)*body.u,0,-Math.cos(body.yaw)*body.u);
        P.swimming=false;P.grounded=true;P.vy=0;P.jumpPrep=0;P.fallTop=null;P.fallEntry=null;
        P.boardYaw=body.yaw;
        return {riding:true,jump:true};
    }

    stableUnderWave(id,dir,push) {
        const board=this.rider(id);
        if(!board)return false;
        const nose=new Vector3(0,0,-1).applyQuaternion(board.model.quaternion).setY(0).normalize();
        return push<=6||nose.dot(dir)>=.7;
    }

    rider(id) {
        for(const board of this.boards.values())if(board.owner===id&&board.state==='ride')return board;
        return null;
    }

    place(board,body) {
        const limit=this.api.boardLimit();
        body.x=clamp(body.x,-limit,limit);body.z=clamp(body.z,-limit,limit);
        board.model.position.set(body.x,body.y,body.z);
        board.model.quaternion.setFromEuler(new Euler(body.pitch,body.yaw,body.roll,'YXZ'));
    }

    free(board,dt) {
        const {model}=board,p=model.position,t=this.api.boardTime();
        if(board.state==='fall'){
            const water=this.water(p.x,p.z,t);
            const floor=this.api.liftFloor(p.x,p.z,p.y+.5);
            board.vy=(board.vy||0)-10*dt;
            p.y+=board.vy*dt;
            const wet=water.depth>SURF.GROUND_DEPTH&&water.surface>floor;
            const stop=wet?water.surface+water.h+SURF.T*.5:floor+SURF.T*.5;
            if(p.y<=stop){
                p.y=stop;board.vy=0;
                const yaw=new Euler().setFromQuaternion(model.quaternion,'YXZ').y;
                model.quaternion.setFromAxisAngle(up,yaw);
                this.state(board,null,wet?'float':'rest');
            }
        }else if(board.state==='float'){
            const body=board.body||this.body(board);
            if(board.coast>0){
                body.u=board.coast;
                driveStep(body,0,dt,false);board.coast=body.u;
            }
            body.step(dt,this.swells,{mode:'free',t});
            this.place(board,body);
            if(body.grounded){board.coast=0;this.state(board,null,'rest');}
        }else if(board.state==='rest'){
            const w=this.water(p.x,p.z,t);
            if(w.depth>SURF.GROUND_DEPTH&&p.y<=w.surface+.2)this.state(board,null,'float');
        }
    }

    wind(push,name) {
        let moved=false;
        for(const board of this.boards.values()){
            if(board.state!=='float'&&board.state!=='ride'||board.owner&&board.owner!==this.spells._myId()||this.api.net()?.isClient&&!board.owner)continue;
            const v=push(board.model.position);
            if(!v)continue;
            const body=board.body||this.body(board),n=new Vector3(-Math.sin(body.yaw),0,-Math.cos(body.yaw));
            const dot=n.dot(v.setY(0).normalize());
            if(dot>.3)body.u=clamp(body.u+(name==='WindMaxima'?14:6)*dot,0,24);
            else if(dot<-.3)body.u=Math.max(0,body.u+3*dot);
            if(Math.abs(dot)>.3)moved=true;
        }
        return moved;
    }

    update(dt) {
        this.clock+=dt;
        const net=this.api.net(),me=this.spells._myId();
        if(this.pending&&(net!==this.pending.net||!net.hostConn?.open))this.fail(this.pending);
        if(this.claim&&this.clock>=this.claim.until)this.claim=null;
        const controlled=this.boards.get(this.control?.id);
        if(controlled?.state==='carry')this.hold(controlled,this.control,dt);
        if(net?.isClient){
            const ease=1-Math.exp(-dt*16);
            for(const {model,goal} of this.boards.values())if(goal){
                model.position.lerp(goal.p,ease);
                model.quaternion.slerp(goal.q,ease);
            }
            return;
        }
        for(const [id] of this.requests)if(!this.api.remotes().has(id))this.requests.delete(id);
        const send=net?.isHost&&this.clock>=(this.broadcastAt||0);
        if(send)this.broadcastAt=this.clock+.18;
        for(const board of this.boards.values()){
            if(board.owner){
                if(board.owner!==me&&(!this.remote(board.owner)||this.clock-board.updated>4))this.state(board,null,'fall');
                continue;
            }
            this.free(board,dt);
            if(send&&['float','fall'].includes(board.state))net.send(packet('pose',{data:this.data(board)}));
        }
    }
}
