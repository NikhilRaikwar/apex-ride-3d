// Bake a compact elevation grid from the public Mapzen/AWS Terrarium tiles.
import { inflateSync } from 'node:zlib'
import { writeFile } from 'node:fs/promises'
import { routes } from '../src/routes.js'
const route=routes.find(r=>r.id==='manali')
const lon0=77.189005,lat0=32.253629,rad=Math.PI/180
const wide=process.argv.includes('--wide')
const metres=6371008.8*rad,zoom=wide?11:13,n=2**zoom
function decode(buf){
  let offset=8,w,h,channels,parts=[]
  while(offset<buf.length){
    const len=buf.readUInt32BE(offset),type=buf.toString('ascii',offset+4,offset+8)
    const data=buf.subarray(offset+8,offset+8+len)
    if(type==='IHDR'){
      w=data.readUInt32BE(0);h=data.readUInt32BE(4)
      if(data[8]!==8||![2,6].includes(data[9])||data[12])throw Error('Unsupported PNG format')
      channels=data[9]===6?4:3
    }
    if(type==='IDAT')parts.push(data)
    offset+=len+12
  }
  const raw=inflateSync(Buffer.concat(parts)),stride=w*channels,out=Buffer.alloc(h*stride)
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c}
  for(let y=0;y<h;y++){
    const filter=raw[y*(stride+1)]
    for(let x=0;x<stride;x++){
      const i=y*stride+x,a=x>=channels?out[i-channels]:0,b=y?out[i-stride]:0,c=y&&x>=channels?out[i-stride-channels]:0
      const pred=[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter]
      out[i]=(raw[y*(stride+1)+1+x]+pred)&255
    }
  }
  return (x,y)=>{const i=(y*w+x)*channels;return out[i]*256+out[i+1]+out[i+2]/256-32768}
}
const step=wide?96:24,pad=wide?12500:3200
const xs=route.points.map(p=>p[0]),zs=route.points.map(p=>p[2])
const x0=Math.floor((Math.min(...xs)-pad)/step)*step,z0=Math.floor((Math.min(...zs)-pad)/step)*step
const width=Math.ceil((Math.max(...xs)+pad-x0)/step)+1,height=Math.ceil((Math.max(...zs)+pad-z0)/step)+1
function pixel(x,z){
  const lon=lon0+x/(metres*Math.cos(lat0*rad)),lat=lat0-z/metres
  return [(lon+180)/360*n*256,(1-Math.asinh(Math.tan(lat*rad))/Math.PI)/2*n*256]
}
const corners=[pixel(x0,z0),pixel(x0+width*step,z0+height*step)]
const tiles=new Map()
for(let y=Math.floor(corners[0][1]/256);y<=Math.floor(corners[1][1]/256);y++)
  for(let x=Math.floor(corners[0][0]/256);x<=Math.floor(corners[1][0]/256);x++){
    const r=await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+zoom+'/'+x+'/'+y+'.png',{signal:AbortSignal.timeout(30000)})
    if(!r.ok)throw Error('Tile request failed '+r.status)
    tiles.set(x+','+y,decode(Buffer.from(await r.arrayBuffer())))
  }
function sample(x,y){
  const tx=Math.floor(x/256),ty=Math.floor(y/256)
  return tiles.get(tx+','+ty)(Math.floor(x)%256,Math.floor(y)%256)
}
const bytes=Buffer.alloc(width*height*2)
for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const [x,y]=pixel(x0+i*step,z0+j*step)
  bytes.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(sample(x,y)))),2*(j*width+i))
}
await writeFile(new URL(wide?'../src/manali-wide-dem.json':'../src/manali-dem.json',import.meta.url),JSON.stringify({x0,z0,step,width,height,data:bytes.toString('base64')}))
console.log('Baked',width,height,'from',tiles.size,'tiles')
