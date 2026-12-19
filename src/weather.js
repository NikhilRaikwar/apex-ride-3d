import * as T from 'three'
import {random} from './materials.js'
export function createWeather(scene,sun,mat){
  const count=850,rnd=random(1508),positions=new Float32Array(count*6),drops=[]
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
  flakes.geometry=snowGeo;flakes.frustumCulled=false;scene.add(flakes)
  const lamp=new T.SpotLight(0xffe8c5,0,65,.39,.5,1.4)
  scene.add(lamp,lamp.target)
  const baseRoad=mat.asphalt.roughness,baseExposure=1.08
  const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
  function update(camera,origin,forward,altitude,fogBase,renderer){
    // Wall-clock weather is shared across clients in the same scene.
    const phase=(Date.now()%720000)/720000
    const band=(a,b,c,d)=>smooth(a,b,phase)*(1-smooth(c,d,phase))
    const mist=band(.23,.29,.39,.46),rainAmount=band(.43,.49,.65,.71)
    const snow=altitude>2400?band(.69,.74,.81,.86):0
    const night=band(.84,.90,.96,1)
    sun.intensity=2.45*(1-.48*mist-.63*rainAmount-.58*snow-.88*night)
    scene.fog.density=fogBase*(1+mist*2.2+rainAmount*1.1+snow)
    mat.asphalt.roughness=T.MathUtils.lerp(baseRoad,.19,rainAmount)
    renderer.toneMappingExposure=baseExposure*(1-.14*night)
    lamp.intensity=night*125
    lamp.position.copy(origin);lamp.position.y+=.9
    lamp.target.position.copy(origin).addScaledVector(forward,17)
    const t=Date.now()/1000%10000
    rain.visible=rainAmount>.025;flakes.visible=snow>.025
    rainMat.opacity=.38*rainAmount;flakes.material.opacity=.85*snow
    if(rain.visible||flakes.visible){
      for(let i=0;i<count;i++){
        const [x,y,z,r]=drops[i],wrap=(a,n)=>((a%n)+n)%n
        const xx=camera.position.x+x,zz=camera.position.z+z
        const yy=camera.position.y-8+wrap(y-t*(12+r*8),26)
        positions.set([xx,yy,zz,xx+.06,yy-.43-r*.3,zz],i*6)
        snowPos.set([xx+Math.sin(t*.8+r*20)*.9,camera.position.y-8+wrap(y-t*(1+r*1.7),26),zz],i*3)
      }
      geo.attributes.position.needsUpdate=true;snowGeo.attributes.position.needsUpdate=true
    }
  }
  return {update}
}
