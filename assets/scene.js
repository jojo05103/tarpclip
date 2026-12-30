// 3D-Ansicht des TARPCLIP. Die Form stammt aus dem CAD-Modell (clip.bin), Maße in mm, z zeigt nach oben.
import * as T from './three.js';
import {RoomEnvironment} from './room.js';

// Name, Punkte, Indizes, Farbe
const PARTS=[["tube",8408,28920,"#c3c8cd"],["clip",5844,29475,"#29292b"],["pin1",2658,14034,"#8d949b"],["pin2",2658,14034,"#8d949b"],["plate",2209,6150,"#29292b"],["word",2012,5580,"#f4f4f1"],["tri",18,24,"#e0301e"]];

async function loadParts(){
  const res=await fetch(new URL('clip.bin',import.meta.url));
  if(!res.ok)throw Error('clip.bin fehlt');
  const buf=await res.arrayBuffer(),out={};
  let o=0;
  for(const [name,nv,ni,color] of PARTS){
    const p=new Float32Array(new Int16Array(buf,o,nv*3)).map(v=>v/100);o+=nv*6;
    const n=new Float32Array(new Int8Array(buf,o,nv*3)).map(v=>v/127);o+=nv*3;o+=o%2;
    const i=new Uint16Array(buf.slice(o,o+ni*2));o+=ni*2;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(p,3));
    g.setAttribute('normal',new T.BufferAttribute(n,3));
    g.setIndex(new T.BufferAttribute(i,1));
    out[name]={g,color};
  }
  return out;
}

function tarp(){
  // Plane liegt auf der Kuppe und läuft zum hinteren Gurtrohr
  const nx=90,ny=40,g=new T.PlaneGeometry(1,1,nx,ny),p=g.attributes.position;
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const u=i/nx*2-1,x=u*(120+400*u*u),y=-13+275*(j/ny)**1.3;
    const hump=25.8+18.6/(1+(Math.abs(x)/78)**4);
    const t=Math.max(0,y)/240,s=t*t*(3-2*t);
    let z=hump*(1-s)+26*s-9*Math.sin(Math.PI*Math.min(1,t));
    if(y<0)z-=y*y/55;
    if(y>240)z-=(y-240)**2/40;
    p.setXYZ(j*(nx+1)+i,x,y,z);
  }
  g.computeVertexNormals();
  return g;
}

export async function mount(canvas,opt={}){
  const parts=await loadParts();
  const r=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:!!opt.still});
  r.setPixelRatio(Math.min(devicePixelRatio,2));
  r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.02;
  r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),pm=new T.PMREMGenerator(r);
  scene.environment=pm.fromScene(new RoomEnvironment(),.03).texture;scene.environmentIntensity=.7;
  const sun=new T.DirectionalLight('#fff',3);
  sun.position.set(-160,260,200);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-260,right:260,top:260,bottom:-260,near:1,far:900});
  sun.shadow.bias=-.0006;sun.shadow.normalBias=.4;scene.add(sun);
  const root=new T.Group();root.rotation.x=-Math.PI/2;scene.add(root);
  const mesh=(g,m,to=root)=>{const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=true;to.add(o);return o};
  const alu=new T.MeshStandardMaterial({color:'#cfd3d6',metalness:.85,roughness:.38});
  const steel=new T.MeshStandardMaterial({color:'#aab0b5',metalness:.95,roughness:.25});
  const clip=new T.Group(),truss=new T.Group();root.add(truss,clip);
  for(const n in parts){
    const {g,color}=parts[n];
    if(n==='tube')mesh(g,alu,truss);
    else if(n.startsWith('pin'))mesh(g,steel,truss);
    else if(n==='tri')mesh(g,new T.MeshBasicMaterial({color,toneMapped:false}),clip);
    else mesh(g,new T.MeshStandardMaterial({color,roughness:n==='word'?.6:.5,metalness:0,side:T.DoubleSide}),clip);
  }
  const V=(x,y,z)=>new T.Vector3(x,y,z);
  const rod=(a,b,d)=>{
    const v=b.clone().sub(a),m=mesh(new T.CylinderGeometry(d/2,d/2,v.length(),d>30?64:24),alu,truss);
    m.position.copy(a).addScaledVector(v,.5);m.quaternion.setFromUnitVectors(V(0,1,0),v.normalize());
  };
  for(const s of[-1,1]){
    rod(V(68*s,0,0),V(900*s,0,0),50);
    for(let i=0;i<4;i++){
      const a=(110+200*i)*s,b=(310+200*i)*s,up=i%2;
      for(const y of[0,240])rod(V(a,y,up?-218:-22),V(b,y,up?-22:-218),20);
      rod(V(a,up?218:22,0),V(b,up?22:218,0),20);
    }
    for(const y of[0,240])rod(V(110*s,y,-22),V(110*s,y,-218),20);
    rod(V(110*s,22,0),V(110*s,218,0),20);
  }
  for(const [y,z] of[[240,0],[0,-240],[240,-240]])rod(V(-900,y,z),V(900,y,z),50);
  const sheet=mesh(tarp(),new T.MeshStandardMaterial({color:'#8f0a04',roughness:.62,side:T.DoubleSide}));

  const cam=new T.PerspectiveCamera(24,1,10,4000);
  let swing=0;
  let yaw=opt.yaw??-.5,pitch=opt.pitch??.42,dist=opt.dist??520;
  const look=opt.look||[0,22,0];
  const cur={clip:1,sheet:0},goal={clip:1,sheet:0};
  const pose=()=>{
    clip.position.z=260*(1-cur.clip);clip.visible=cur.clip>.004;
    // Plane rollt vom hinteren Rohr nach vorn aus
    sheet.scale.y=Math.max(.01,cur.sheet);sheet.position.y=240*(1-cur.sheet);sheet.visible=cur.sheet>.004;
  };
  const draw=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const q=r.getPixelRatio();
    if(canvas.width!==Math.floor(w*q)||canvas.height!==Math.floor(h*q))r.setSize(w,h,false);
    let c=cam;
    if(opt.ortho){const s=opt.ortho,a=h/w;c=new T.OrthographicCamera(-s/2,s/2,s*a/2,-s*a/2,1,4000)}
    else{cam.aspect=w/h;cam.updateProjectionMatrix()}
    const d=opt.ortho?800:dist*Math.max(1,1.15/(w/h));
    c.position.set(look[0]+d*Math.cos(pitch)*Math.sin(yaw+swing),look[1]+d*Math.sin(pitch),look[2]+d*Math.cos(pitch)*Math.cos(yaw+swing));
    c.lookAt(...look);pose();r.render(scene,c);
  };
  let raf=0,last=0,time=0,grab=null;
  const still=matchMedia('(prefers-reduced-motion:reduce)').matches||opt.still;
  const tick=t=>{
    const dt=Math.min(.05,Math.max(0,(t-last)/1000));last=t;let busy=false;
    for(const k in goal){
      // Reihenfolge halten: Plane erst, wenn der Clip sitzt, Clip erst ab, wenn die Plane weg ist
      const to=k==='sheet'&&cur.clip<.97&&!opt.still?0:k==='clip'&&cur.sheet>.03?1:goal[k],e=to-cur[k];
      if(Math.abs(e)<.002||still)cur[k]=to;else{cur[k]+=e*(1-Math.exp(-4.5*dt));busy=true}
    }
    if(opt.sway&&!still){busy=true;if(!grab)time+=dt;swing=opt.sway*Math.sin(time*.35)}
    draw();raf=busy?requestAnimationFrame(tick):0;
  };
  const wake=()=>{if(!raf){last=performance.now();raf=requestAnimationFrame(tick)}};
  if(opt.still){truss.visible=opt.truss!==false;goal.sheet=opt.sheet||0;goal.clip=opt.clip??1;tick(0);return}
  const ro=new ResizeObserver(wake);ro.observe(canvas);
  const turn=(dx,dy)=>{yaw=Math.max(-1.35,Math.min(1.35,yaw-dx));pitch=Math.max(.05,Math.min(1.35,pitch+dy));wake()};
  canvas.addEventListener('pointerdown',e=>{grab=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener('pointermove',e=>{if(!grab)return;turn((e.clientX-grab[0])*.007,(e.clientY-grab[1])*.005);grab=[e.clientX,e.clientY]});
  for(const n of['pointerup','pointercancel'])canvas.addEventListener(n,()=>grab=null);
  canvas.addEventListener('keydown',e=>{
    const k={ArrowLeft:[.15,0],ArrowRight:[-.15,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]}[e.key];
    if(k){e.preventDefault();turn(...k)}
  });
  return{show(state){goal.clip=state==='ohne'?0:1;goal.sheet=state==='plane'?1:0;wake()}};
}
