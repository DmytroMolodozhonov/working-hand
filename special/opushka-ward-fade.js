import { MeshDepthMaterial, RGBADepthPacking } from 'three';
import { WARD_HIDE } from '../src/world/VoxelShading.js';

const wardUniforms=`
uniform vec4 uWardS[8];
uniform float uWardG[8];
uniform float uWardK[8];
uniform int uWardN;
`;
const worldPosition='varying vec3 vWardWorld;';
const dither=`
for(int i=0;i<8;i++){
    if(i>=uWardN)break;
    vec3 offset=vWardWorld-uWardS[i].xyz;
    if(vWardWorld.y>uWardG[i]&&dot(offset,offset)<uWardS[i].w*uWardS[i].w){
        float pattern=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(pattern>=uWardK[i])discard;
    }
}
`;

export function addWardFogUniforms(uniforms) {
    uniforms.uWardS=WARD_HIDE.s;
    uniforms.uWardG=WARD_HIDE.g;
    uniforms.uWardK=WARD_HIDE.k;
    uniforms.uWardN=WARD_HIDE.n;
}

export function wardFaded(material) {
    const compile=material.onBeforeCompile;
    material.onBeforeCompile=function(shader,renderer){
        compile.call(this,shader,renderer);
        addWardFogUniforms(shader.uniforms);
        shader.vertexShader=shader.vertexShader.replace('#include <common>', '#include <common>\n'+worldPosition)
            .replace('#include <project_vertex>','#include <project_vertex>\nvWardWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>', '#include <common>\n'+worldPosition+wardUniforms)
            .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+dither);
    };
    return material;
}

let depthMaterial;
export function wardDepthMaterial() {
    return depthMaterial??=wardFaded(new MeshDepthMaterial({depthPacking:RGBADepthPacking}));
}

export const wardVegetationShader=`${wardUniforms}
float wardVegetation(vec2 p,float y){
    float hidden=0.;
    for(int i=0;i<8;i++){
        if(i>=uWardN)break;
        vec3 d=vec3(p.x,y+.35,p.y)-uWardS[i].xyz;
        if(dot(d,d)<uWardS[i].w*uWardS[i].w)hidden=max(hidden,1.-uWardK[i]);
    }
    return hidden;
}`;
