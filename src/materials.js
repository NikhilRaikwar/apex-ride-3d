import * as T from 'three'
import {loadFir} from './forest-model.js'

export function random(seed) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}
export function paint(w,h,draw){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d'),w,h)
  const tx=new T.CanvasTexture(canvas)
  tx.colorSpace=T.SRGBColorSpace
  return tx
}

// A detailed alpha-tested conifer crown for crossed branches around the trunk.
// The silhouette is built from whorls, boughs and individual tufts of needles.
function crown(seed){
  const rnd=random(seed)
  return paint(384,768,(c,w,h)=>{
    const mid=w/2
    c.lineCap='round'
    c.fillStyle='#493c2e'
    c.beginPath();c.moveTo(mid-7,h);c.lineTo(mid,8);c.lineTo(mid+7,h);c.fill()
    function branch(x,y,dx,dy,z,l,k) {
      const end=x+dx,ey=y+dy
      c.strokeStyle=z>1?'#493a2d':'rgb('+[k*.74,k,k*.59].map(Math.round).join(',')+')'
      c.lineWidth=z===2?Math.max(1,4*l):1.6
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+dx*.49,y+dy*.64+5*l,end,ey);c.stroke()
      const n=z===2?15:10
      if(!z)return
      for(let i=0;i<n;i++){
        const t=(i+rnd())/n, side=i%2?1:-1
        const f=l*(1.26-t*.7)*(.8+rnd()*.48)
        const sx=x+dx*t, sy=y+dy*t+4*l*Math.sin(t*Math.PI)
        if(z===2)branch(sx,sy,Math.sign(dx)*(11+rnd()*27)*f,side*(6+24*rnd())*f-10*l,1,f,k+20*rnd()-9)
        else {
          const j=k*(.68+rnd()*.56)
          c.fillStyle='rgb('+[j*.82,j,j*.68].map(Math.round).join(',')+')'
          c.beginPath();c.ellipse(sx,sy,.72+f*1.6,3+f*3,Math.sign(dx)*(.4+rnd()),0,6.29);c.fill()
        }
      }
    }
    for(let i=0;i<148;i++){
      const q=1-i/149,y=q*h*.837+14
      const rad=(10+q*166)*(.3+rnd()*.7)
      const light=58+rnd()*76+Math.sin(y*.1)*10
      branch(mid,y,rad*(i%2?1:-1),rad*(rnd()*.52+.09)-12,2,.25+q*.76,light)
    }
  })
}

export async function makeMaterials(renderer,forestClock){
  const loader=new T.TextureLoader()
  const maps={}
  await Promise.all(['alps','asphalt_01_diff_1k','asphalt_01_nor_gl_1k','rock_face_03_diff_1k','rock_face_03_nor_gl_1k','rocky_terrain_02_diff_1k','rocky_terrain_02_nor_gl_1k','aerial_grass_rock_diff_1k','aerial_grass_rock_nor_gl_1k'].map(async key=>{
    const t=await loader.loadAsync('/nature/'+key+'.jpg')
    if(!key.includes('nor_gl'))t.colorSpace=T.SRGBColorSpace
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=4
    maps[key]=t
  }))
  const fir=await loadFir(renderer,forestClock)
  const sky=maps.alps
  sky.mapping=T.EquirectangularReflectionMapping
  function surface(key,color,norm,roughness=1){
    return new T.MeshStandardMaterial({map:maps[key+'_diff_1k'],normalMap:maps[key+'_nor_gl_1k'],normalScale:new T.Vector2(norm,norm),color,roughness,side:T.DoubleSide,vertexColors:true})
  }
  const pine=new T.MeshLambertMaterial({side:T.DoubleSide,alphaTest:.38,map:crown(4321),color:0xddebe8})
  const grassmap=paint(256,128,(c,w,h)=>{
    const rnd=random(521)
    for(let i=0;i<220;i++){
      const x=rnd()*w, y=h*(.2+rnd()*.74),v=55+rnd()*115
      c.fillStyle='rgb('+[v,v*1.12,v*.46].map(Math.floor).join(',')+')'
      c.beginPath();c.moveTo(x,h);c.lineTo(x+25*rnd()-10,y);c.lineTo(x+5,h);c.fill()
    }
  })
  const grass=new T.MeshLambertMaterial({side:T.DoubleSide,alphaTest:.44,map:grassmap})
  const shadow=new T.MeshBasicMaterial({map:paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'rgba(7,8,11,.86)');g.addColorStop(.54,'rgba(10,10,12,.48)');g.addColorStop(1,'rgba(10,10,12,0)')
    c.fillStyle=g;c.fillRect(0,0,128,128)
  }),depthWrite:false,transparent:true,side:T.DoubleSide})
  const stripeMap=paint(64,512,(c,w,h)=>{
    c.fillStyle='#fff';c.fillRect(0,0,w,h*.49)
  })
  stripeMap.wrapT=T.RepeatWrapping
  const white=new T.MeshLambertMaterial({color:0xe9e6d4,side:T.DoubleSide})
  const dashes=white.clone();dashes.map=stripeMap;dashes.alphaTest=.6
  const metal=new T.MeshStandardMaterial({color:0x98a1a4,metalness:.47,roughness:.51,side:T.DoubleSide})
  const rock=surface('rock_face_03',0xded5c6,1.2)
  rock.vertexColors=false
  return {sky, maps, fir, shadow, pine, grass, white, dashes, metal, rock,
    asphalt:surface('asphalt_01',0x9598a1,.42,.84),
    gravel:surface('rocky_terrain_02',0xdfd5b3,.81),
    field:surface('aerial_grass_rock',0xc4d6a2,.83),
    cliffs:surface('rock_face_03',0xc5c1b8,1.1),
    water:makeWater(maps.rocky_terrain_02_nor_gl_1k),
    falls:makeFalls(maps.rocky_terrain_02_nor_gl_1k),
    yellow:new T.MeshStandardMaterial({color:0xffad16,side:T.DoubleSide}),
    orange:new T.MeshBasicMaterial({color:0xff5712}),
    black:new T.MeshLambertMaterial({color:0x202427,side:T.DoubleSide})
  }
}

const vert=`
varying vec3 wp;
varying vec2 st;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  st=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
function makeWater(tex){
  return new T.ShaderMaterial({side:T.DoubleSide,uniforms:{t:{value:0},tex:{value:tex},sea:{value:0},riverUV:{value:0}},vertexShader:vert,fragmentShader:`
    varying vec3 wp;varying vec2 st;
    uniform sampler2D tex;uniform float t;uniform float sea;uniform float riverUV;
    void main(){
      vec2 uv=wp.xz;
      vec2 broad=texture2D(tex,uv*.041+vec2(t*.014,t*.052)).rg;
      vec2 fine=texture2D(tex,uv*.151-vec2(.025*t,.037*t)).gr;
      vec2 ripple=texture2D(tex,uv*.47+vec2(-t*.047,t*.086)).rg;
      vec2 n=broad+fine-1.+(ripple-.5)*.38;
      vec3 normal=normalize(vec3(n.x*.64,1.,n.y*.64));
      vec3 v=normalize(cameraPosition-wp);
      vec3 r=reflect(-v,normal);
      float f=pow(1.-max(0.,dot(normal,v)),4.);
      vec3 base=mix(vec3(.012,.185,.135),vec3(.008,.115,.24),sea);
      base*=.77+.48*broad.x;
      vec3 col=mix(base,mix(vec3(.035,.105,.077),vec3(.39,.64,.83),smoothstep(.015,.32,r.y)),.12+.84*f);
      float glint=pow(max(0.,dot(r,normalize(vec3(-.42,.28,-.85)))),120.);
      col+=vec3(2.5,2.2,1.9)*glint;
      float bank=mix(0.,1.-smoothstep(.015,.12,min(st.y,1.-st.y)),riverUV);
      float streak=texture2D(tex,vec2(uv.x*.085,uv.y*.32+t*.14)).r;
      float foam=smoothstep(.62,.79,streak+(fine.x-.5)*.28);
      col=mix(col,vec3(.72,.88,.83),foam*(.12+bank*.55));
      col=mix(col,vec3(.60,.75,.85),smoothstep(70.,560.,length(cameraPosition-wp))*.68);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`})
}
function makeFalls(tex){
  return new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{t:{value:0},tex:{value:tex}},vertexShader:vert,fragmentShader:`
    varying vec2 st;uniform sampler2D tex;uniform float t;
    void main(){
      float warp=texture2D(tex,vec2(st.x*.21,st.y*.13+t*.09)).r-.5;
      float a=texture2D(tex,vec2(st.x*.74+warp*.12,st.y*.18+t*.24)).g;
      float b=texture2D(tex,vec2(st.x*1.8+warp*.13,st.y*.32+t*.39)).r;
      float m=smoothstep(.015,.25,min(st.x,1.-st.x)+a*.16-.06);
      float foam=smoothstep(.54,.83,a*.61+b*.39+pow(1.-st.y,5.)*.2);
      vec3 water=mix(vec3(.16,.39,.41),vec3(1.25,1.43,1.42),.18+foam*.78);
      gl_FragColor=vec4(water,(.48+.47*foam)*m);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`})
}
