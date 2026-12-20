import * as T from 'three'
import { random,paint } from './materials.js'

// A shared, instanced tree with a trunk and separate tapered needle sprays.
export function createFir(){
  const rng=random(8941),pos=[],col=[],idx=[]
  const bark=new T.Color(0x68503a),deep=new T.Color(0x254a32),tips=new T.Color(0x71934b)
  function vertex(x,y,z,c){
    const n=pos.length/3
    pos.push(x,y,z);col.push(c.r,c.g,c.b)
    return n
  }
  for(let j=0;j<3;j++)for(let i=0;i<7;i++){
    const a=i/7*Math.PI*2,r=[.034,.021,.002][j],y=[-.5,-.05,.5][j]
    vertex(Math.cos(a)*r,y,Math.sin(a)*r,bark)
    if(j){
      const k=j*7+i,n=j*7+(i+1)%7
      idx.push(k-7,n-7,k,n-7,n,k)
    }
  }
  function spray(angle,y,len,width,height,ox=0,oz=0){
    const dx=Math.cos(angle),dz=Math.sin(angle),base=pos.length/3
    vertex(ox+dx*len*.06,y+height*.32,oz+dz*len*.06,deep)
    for(let j=0;j<2;j++)for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2,along=len*(j?.72:.37)
      const w=width*(j?.56:1)*Math.cos(a)
      const c=deep.clone().lerp(tips,.22+rng()*.39+Math.max(0,Math.sin(a))*.18)
      vertex(ox+dx*along-dz*w,y+Math.sin(a)*height*(j?.45:1)-along*.08,oz+dz*along+dx*w,c)
    }
    vertex(ox+dx*len,y-len*.08,oz+dz*len,tips)
    for(let i=0;i<5;i++){
      const a=base+1+i,b=base+1+(i+1)%5
      idx.push(base,b,a,a,b,a+5,b,b+5,a+5,a+5,b+5,base+11)
    }
  }
  for(let j=0;j<7;j++){
    const y=-.43+j*.126,rad=.49*(1-j/7.4)
    const count=7-j%2
    for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2+j*1.79+rng()*.16
      spray(a,y+rng()*.027,rad*(.84+rng()*.18),rad*.26,.043*(1-j*.055))
      if(j<5){
        const x=Math.cos(a)*rad*.48,z=Math.sin(a)*rad*.48
        for(const side of [-1,1])
          spray(a+side*.7,y-.015,rad*.47,rad*.105,.022,x,z)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.setIndex(idx);g.computeVertexNormals()
  return g
}

export function needleTexture(){
  const rng=random(1822)
  const tex=paint(256,256,(c,w,h)=>{
    c.fillStyle='#999999';c.fillRect(0,0,w,h)
    for(let i=0;i<18000;i++){
      const x=rng()*w,y=rng()*h,g=75+Math.floor(rng()*150)
      c.strokeStyle='rgb('+g+','+g+','+g+')'
      c.lineWidth=.6+rng()*1.1
      c.beginPath();c.moveTo(x,y);c.lineTo(x+2+rng()*6,y-1-rng()*4);c.stroke()
    }
  })
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  return tex
}

export function windMaterial(material,clock,needles){
  material.onBeforeCompile=shader=>{
    shader.uniforms.forestTime=clock
    shader.vertexShader='uniform float forestTime;\n'+shader.vertexShader
    if(needles){
      shader.uniforms.needles={value:needles}
      shader.vertexShader='varying vec3 needlePos;\n'+shader.vertexShader
      shader.fragmentShader='uniform sampler2D needles; varying vec3 needlePos;\n'+shader.fragmentShader
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float needle=texture2D(needles,needlePos.xy*vec2(11.,15.)+needlePos.z*3.).r;
        diffuseColor.rgb*=.63+needle*.85;
      `)
    }
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float phase=0.;
      #ifdef USE_INSTANCING
        phase=instanceMatrix[3].x*.09+instanceMatrix[3].z*.067;
      #endif
      float crown=clamp(position.y+.5,0.,1.);
      transformed.x+=crown*crown*(sin(forestTime*1.35+phase)*.012+sin(forestTime*2.7+phase*1.7)*.004);
      transformed.z+=crown*crown*sin(forestTime*1.12+phase)*.007;
    `+(needles?'\nneedlePos=position;':''))
  }
}
