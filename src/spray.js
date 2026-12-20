import * as T from 'three'
import { random } from './materials.js'

// Ballistic spray at a waterfall's foot. One draw call per cascade.
export function waterfallSpray(parent,base,seed){
  const rng=random(seed),positions=[],data=[],velocity=[]
  for(let i=0;i<190;i++){
    positions.push(base.x+(rng()-.5)*2,base.y+rng()*.35,base.z+(rng()-.5)*4)
    data.push(rng(),.045+rng()*.16)
    velocity.push((rng()-.65)*2.5,1.2+rng()*3.4,(rng()-.5)*2.8)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('seedSize',new T.Float32BufferAttribute(data,2))
  geometry.setAttribute('velocity',new T.Float32BufferAttribute(velocity,3))
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time:{value:0}},
    vertexShader:`
      uniform float time;
      attribute vec2 seedSize;
      attribute vec3 velocity;
      varying float alpha;
      void main(){
        float age=fract(time*.64+seedSize.x)*1.56;
        vec3 p=position+velocity*age;
        p.y-=4.9*age*age;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(seedSize.y*330./max(1.,-mv.z),1.,22.);
        alpha=(1.-smoothstep(.16,.92,age))*smoothstep(.0,.09,age)*.63;
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(.78,.91,.94,(1.-smoothstep(.18,1.,d))*alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const points=new T.Points(geometry,material)
  points.frustumCulled=false;parent.add(points)
  return {update(t){material.uniforms.time.value=t},dispose(){
    points.removeFromParent();geometry.dispose();material.dispose()
  }}
}
