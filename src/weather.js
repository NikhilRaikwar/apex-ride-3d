import * as T from 'three'
import {random} from './materials.js'
import {validWeather} from './weather-presets.js'
import {tunnelShelter} from './tunnel.js'
export function createWeather(scene,sun,mat){
  const clouds=new T.Mesh(new T.SphereGeometry(6000,32,16),new T.ShaderMaterial({
    side:T.BackSide,transparent:true,depthWrite:false,
    uniforms:{time:{value:0},amount:{value:0},dark:{value:0}},
    vertexShader:`
      varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec3 ray;uniform float time;uniform float amount;uniform float dark;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
          mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(ray);
        vec2 p=d.xz/max(.08,d.y+.12)*2.4+vec2(time*.006,0.);
        float n=noise(p)*.57+noise(p*2.13+8.)*.28+noise(p*4.37)*.15;
        float alpha=amount*smoothstep(.22,.59,n)*smoothstep(.015,.19,d.y);
        vec3 col=mix(vec3(.38,.45,.51),vec3(.79,.83,.87),n)*(1.-dark*.8);
        gl_FragColor=vec4(col,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  clouds.frustumCulled=false;scene.add(clouds)
  const count=2200,rnd=random(1508),positions=new Float32Array(count*6),drops=[]
  for(let i=0;i<count;i++)drops.push([rnd()*56-28,rnd()*26,rnd()*56-28,rnd()])
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  const rainMat=new T.LineBasicMaterial({color:0xc9dce7,transparent:true,opacity:.35,depthWrite:false})
  const rain=new T.LineSegments(geo,rainMat)
  rain.frustumCulled=false;scene.add(rain)
  const flakes=new T.Points(geo,new T.PointsMaterial({color:0xf3f8ff,size:.07,transparent:true,opacity:.85,depthWrite:false}))
  // Separate positions for snow, since rain uses two vertices per drop.
  const snowGeo=new T.BufferGeometry(),snowPos=new Float32Array(count*3)
  snowGeo.setAttribute('position',new T.BufferAttribute(snowPos,3))
  const pixels=new Uint8Array(32*32*4)
  for(let y=0;y<32;y++)for(let x=0;x<32;x++){
    const i=(y*32+x)*4,r=Math.hypot(x-15.5,y-15.5)/15.5
    pixels.set([255,255,255,Math.round(255*(1-T.MathUtils.smoothstep(r,.45,1)))],i)
  }
  const snowMap=new T.DataTexture(pixels,32,32,T.RGBAFormat)
  snowMap.needsUpdate=true;flakes.material.map=snowMap
  flakes.geometry=snowGeo;flakes.frustumCulled=false;scene.add(flakes)
  const lamp=new T.SpotLight(0xffe8c5,0,65,.39,.5,1.4)
  scene.add(lamp,lamp.target)
  const baseRoad=mat.asphalt.roughness,baseExposure=1.08
  const fogColor=scene.fog.color.clone()
  const hemi=scene.children.find(o=>o.isHemisphereLight)
  const snowCover=mat.snow={value:0}
  for(const surface of [mat.asphalt,mat.gravel,mat.field,mat.cliffs]){
    surface.onBeforeCompile=shader=>{
      shader.uniforms.snowCover=snowCover
      shader.vertexShader='varying vec3 snowPos; varying vec2 snowUv;\n'+shader.vertexShader
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsnowPos=(modelMatrix*vec4(position,1.)).xyz; snowUv=uv;')
      shader.fragmentShader='uniform float snowCover; varying vec3 snowPos; varying vec2 snowUv;\n'+shader.fragmentShader
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float patchiness=sin(snowPos.x*.71+sin(snowPos.z*.33))*sin(snowPos.z*.57)*.12
          +sin(snowPos.x*.13+snowPos.z*.17)*.09;
        float tracks=${surface===mat.asphalt?'exp(-pow(abs(abs(snowUv.x)-.27)*13.,2.))*.30':'0.'};
        float cover=smoothstep(.18,.90,snowCover+patchiness-tracks);
        float grain=sin(snowPos.x*3.7+snowPos.z*2.1)*sin(snowPos.z*4.9)*.025;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.77,.84)*(.91+patchiness+grain),cover);
      `)
    }
  }
  const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
  let shelterRoad,sheltered=()=>false
  function update(camera,origin,forward,altitude,fogBase,renderer,preset='auto',road){
    if(road!==shelterRoad){shelterRoad=road;sheltered=road?tunnelShelter(road):()=>false}
    // Wall-clock weather is shared across clients in the same scene.
    const phase=(Date.now()%720000)/720000
    const band=(a,b,c,d)=>smooth(a,b,phase)*(1-smooth(c,d,phase))
    preset=validWeather(preset)
    const auto=preset==='auto'
    const mist=auto?band(.23,.29,.39,.46):preset==='fog'?1:preset==='snow'?.35:0
    const rainAmount=auto?band(.43,.49,.65,.71):preset==='storm'?1:0
    const snow=auto?(altitude>2400?band(.69,.74,.81,.86):0):preset==='snow'?1:0
    const night=auto?band(.84,.90,.96,1):preset==='night'?1:0
    const morning=preset==='morning'?1:0
    clouds.position.copy(camera.position)
    clouds.material.uniforms.time.value=Date.now()/1000%10000
    clouds.material.uniforms.amount.value=Math.max(mist*.95,rainAmount*.98,snow*.77,night*.27)
    clouds.material.uniforms.dark.value=night
    clouds.visible=clouds.material.uniforms.amount.value>.01
    snowCover.value=snow
    scene.fog.color.copy(fogColor).lerp(new T.Color(0x283750),night*.85).lerp(new T.Color(0xdce5ed),mist*.7)
    scene.backgroundIntensity=1.12*(1-.86*night-.32*rainAmount-.2*mist)
    if(hemi)hemi.intensity=1.88*(1-.68*night-.25*rainAmount)
    sun.color.set(morning?0xffd7a0:0xffedd1)
    sun.intensity=2.45*(1-.48*mist-.63*rainAmount-.58*snow-.88*night)
    scene.fog.density=fogBase*(1+mist*2.2+rainAmount*1.1+snow)
    if(!auto)scene.fog.density=Math.max(scene.fog.density,mist*.004+rainAmount*.0016+snow*.0022)
    mat.asphalt.roughness=T.MathUtils.lerp(T.MathUtils.lerp(baseRoad,.19,rainAmount),.96,snow)
    renderer.toneMappingExposure=baseExposure*(1-.14*night)
    lamp.intensity=night*125
    lamp.position.copy(origin);lamp.position.y+=.9
    lamp.target.position.copy(origin).addScaledVector(forward,17)
    const t=Date.now()/1000%10000
    rain.visible=rainAmount>.025;flakes.visible=snow>.025
    rainMat.opacity=.48*rainAmount;flakes.material.opacity=.85*snow
    if(rain.visible||flakes.visible){
      for(let i=0;i<count;i++){
        const [x,y,z,r]=drops[i],wrap=(a,n)=>((a%n)+n)%n
        const xx=camera.position.x+x,zz=camera.position.z+z
        const yy=camera.position.y-8+wrap(y-t*(12+r*8),26)
        const sy=camera.position.y-8+wrap(y-t*(1+r*1.7),26)
        const sx=xx+Math.sin(t*.8+r*20)*.9
        if(sheltered(xx,yy-.35,zz))positions.fill(0,i*6,i*6+6)
        else positions.set([xx,yy,zz,xx+.06,yy-.43-r*.3,zz],i*6)
        if(sheltered(sx,sy,zz))snowPos.set([0,-100000,0],i*3)
        else snowPos.set([sx,sy,zz],i*3)
      }
      geo.attributes.position.needsUpdate=true;snowGeo.attributes.position.needsUpdate=true
    }
  }
  return {update}
}
