import React,{useEffect,useRef,useState} from 'react';
import {RotateCcw,Pause,Play,Minus,Plus,Rotate3D} from 'lucide-react';

// Compact indexed mesh with baked ambient occlusion. No renderer dependency.
let pending;
export function warmModel(){
  if(!pending) pending=fetch('./growth-v2.bin').then(async r=>{
    if(!r.ok) throw Error('Model unavailable');
    const data=await r.arrayBuffer();
    const count=new DataView(data).getUint32(0,true);
    if(count<1||count>65535||data.byteLength<=4+count*12||(data.byteLength-4-count*12)%6) throw Error('Invalid mesh');
    return {vertices:new Uint8Array(data,4,count*12),faces:new Uint16Array(data,4+count*12)};
  }).catch(e=>{pending=null;throw e});
  return pending;
}

const vert=`
attribute vec3 p,n;
attribute vec2 tint;
uniform vec2 fit,angle;
uniform float stage;
varying vec3 normal;
varying vec2 skin;
void main(){
 vec3 q=p/16000.;
 float head=smoothstep(.04,.58,q.y);
 q.xz*=mix(.84+.19*stage,1.03-.045*stage,head);
 q.y*=mix(.76+.27*stage,1.,head);
 q.y-=.064+.127*(1.-stage);
 q.x+=.152;
 float a=angle.x,b=angle.y;
 mat3 turn=mat3(cos(a),0.,-sin(a),0.,1.,0.,sin(a),0.,cos(a));
 mat3 tilt=mat3(1.,0.,0.,0.,cos(b),sin(b),0.,-sin(b),cos(b));
 q=tilt*turn*q;
 normal=tilt*turn*n;
 skin=tint;
 gl_Position=vec4(q.xy*fit,-q.z*.4,1.);
}`;
const frag=`
precision mediump float;
varying vec3 normal;
varying vec2 skin;
void main(){
 vec3 v=normalize(normal);
 float k=max(0.,.36+.64*dot(v,vec3(-.58,.62,.53)));
 float rim=pow(max(0.,1.-abs(v.z)),2.)*(.25+max(0.,v.x*.7+v.y*.6));
 float shine=pow(max(0.,dot(v,vec3(-.334,.36,.87))),24.)*.11;
 vec3 c=vec3(.57,.214,.19)+k*vec3(.52,.52,.406)-skin.y*vec3(0.,.13,.095);
 gl_FragColor=vec4((c+rim*vec3(.63,.5,.33)+shine)*skin.x,1.);
}`;

function init(canvas,mesh){
 const g=canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power'});
 if(!g)throw Error('WebGL unavailable');
 const program=g.createProgram(),buffers=[];
 function dispose(){buffers.forEach(b=>g.deleteBuffer(b));g.deleteProgram(program)}
 try{
  for(const [src,type] of [[vert,g.VERTEX_SHADER],[frag,g.FRAGMENT_SHADER]]){
   const shader=g.createShader(type);
   g.shaderSource(shader,src);g.compileShader(shader);
   if(!g.getShaderParameter(shader,g.COMPILE_STATUS)){g.deleteShader(shader);throw Error('Shader unavailable')}
   g.attachShader(program,shader);g.deleteShader(shader);
  }
  g.linkProgram(program);
  if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error('Program unavailable');
  g.useProgram(program);
  for(const [type,arr] of [[g.ARRAY_BUFFER,mesh.vertices],[g.ELEMENT_ARRAY_BUFFER,mesh.faces]]){
   const buffer=g.createBuffer();buffers.push(buffer);g.bindBuffer(type,buffer);g.bufferData(type,arr,g.STATIC_DRAW);
  }
  for(const [name,len,type,off] of [['p',3,g.SHORT,0],['n',3,g.BYTE,6],['tint',2,g.UNSIGNED_BYTE,9]]){
   const at=g.getAttribLocation(program,name);g.enableVertexAttribArray(at);g.vertexAttribPointer(at,len,type,off!==0,12,off);
  }
  const [fit,angle,stage]=['fit','angle','stage'].map(k=>g.getUniformLocation(program,k));
  g.enable(g.DEPTH_TEST);
  return {dispose,draw({x,y,z,week},motion){
   const w=canvas.width,h=canvas.height;
   const t=(week-12)/28,size=Math.min(w/1.1,h)*.684*z*(.88+t*.12);
   g.viewport(0,0,w,h);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
   g.uniform2f(fit,size/w,size/h);g.uniform2f(angle,x+motion,y);g.uniform1f(stage,t);
   g.drawElements(g.TRIANGLES,mesh.faces.length,g.UNSIGNED_SHORT,0);
  }};
 }catch(e){dispose();throw e}
}
export default function BabyScene({week}){
 const el=useRef(null),camera=useRef({x:0,y:0,z:1,week}),redraw=useRef(()=>{}),touches=useRef(new Map());
 const [ready,setReady]=useState('loading'),[retry,setRetry]=useState(0),[playing,setPlaying]=useState(false);
 const moving=useRef(false);
 useEffect(()=>{camera.current.week=week;redraw.current()},[week]);
 useEffect(()=>{moving.current=playing;redraw.current()},[playing]);
 useEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const change=()=>{if(media.matches)setPlaying(false)};
  setPlaying(!media.matches);media.addEventListener('change',change);
  return ()=>media.removeEventListener('change',change);
 },[]);
 useEffect(()=>{
  const canvas=el.current;
  let engine,frame,dead=false,visible=true,last=0,elapsed=0;
  const stop=()=>{cancelAnimationFrame(frame);frame=0};
  function tick(now){
   frame=0;
   if(!engine||dead||document.hidden||!visible)return;
   if(now-last>=50||!last){
    if(moving.current&&last)elapsed+=Math.min(90,now-last);
    last=now;engine.draw(camera.current,.112*Math.sin(elapsed*.00072));
   }
   if(moving.current)frame=requestAnimationFrame(tick);
  }
  function render(){last=0;if(!frame)frame=requestAnimationFrame(tick)}
  redraw.current=render;
  function size(){
   const d=Math.min(1.65,devicePixelRatio||1);
   canvas.width=Math.max(1,Math.round(canvas.clientWidth*d));canvas.height=Math.max(1,Math.round(canvas.clientHeight*d));render()
  }
  function failed(){stop();engine?.dispose();engine=null;if(!dead)setReady('failed')}
  function lost(e){e.preventDefault();failed()}
  const ro=new ResizeObserver(size);ro.observe(canvas);
  const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;render()});io.observe(canvas);
  document.addEventListener('visibilitychange',render);canvas.addEventListener('webglcontextlost',lost);
  warmModel().then(mesh=>{
   if(dead)return;
   engine=init(canvas,mesh);size();engine.draw(camera.current,0);setReady('ready')
  }).catch(failed);
  return ()=>{dead=true;stop();engine?.dispose();ro.disconnect();io.disconnect();canvas.removeEventListener('webglcontextlost',lost);document.removeEventListener('visibilitychange',render);redraw.current=()=>{}};
 },[retry]);
 function adjust(p){Object.assign(camera.current,p);redraw.current()}
 function zoom(f){adjust({z:Math.min(2.4,Math.max(.7,camera.current.z*f))})}
 function pointer(e){
  const m=touches.current,c=camera.current,key=e.pointerId,old=m.get(key);
  if(e.type==='pointerdown'){e.currentTarget.setPointerCapture(key);m.set(key,[e.clientX,e.clientY]);return}
  if(e.type!=='pointermove'){m.delete(key);return}
  if(!old)return;
  const dist=()=>{const [a,b]=[...m.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])||1};
  const before=m.size===2?dist():0;
  m.set(key,[e.clientX,e.clientY]);
  if(before)zoom(dist()/before);
  else adjust({x:c.x+(e.clientX-old[0])*.012,y:Math.max(-1.3,Math.min(1.3,c.y+(e.clientY-old[1])*.012))})
 }
 const ok=ready==='ready';
 return <div className="cp-scene">
  <div className="cp-stage">
   {!ok&&<img src="./growth-v2.webp" alt="Illustration of a curled baby" fetchPriority="high"/>}
   <canvas key={retry} ref={el} aria-label="3D illustration. Use arrow keys to rotate." tabIndex={ok?0:-1} style={{visibility:ok?'visible':'hidden'}} onPointerDown={pointer} onPointerMove={pointer} onPointerUp={pointer} onPointerCancel={pointer} onLostPointerCapture={pointer} onKeyDown={e=>{
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();const c=camera.current;
    adjust({x:c.x+(e.key==='ArrowLeft'?-.2:e.key==='ArrowRight'?.2:0),y:Math.max(-1.3,Math.min(1.3,c.y+(e.key==='ArrowUp'?-.2:e.key==='ArrowDown'?.2:0)))})
   }}/>
  </div>
  {ok?<><div className="cp-scene-tools">
   <button aria-label="Zoom in" onClick={()=>zoom(1.2)}><Plus/></button><button aria-label="Zoom out" onClick={()=>zoom(1/1.2)}><Minus/></button>
   <button aria-label="Reset view" onClick={()=>adjust({x:0,y:0,z:1})}><RotateCcw/></button>
   <button aria-label={playing?'Pause movement':'Play movement'} onClick={()=>setPlaying(!playing)}>{playing?<Pause/>:<Play/>}</button>
  </div><span className="cp-hint"><Rotate3D size={18}/> Drag to rotate · Pinch to zoom</span></>:ready==='failed'?<button className="cp-retry" onClick={()=>{setReady('loading');setRetry(v=>v+1)}}>Still illustration · Retry 3D</button>:<span className="cp-hint" role="status">Preparing 3D…</span>}
 </div>
}
