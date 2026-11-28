import * as THREE from 'three';
import { FLOURISH } from '../src/game/Flourish.js';

export const GROWTH_RADIUS=3.6;
const KEEP=24, STRIDE=.31;

export function caveSediment(x,z) {
    return Math.sin(x*.34+z*.22)+Math.sin(z*.43-x*.13)>.1;
}

function grassGeometry() {
    const positions=[];
    for(let i=0;i<5;i++){
        const angle=i*2.39996,x=Math.cos(angle),z=Math.sin(angle);
        const h=.28+i*.038;
        positions.push(-z*.017,0,x*.017,z*.017,0,-x*.017,x*.105,h,z*.105);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.computeVertexNormals();
    return geometry;
}

function flowerGeometry() {
    const geometry=new THREE.BufferGeometry(),pos=[],colors=[];
    const center=new THREE.Color(0xffd458), petal=new THREE.Color(0xffe4f2), stem=new THREE.Color(0x608541);
    for(let i=0;i<5;i++){
        const a=i*Math.PI*2/5,c=Math.cos(a),s=Math.sin(a);
        const vertices=[
            [0,.40,0],[c*.039+s*.026,.442,s*.039-c*.026],[c*.072,.467,s*.072],
            [0,.40,0],[c*.072,.467,s*.072],[c*.039-s*.026,.442,s*.039+c*.026],
        ];
        vertices.forEach((p,j)=>{
            pos.push(...p);
            const tint=j===0||j===3?center:petal;
            colors.push(tint.r,tint.g,tint.b);
        });
    }
    for(const [x,z] of [[.008,0],[0,.008]]){
        pos.push(-x,0,-z,x,0,z,0,.41,0);
        for(let i=0;i<3;i++)colors.push(stem.r,stem.g,stem.b);
    }
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return geometry;
}

export class OpushkaFlourish {
    constructor(scene,floor) {
        this.scene=scene;
        this.floor=floor;
        this.stamps=[];
        this.grass=grassGeometry();
        this.flowers=flowerGeometry();
        this.grassMaterial=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,roughness:.88});
        this.flowerMaterial=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,roughness:.72,vertexColors:true});
        this.pose=new THREE.Object3D();
    }

    start(point,instant=false) {
        if(this.stamps.some(s=>s.point.distanceToSquared(point)<.75**2))return false;
        const shoots=[],buds=[];
        for(let iz=-11;iz<=11;iz++)for(let ix=-11;ix<=11;ix++){
            const seed=Math.sin(ix*12.9898+iz*78.233+point.x*.07+point.z*.15)*43758.5453;
            const pick=seed-Math.floor(seed);
            const x=point.x+(ix+pick*.55)*STRIDE,z=point.z+(iz-pick*.55)*STRIDE;
            const distance=Math.hypot(x-point.x,z-point.z);
            if(distance>GROWTH_RADIUS||pick>.73)continue;
            const y=this.floor(x,z,point.y);
            if(y===null)continue;
            const seedling={x,y,z,pick,distance};
            shoots.push(seedling);
            if(pick<.12)buds.push(seedling);
        }
        if(!shoots.length)return false;
        shoots.sort((a,b)=>a.distance-b.distance);
        buds.sort((a,b)=>a.distance-b.distance);
        const grass=this.batch(this.grass,this.grassMaterial,shoots,p=>p.pick<.36?0x637240:0x899959);
        const flowers=this.batch(this.flowers,this.flowerMaterial,buds,p=>p.pick<.042?0xffeece:p.pick<.08?0xf4a2d5:0xc3a1ff);
        this.stamps.push({point:point.clone(),time:instant?4:0,grass,flowers,shoots,buds});
        if(instant){this.grow(grass,shoots,4,0);this.grow(flowers,buds,4,0);}
        if(this.stamps.length>KEEP)this.remove(this.stamps.shift());
        return true;
    }

    remove(stamp) {
        for(const mesh of [stamp.grass,stamp.flowers]){mesh.removeFromParent();mesh.dispose();}
    }

    terrainChanged(x,z,radius,height) {
        this.stamps=this.stamps.filter(stamp=>{
            const {point}=stamp;
            if(Math.abs(point.y-height)>.95||Math.hypot(point.x-x,point.z-z)>radius+GROWTH_RADIUS)return true;
            this.remove(stamp);
            return false;
        });
    }

    batch(geometry,material,items,color) {
        const mesh=new THREE.InstancedMesh(geometry,material,items.length);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if(items.length){
            const bounds=new THREE.Box3();
            for(const {x,y,z} of items)bounds.expandByPoint(this.pose.position.set(x,y,z));
            mesh.boundingSphere=bounds.expandByScalar(.65).getBoundingSphere(new THREE.Sphere());
        }
        mesh.receiveShadow=true;
        const tint=new THREE.Color();
        for(let i=0;i<items.length;i++)mesh.setColorAt(i,tint.setHex(color(items[i])));
        mesh.count=0;
        this.scene.add(mesh);
        return mesh;
    }

    grow(mesh,items,time,wait) {
        const pose=this.pose;
        let count=0;
        for(const shoot of items){
            const t=(time-wait-shoot.distance/GROWTH_RADIUS*FLOURISH.GRASS_T)/.26;
            if(t<=0)break;
            const size=.8+shoot.pick*.64;
            pose.position.set(shoot.x,shoot.y-.018,shoot.z);
            pose.rotation.y=shoot.pick*37;
            pose.scale.set(size,size*Math.min(1,t),size);
            pose.updateMatrix();
            mesh.setMatrixAt(count++,pose.matrix);
        }
        mesh.count=count;
        if(count)mesh.instanceMatrix.needsUpdate=true;
    }

    update(dt) {
        for(const stamp of this.stamps){
            if(stamp.time>=4)continue;
            stamp.time=Math.min(4,stamp.time+dt);
            this.grow(stamp.grass,stamp.shoots,stamp.time,0);
            this.grow(stamp.flowers,stamp.buds,stamp.time,FLOURISH.BLOOM_AT-FLOURISH.GRASS_T*.4);
        }
    }

    snapshot() {
        return this.stamps.map(stamp=>stamp.point.toArray());
    }

    restore(points) {
        if(!Array.isArray(points))return;
        for(const point of points.slice(-KEEP)){
            if(Array.isArray(point)&&point.length===3&&point.every(Number.isFinite)){
                this.start(new THREE.Vector3(...point),true);
            }
        }
    }
}
