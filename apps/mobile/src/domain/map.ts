// Small viewport-only map. All coordinates use GeoJSON order [longitude, latitude].
// Never interpolate customer text or credentials into the embedded page.
export const mapHtml = `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https://tile.openstreetmap.org; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
body{font:600 13px system-ui;margin:0;overflow:hidden;background:#e9eee8;color:#123c31}
#map,#tiles,svg,#markers{position:absolute;inset:0;touch-action:none}
#tiles img{position:absolute;width:256px;height:256px}
.pin{position:absolute;box-shadow:0 2px 5px #0004;display:grid;place-items:center;border-radius:50%;border:2px solid white;background:#0b5c44;color:white;width:25px;height:25px;transform:translate(-50%,-50%)}
.market{background:#a34218}.done{background:#60786b}.truck{background:#135be2;box-shadow:0 0 0 7px #2469fa37;width:16px;height:16px}
aside{position:absolute;top:10px;right:10px;display:grid;gap:5px}
button{background:white;border:1px solid #ced7d0;border-radius:10px;color:#123c31;width:39px;height:39px;font-size:20px}
#err{display:none;position:absolute;bottom:5px;left:6px;padding:4px;background:#ffffffe0;border-radius:6px;font-size:11px}
</style></head><body>
<div id="map"><div id="tiles"></div><svg width="100%" height="100%"><polyline id="edge" fill="none" stroke="white" stroke-width="7"/><polyline id="road" fill="none" stroke="#116149" stroke-linejoin="round" stroke-width="4"/></svg><div id="markers"></div></div>
<aside><button aria-label="Zoom in" id="plus">+</button><button aria-label="Zoom out" id="minus">−</button><button aria-label="Fit route" id="fit">⌖</button></aside>
<div id="err">Map tiles unavailable</div>
<script>
const el=id=>document.getElementById(id);
let scene,zoom=12,cx,cy,drag,manual=false;
const project=([lon,lat])=>[(lon+180)/360,(1-Math.asinh(Math.tan(Math.max(-85,Math.min(85,lat))*Math.PI/180))/Math.PI)/2];
function fit(){
 if(!scene)return;
 if(scene.select){
   [cx,cy]=project(scene.selected||scene.center||[84.1,28.25]);
   zoom=scene.selected||scene.center?15:6;
   manual=false;paint();return;
 }
 const points=[...scene.stops,...scene.line,...(scene.truck?[scene.truck]:[])].map(project);
 let left=1,right=0,top=1,bottom=0;
 for(const [x,y] of points){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 cx=(left+right)/2;cy=(top+bottom)/2;
 const scale=Math.min((innerWidth-106)/(right-left||.000001),(innerHeight-68)/(bottom-top||.000001));
 zoom=Math.max(0,Math.min(16,Math.floor(Math.log2(Math.max(1,scale/256)))));
 manual=false;paint();
}
function paint(){
 if(!scene)return;
 const n=2**zoom,scale=256*n,ox=cx*scale-innerWidth/2+12,oy=cy*scale-innerHeight/2;
 const screen=p=>{const [x,y]=project(p);return [x*scale-ox,y*scale-oy]};
 const keep=new Set();
 for(let x=Math.floor(ox/256);x*256<ox+innerWidth;x++)for(let y=Math.floor(oy/256);y*256<oy+innerHeight;y++){
   if(y<0||y>=n)continue;
   const id='t'+zoom+'_'+x+'_'+y;
   let img=el(id);
   if(!img){
     img=new Image();img.id=id;img.alt='';img.draggable=false;
     img.onerror=()=>{img.style.visibility='hidden';el('err').style.display='block'};
     img.onload=()=>{if(!el('tiles').querySelector('img[style*=hidden]'))el('err').style.display='none'};
     img.src='https://tile.openstreetmap.org/'+zoom+'/'+((x%n+n)%n)+'/'+y+'.png';
     el('tiles').append(img);
   }
   img.style.left=(x*256-ox)+'px';img.style.top=(y*256-oy)+'px';keep.add(id);
 }
 for(const x of [...el('tiles').children])if(!keep.has(x.id))x.remove();
 const path=scene.line.map(p=>screen(p).join(',')).join(' ');
 for(const id of ['road','edge'])el(id).setAttribute('points',path);
 el('markers').replaceChildren();
 function pin(p,label,style){
   const [x,y]=screen(p),node=document.createElement('div');node.className='pin '+style;
   node.style.left=x+'px';node.style.top=y+'px';node.textContent=label;el('markers').append(node);
 }
 scene.stops.forEach((p,i)=>{
   const end=i===scene.stops.length-1,number=i+(scene.start?0:1);
   pin(p,end?'M':number===0?'S':scene.start?number:'P',end?'market':number<=scene.done?'done':'');
 });
 if(scene.selected)pin(scene.selected,scene.market?'M':'P',scene.market?'market':'');
 if(scene.truck)pin(scene.truck,'','truck');
}
window.setTrip=data=>{scene=data;manual?paint():fit()};
function zoomBy(step){manual=true;zoom=Math.max(0,Math.min(18,zoom+step));paint()}
el('plus').onclick=()=>zoomBy(1);el('minus').onclick=()=>zoomBy(-1);el('fit').onclick=fit;
el('map').onpointerdown=e=>{if(!scene)return;drag=[e.clientX,e.clientY,cx,cy];el('map').setPointerCapture(e.pointerId)};
el('map').onpointermove=e=>{if(!drag)return;manual=true;const s=256*2**zoom;cx=drag[2]+(drag[0]-e.clientX)/s;cy=drag[3]+(drag[1]-e.clientY)/s;paint()};
el('map').onpointercancel=()=>{drag=null};
el('map').onpointerup=e=>{
 const tap=drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<7;
 drag=null;
 if(!tap||!scene?.select)return;
 const scale=256*2**zoom;
 const x=cx+(e.clientX-innerWidth/2+12)/scale,y=cy+(e.clientY-innerHeight/2)/scale;
 const lon=((x*360%360)+360)%360-180, lat=Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI;
 if(y<0||y>1)return;
 if(zoom<15){cx=x;cy=y;zoom=Math.min(15,zoom+3);manual=true;paint();return}
 // An unloaded or failed tile is not a usable location reference.
 const n=2**zoom, tx=Math.floor(x*n), ty=Math.floor(y*n);
 const tile=el('t'+zoom+'_'+tx+'_'+ty);
 if(!tile?.naturalWidth){el('err').style.display='block';return}
 scene.selected=[lon,lat];paint();
 window.ReactNativeWebView?.postMessage(JSON.stringify({latitude:lat,longitude:lon}));
};
window.onresize=fit;
</script></body></html>`;
