// Converts a local CC0 HDR environment to a browser-sized sky texture.
import fs from 'node:fs'
import {FloatType} from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import jpeg from 'jpeg-js'

const [input,output,exp='0.95'] = process.argv.slice(2)
const src=fs.readFileSync(input)
const {width,height,data}=new HDRLoader().setDataType(FloatType).parse(src.buffer.slice(src.byteOffset,src.byteOffset+src.byteLength))
function aces(x) {
  const a=x*Number(exp)
  return Math.round(255*Math.min(1,(a*(2.51*a+.03))/(a*(2.43*a+.59)+.14))**(1/2.2))
}
const bytes=Buffer.alloc(width*height*4)
for(let i=0;i<data.length;i+=4) {
  bytes[i]=aces(data[i]);bytes[i+1]=aces(data[i+1]);bytes[i+2]=aces(data[i+2]);bytes[i+3]=255
}
fs.writeFileSync(output,jpeg.encode({width,height,data:bytes},91).data)
const small=Buffer.alloc((width/4)*(height/4)*4)
for(let i=0;i<height/4;i++)for(let x=0;x<width/4;x++){
  const offset=(i*width+x)*16
  bytes.copy(small,(i*width/4+x)*4,offset,offset+4)
}
fs.writeFileSync('artifacts/sky-check.jpg',jpeg.encode({width:width/4,height:height/4,data:small},90).data)
