// Solen app film. 1920 x 1080 design grid, 30.72 s, 125 BPM (beat = 0.48 s, 64 beats).
// Helpers, camera set-up and the ticket-to-seat hand-off idea come from the Atlas Motion example;
// scenes, objects, copy and data are Solen's.
const par=new URLSearchParams(location.search),W=Number(par.get('w'))||1280,H=W*9/16,N=Number(par.get('multi'))||1
const DUR=30.72
const {sin,cos,PI:P,abs,min,max,pow,floor,hypot,exp}=Math,TAU=P*2
const cl=x=>min(1,max(x,0)),u=(x,a,b)=>cl((x-a)/(b-a)),s=(x,a,b)=>{let v=u(x,a,b);return v*v*(3-2*v)},o=(x,a,b)=>1-(1-u(x,a,b))**4,mix=(a,b,t)=>a+(b-a)*t
const spring=(x,a,b)=>{let t=u(x,a,b);return 1-(1-t)**4*cos(6.7*t)}
const pulse=(t,a,k=10)=>t<a?0:exp(-k*(t-a))
const ease=(t,a,b)=>{let x=u(t,a,b);return x**2.65/(x**2.65+(1-x)**2.65)}
let seed=2749;const rand=()=>((seed=seed*16807%2147483647)/2147483647)

const C={fir:'#040A06',card:'#07130C',card2:'#0D2015',line:'#1D3D2A',green:'#1F9D5C',bright:'#2BD07A',light:'#7EF0A5',text:'#EEF5F0',muted:'#93AA9C',warn:'#FFB45B',paper:'#EEF5F0',ink:'#07130C'}
const cvs=(w,h)=>{let a=document.createElement('canvas');a.width=w;a.height=h;return a}
const frame=cvs(W,H),c=frame.getContext('2d',{alpha:false}),out=cvs(W,H),f=out.getContext('2d',{alpha:false})
const F="'Inter Tight'",M="'JetBrains Mono'"
await Promise.all([400,500,600,700,800].map(w=>document.fonts.load(w+' 40px '+F)).concat([400,600].map(w=>document.fonts.load(w+' 40px '+M)),document.fonts.load("800 expanded 40px 'Archivo'")))

// ---------- drawing helpers
function T2(k,str,x,y,size,wt=600,col=C.text,align='left',ls=-.02,font=F){
 k.save();k.fillStyle=col;k.textAlign=align;k.font=wt+' '+size+'px '+font;k.letterSpacing=(ls*size)+'px';k.wordSpacing=(font===F?.05*size:0)+'px';k.textBaseline='alphabetic'
 k.fillText(str,x+(align==='right'?ls*size:align==='center'?ls*size/2:0),y);const w=k.measureText(str).width;k.restore();return w
}
function tw(str,size,wt,ls=-.02,font=F){c.save();c.font=wt+' '+size+'px '+font;c.letterSpacing=(ls*size)+'px';c.wordSpacing=(font===F?.05*size:0)+'px';const w=c.measureText(str).width;c.restore();return w}
function wordmark(k,str,x,y,size,col){k.save();k.font="800 expanded "+size+"px 'Archivo'";k.letterSpacing=(-.02*size)+'px';k.fillStyle=col;k.fillText(str,x,y);const w=k.measureText(str).width;k.restore();return w}
const circ=(k,x,y,r,col)=>{if(r<=0)return;k.fillStyle=col;k.beginPath();k.arc(x,y,r,0,TAU);k.fill()}
const box=(k,x,y,w,h,r,col)=>{if(w<=0||h<=0)return;k.fillStyle=col;k.beginPath();k.roundRect(x,y,w,h,min(r,w/2,h/2));k.fill()}
const frameBox=(k,x,y,w,h,r,col,lw=1.5)=>{k.strokeStyle=col;k.lineWidth=lw;k.beginPath();k.roundRect(x,y,w,h,r);k.stroke()}
const line=(x,y,X,Y,w,col)=>{c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=w;c.lineCap='round';c.strokeStyle=col;c.stroke()}
const grad=(k,x,y,X,Y,...cols)=>{let g=k.createLinearGradient(x,y,X,Y);cols.forEach((l,i)=>g.addColorStop(i/(cols.length-1),l));return g}
function glow(k,x,y,w,h,col,a=1){
 k.save();k.translate(x,y);k.scale(w,h);k.globalAlpha*=a
 let g=k.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,col);g.addColorStop(.47,col+'70');g.addColorStop(1,col+'00');k.fillStyle=g;k.fillRect(-1,-1,2,2);k.restore()
}
function tick(k,x,y,r,a,col,w=.2){
 if(a<=0)return
 k.save();k.translate(x,y);k.scale(r,r);k.beginPath();k.lineWidth=w;k.lineCap='round';k.lineJoin='round';k.strokeStyle=col
 let h=cl(a*2.7),b=cl((a-.37)/.63);k.moveTo(-.43,.018);k.lineTo(-.43+.294*h,.018+.304*h);if(b>0)k.lineTo(-.136+b*.61,.322-.65*b);k.stroke();k.restore()
}
function burstRing(t,x,y,start,rad,col,w=7){
 let a=o(t,start,start+.5);if(a<=0||a>=1)return
 c.save();c.globalAlpha*=1-a
 for(let i=0;i<10;i++){let g=i*P/5,rr=rad*(.75+.84*a);line(x+rr*cos(g),y+rr*sin(g),x+(rr+rad*.47)*cos(g),y+(rr+rad*.47)*sin(g),w,col)}
 c.restore()
}
// Letters rise one after the other. x is the left edge, or the centre with align='center'.
function words(str,x,y,size,t,t0,step,col,align='left',wt=800,ls=-.04,out0=1e9){
 if(t<t0)return 0
 c.save();c.font=wt+' '+size+'px '+F;c.letterSpacing=ls*size+'px';c.wordSpacing=.07*size+'px';c.fillStyle=col
 const w=c.measureText(str).width,x0=align==='center'?x-w/2:x
 for(let j=0;j<str.length;j++){
  const h=t0+step*j,m=1-spring(t,h,h+.72),g=ease(t,out0+j*step*.35,out0+.42+j*step*.35)
  if(m>.998||g>=1)continue
  c.save();c.globalAlpha*=cl(1-m)*(1-g)
  c.translate(x0+c.measureText(str.slice(0,j)).width+size*.16*m,y+size*.7*m-size*.62*g);c.rotate(m*.22);c.fillText(str[j],0,0);c.restore()
 }
 c.restore();return w
}
function cursor(x,y,z,a=-.05,al=1){
 c.save();c.globalAlpha*=al;c.translate(x,y);c.rotate(a);c.scale(z,z)
 const p=new Path2D('M0 0 L7 98 Q8 103 13 99 L35 77 L57 119 L78 108 L54 66 L84 63 Q89 62 85 57 Z')
 c.shadowBlur=26*W/1920;c.shadowColor='#000000aa';c.shadowOffsetY=10*W/1920;c.strokeStyle='#07130C';c.lineWidth=10;c.lineJoin='round';c.stroke(p)
 c.shadowColor='transparent';c.fillStyle='#fff';c.fill(p);c.restore()
}
const blades=[...markSvg.matchAll(/ d="(.+?)"/g)].map(m=>new Path2D(m[1]))
function mark(k,x,y,h,col,show=1){ // x,y = centre
 k.save();k.translate(x,y);k.scale(h/48,h/48);k.fillStyle=col
 blades.forEach((p,i)=>{
  const a=typeof show==='number'?show:show(i);if(a<=0.001)return
  k.save();k.globalAlpha*=cl(a*1.6);k.rotate((1-a)*1.9);k.scale(mix(1.9,1,a),mix(1.9,1,a));k.translate(-32.73,-24);k.fill(p);k.restore()
 });k.restore()
}

// ---------- background
const gridTile=cvs(1920,1080);{const k=gridTile.getContext('2d');k.strokeStyle='rgba(126,240,165,.055)';k.lineWidth=1;for(let i=0;i<=1920;i+=60){k.beginPath();k.moveTo(i+.5,0);k.lineTo(i+.5,1080);k.stroke()}for(let i=0;i<=1080;i+=60){k.beginPath();k.moveTo(0,i+.5);k.lineTo(1920,i+.5);k.stroke()}}
function firBack(gx,gy,gw=900,gh=760,a=.42){c.fillStyle=C.fir;c.fillRect(0,0,1920,1080);glow(c,gx,gy,gw,gh,'#17834b',a);c.drawImage(gridTile,0,0)}
const grain=cvs(512,512);{const gc=grain.getContext('2d'),pix=gc.getImageData(0,0,512,512);for(let j=0;j<pix.data.length;j+=4){let v=rand()*255;pix.data.set([v,v,v,7],j)}gc.putImageData(pix,0,0)}

window.draw=(t,encode=true)=>{
 for(let i=0;i<N;i++){
  render(min(DUR-.001,max(0,t+.72*((i+.5)/N-.5)/60)))
  f.globalAlpha=1/(1+i);f.drawImage(frame,0,0)
 }
 f.globalAlpha=.4;f.fillStyle=f.createPattern(grain,'repeat');f.fillRect(0,0,W,H);f.globalAlpha=1
 if(!encode)return out
 return out.toDataURL('image/jpeg',.96).split(',')[1]
}

// ---------- 3D: product pages with a twisted vase
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
renderer.setSize(W,H)
const cam=new T.PerspectiveCamera(24,16/9,1,8000),sc=new T.Scene();cam.position.z=540/Math.tan(P/15)
const obj=(parent,g,m)=>{let a=new T.Mesh(g,m);parent.add(a);return a}
const vr=`varying vec2 tx;varying vec3 n,eye,p;
void main(){tx=uv;vec4 a=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*a;n=normalMatrix*normal;eye=-a.xyz;p=position;}`
const PW=480,PH=900,ZONE=[96,500]                       // page size and image zone (top, height)
const BTN={y:716,small:[34,236,56],big:[24,432,92]}     // add-to-cart button: x, width, height
const toneBg=[['#0b2f1e','#1c8a52','#8df2b0'],['#5b3410','#d98a34','#ffd9a0'],['#9fdcc0','#d5f6e4','#f6fffa']]
function pageArt(k,idx,b){
 const [name,colour,price]=brief.products[idx]
 k.clearRect(0,0,PW,PH);k.save();k.beginPath();k.roundRect(0,0,PW,PH,46);k.clip()
 k.fillStyle='#fbfdfb';k.fillRect(0,0,PW,PH)
 // header
 for(let i=0;i<3;i++)box(k,30,40+i*9,28,3.4,2,C.ink)
 T2(k,brief.store,PW/2,58,25,700,C.ink,'center',-.03)
 k.strokeStyle=C.ink;k.lineWidth=3.2;k.lineJoin='round';k.beginPath();k.roundRect(422,42,26,24,4);k.stroke();k.beginPath();k.arc(435,42,7.5,P,TAU);k.stroke()
 // image zone
 k.save();k.beginPath();k.rect(0,ZONE[0],PW,ZONE[1]);k.clip()
 k.fillStyle=grad(k,0,ZONE[0],PW,ZONE[0]+ZONE[1],...toneBg[idx]);k.fillRect(0,ZONE[0],PW,ZONE[1])
 k.strokeStyle=idx===2?'#1f9d5c2c':'#ffffff26';k.lineWidth=1.1
 for(let i=0;i<22;i++){k.beginPath();k.ellipse(250,360,120+13*i,100+9*i,-.36,0,TAU);k.stroke()}
 glow(k,240,556,170,40,'#03150c',.62);k.restore()
 // text
 T2(k,name,28,646,38,750,C.ink,'left',-.035);T2(k,price,PW-28,646,34,700,C.ink,'right',-.03)
 T2(k,colour,28,684,24,500,'#5c7265')
 const sw=['#1f9d5c','#e39a45','#bfeed6'];for(let i=0;i<3;i++){const X=PW-40-(2-i)*36;circ(k,X,676,11.5,sw[i]);if(i===idx){k.strokeStyle=C.ink;k.lineWidth=2.4;k.beginPath();k.arc(X,676,15.5,0,TAU);k.stroke()}}
 // add to cart: original is a small button, version B is full width and larger
 const [x0,w0,h0]=BTN.small,[x1,w1,h1]=BTN.big,bx=mix(x0,x1,b),bw=mix(w0,w1,b),bh=mix(h0,h1,b)
 box(k,bx,BTN.y,bw,bh,18,C.ink)
 const fs=mix(22.5,34,b);T2(k,brief.addToCart,bx+bw/2,BTN.y+bh/2+fs*.35,fs,650,'#fff','center',-.02)
 const ty=BTN.y+bh+30;[.92,.98,.6].forEach((q,i)=>box(k,28,ty+i*24,(PW-56)*q,9,5,'#dbe6df'))
 k.restore()
}
const SS=2.3
function vase(){
 const L=300,B=130,pt=[],uv=[],id=[],prof=v=>{ // v 0 bottom, 1 top
  const body=74+58*sin(P*pow(v,.82)*.98+.12);return mix(body,58+26*pow(max(0,v-.8)/.2,2),s(v,.62,.95))}
 for(let i=0;i<=L;i++)for(let j=0;j<=B;j++){
  const a=TAU*i/L,v=j/B,tw=a*11+v*5.4,rib=1+.085*sin(tw)*s(v,.02,.12)*(1-.55*s(v,.9,1)),r=prof(v)*rib
  pt.push(r*cos(a),(v-.5)*372,r*sin(a));uv.push(i/L,v);const m=i*(B+1)+j;if(i<L&&j<B)id.push(m,m+1,m+B+1,m+1,m+B+2,m+B+1)
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pt,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(id);g.computeVertexNormals();return g
}
const vaseGeo=vase()
const rgb=h=>new T.Vector3(...[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255))
const glaze=(a,b,tint)=>new T.ShaderMaterial({side:T.DoubleSide,vertexShader:vr,uniforms:{t:{value:0},A:{value:rgb(a)},B:{value:rgb(b)},K:{value:rgb(tint)}},fragmentShader:`
varying vec3 n,eye,p;varying vec2 tx;uniform float t;uniform vec3 A,B,K;
void main(){
 vec3 N=normalize(n),V=normalize(eye);if(dot(N,V)<0.)N=-N;vec3 R=reflect(-V,N);
 float a=R.x*.8+R.y*.62+.3*R.z+.12*sin(t*1.6+R.z*3.);
 vec3 col=mix(A,B,smoothstep(-.9,1.,a));
 vec3 spec=.5+.5*cos(vec3(.2,1.2,2.6)+R.z*3.1+2.*R.y+t*.7+p.y/88.);
 col+=K*spec*.34;
 col*=.62+.42*cos(5.2*a+.8*sin(R.z*4.));
 col+=vec3(.95,1.,.96)*(smoothstep(.52,.58,a)-smoothstep(.64,.84,a))*.95;
 col+=K*.55*smoothstep(.16,.0,abs(a+.32));
 col+=vec3(.8,1.,.88)*pow(1.-max(0.,dot(N,V)),3.)*.72;
 col*=.72+.32*smoothstep(-190.,170.,p.y);
 gl_FragColor=vec4(col,1.);
}`})
const glazes=[glaze('#0c3d27','#cfeedd','#5dffa6'),glaze('#5a2508','#ffe3b8','#ffb45b'),glaze('#0a3a25','#38c07c','#aaffd0')]
const pages=[0,1,2,3].map(i=>{ // 3 = version B, same product as page 0
 const idx=i===3?0:i,g=new T.Group();sc.add(g)
 const cv=cvs(PW*SS,PH*SS),k=cv.getContext('2d');k.scale(SS,SS);pageArt(k,idx,0)
 const tex=new T.CanvasTexture(cv);tex.anisotropy=8
 const m=new T.ShaderMaterial({transparent:true,uniforms:{im:{value:tex},tm:{value:0},al:{value:1}},vertexShader:vr,fragmentShader:`
 varying vec2 tx;uniform sampler2D im;uniform float tm,al;
 void main(){vec4 a=texture2D(im,tx);if(a.a<.02)discard;
 float fl=exp(-pow(abs(tx.x+tx.y*.62-1.65+.74*sin(tm*2.2)),2.)*54.);
 gl_FragColor=vec4((a.rgb/max(a.a,.001)*a.a+fl*.06*a.a)*al,a.a*al);}`})
 m.premultipliedAlpha=true;m.blending=5;m.blendSrc=201;m.blendDst=205; // CustomBlending, One, OneMinusSrcAlpha (the bundled three.js exports no constants)
 tex.premultiplyAlpha=true
 const card=obj(g,new T.PlaneGeometry(PW,PH),m)
 const hold=new T.Group();hold.position.set(0,PH/2-ZONE[0]-ZONE[1]/2-4,70);hold.scale.set(1,1,.42);g.add(hold)
 const art=obj(hold,vaseGeo,glazes[idx])
 const shade=obj(g,new T.PlaneGeometry(PW+300,PH+300),new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:vr,fragmentShader:`
 varying vec3 p;void main(){vec2 q=abs(p.xy)-vec2(${PW/2-46}.,${PH/2-46}.);float d=length(max(q,0.))+min(max(q.x,q.y),0.)-46.;
 gl_FragColor=vec4(0.,.02,.01,.42*exp(-max(0.,d)*.03)+.2*exp(-max(0.,d)*.12));}`}))
 shade.position.set(0,-22,-3)
 return {g,card,art,tex,k,b:0,idx}
})
function setButton(p,b){if(abs(p.b-b)<.0005)return;p.b=b;pageArt(p.k,p.idx,b);p.tex.needsUpdate=true}
// Page pose: screen centre x,y (design px), scale, rotation. Returns a mapper from page px to screen px.
function pose(i,x,y,z,rx,ry,rz,t,alpha=1,dz=0){
 const p=pages[i];p.g.visible=alpha>.003&&z>.002;if(!p.g.visible)return
 p.g.position.set(x-960,540-y,dz);p.g.scale.setScalar(z);p.g.rotation.set(rx,ry,rz);p.card.material.uniforms.tm.value=t+i
 p.card.material.uniforms.al.value=alpha;p.art.visible=alpha>.4
 p.art.rotation.set(.1+.07*sin(t*1.7+i),t*.62+i*1.3,.06*sin(t*1.3+i))
}
const onPage=(x,y,z,px,py)=>[x+(px-PW/2)*z,y+(py-PH/2)*z]
function flush(t){glazes.forEach(g=>g.uniforms.t.value=t);renderer.render(sc,cam);c.drawImage(renderer.domElement,0,0,1920,1080)}

// ---------- timeline
const S2=3.6,CLICK1=8.64,S3=9.12,GROW=11.52,PRESS=15.36,DOT=16.8,FILL0=17.52,WIN=21.12,ROLL=22.08,MORPH=22.7,BURST=24.96,END=26.88
function render(t){
 c.setTransform(W/1920,0,0,W/1920,0,0);c.globalAlpha=1
 if(t<DOT)store(t)
 if(t>PRESS+.06&&t<BURST+.75)visitors(t)
 if(t>BURST-.02&&t<END+1.15)keep(t)
 if(t>END)finale(t)
}

// ---------- scenes 1 to 3: the store, what converts, the new test
// Page positions in each scene
const P2={x:330,y:600,z:.86},P3={a:{x:292,y:640,z:.735},b:{x:738,y:640,z:.735}}
function store(t){
 const go2=ease(t,2.95,4.15),go3=ease(t,S3-.06,S3+.78)
 firBack(mix(mix(1500,1240,go2),1300,go3),mix(560,600,go2),980,800,.44)
 // --- opening headline
 if(t<4.2){
  const off=ease(t,3,3.75)
  c.save();c.translate(-1100*off,0);c.globalAlpha=1-s(t,3.15,3.7)
  words(brief.hook[0],108,520,138,t,.36,.028,C.text)
  const w1=words(brief.hook[1],108,668,138,t,.72,.028,C.text),cut=tw(brief.hook[1].split(' ')[0]+' ',138,800,-.04),m=o(t,1.44,2.06)
  if(m>0&&w1){ // underline under the visitors
   c.lineCap='round';c.strokeStyle=C.bright;c.lineWidth=13;c.setLineDash([700*m,900]);c.beginPath();c.moveTo(108+cut,714);c.bezierCurveTo(108+cut+180,698,108+cut+360,696,108+w1-84,708);c.stroke()
   const n=o(t,1.66,2.28);c.lineWidth=8;c.setLineDash([400*n,600]);c.beginPath();c.moveTo(108+w1-130,722);c.quadraticCurveTo(108+cut+280,730,108+cut+130,744);c.stroke();c.setLineDash([])
  }
  c.save();c.globalAlpha*=s(t,1.7,2.3);T2(c,brief.audience,114,900,38,500,C.muted);c.restore()
  c.restore()
 }
 // --- headline of scene 2 and 3
 words(brief.see,640,182,92,t,3.72,.018,C.text,'left',800,-.04,S3-.22)
 words(brief.test,640,182,92,t,S3+.24,.016,C.text,'left',800,-.04,PRESS+.02)
 c.save();c.globalAlpha=s(t,.95,1.35)*(1-s(t,PRESS+.02,PRESS+.3));mark(c,148,140,56,C.bright);wordmark(c,'Solen',206,159,54,C.text);c.restore()

 if(t<S3+.9)panelSee(t,1-go3)
 if(t>S3+.1)panelTest(t)

 // --- product pages
 const enter=ease(t,-.16,1.2),fan=spring(t,.96,1.95)*(1-ease(t,2.5,3.3))
 const z0=mix(3.9,.98,enter),x0=mix(960,1500,enter),y0=mix(540+(PH/2-ZONE[0]-ZONE[1]/2)*z0-40*(1-enter)*0,560,enter)
 const calm=1-go2
 for(const j of [2,1]){
  const sig=j===1?1:-1
  pose(j,x0+sig*(j===1?232:214)*fan-600*go2,y0+26*fan,z0*.84,.05*sin(t*2),.16*sig*fan,-sig*.13*fan,t,fan>.004&&t<3.4?1:0,-150-40*j)
 }
 const x1=mix(x0,P2.x,go2),y1=mix(y0,P2.y,go2),z1=mix(z0,P2.z,go2)
 const x=mix(x1,P3.a.x,go3),y=mix(y1,P3.a.y,go3),z=mix(z1,P3.a.z,go3)
 const gone=ease(t,PRESS+.1,PRESS+.8),dy=-0*gone
 pose(0,x,y+dy,z*(1-.1*gone),(.06+.05*sin(1.9*t))*calm*(1-0),(.16*sin(1.8*t+.6)-.1)*calm+.05*sin(t*1.1)*(1-calm),.34*(1-enter)+(.03+.02*sin(2*t))*calm,t,1)
 const split=spring(t,S3+.36,S3+1.3),xb=mix(P3.a.x,P3.b.x,split)
 setButton(pages[3],t<GROW-.05?0:spring(t,GROW,GROW+.8))
 pose(3,xb,P3.b.y,P3.b.z*(1-.1*gone),0,.05*sin(t*1.1+1)*cl(split),0,t,split>.01?1:0,mix(-260,-6,s(split,.55,1)))
 flush(t)

 // --- the leak on the page: visitors who leave without adding to cart
 const [bx,by]=onPage(x1,y1,z1,BTN.small[0]+BTN.small[1]/2,BTN.y+BTN.small[2]/2)
 const leakA=s(t,6.2,6.5)*(1-s(t,S3-.1,S3+.15))
 if(leakA>0){
  c.save();c.globalAlpha=leakA
  const w=BTN.small[1]*z1+22,h=BTN.small[2]*z1+22,pu=.5+.5*sin(t*6.5)
  frameBox(c,bx-w/2-4*pu,by-h/2-4*pu,w+8*pu,h+8*pu,24,C.warn,4)
  for(const d of drops){const q=((t-6.24)*d.v+d.p)%1;if(t-6.24<d.p*.8)continue
   circ(c,bx+d.x*w*.5+d.x*95*q,by+h*.4+330*q*q+26*q,7.5*(1-q*.55)*d.r,C.warn)}
  c.restore()
 }
 // --- labels of the two versions
 const la=s(t,S3+.7,S3+1.1)*(1-s(t,PRESS+.02,PRESS+.25))
 if(la>0){
  c.save();c.globalAlpha=la
  tag(P3.a.x,P3.a.y-PH/2*P3.a.z-44,brief.original,C.card2,C.text,C.line)
  tag(P3.b.x,P3.b.y-PH/2*P3.b.z-44,brief.variant,C.bright,C.ink)
  c.restore()
  const [gx,gy]=onPage(P3.b.x,P3.b.y,P3.b.z,PW/2,BTN.y+BTN.big[2]/2),gA=s(t,GROW,GROW+.3)*(1-s(t,PRESS,PRESS+.2)),gw=432*P3.b.z+20,gh=92*P3.b.z+20
  if(gA>0){c.save();c.globalAlpha=gA*(.75+.25*sin(t*5));frameBox(c,gx-gw/2,gy-gh/2,gw,gh,24,C.bright,4.5);c.restore()}
 }
 // --- pointer
 const c1=o(t,7.55,8.42),v1=c1*(1-s(t,8.86,9.06)),hit1=s(t,CLICK1-.08,CLICK1)-s(t,CLICK1+.02,CLICK1+.18)
 if(v1>.01){const [X,Y]=seeCta;cursor(X+60+560*(1-c1),Y+16+300*(1-c1),.62-.09*hit1,-.05,cl(v1*1.6))}
 const c2=o(t,14.1,15.12),v2=c2*(1-s(t,PRESS+.1,PRESS+.24)),hit2=s(t,PRESS-.1,PRESS)-s(t,PRESS+.02,PRESS+.18)
 if(v2>.01)cursor(LB.x+120+380*(1-c2),LB.y+18+240*(1-c2),.62-.09*hit2,-.05,cl(v2*1.6))
 // --- fictional data notice
 c.save();c.globalAlpha=s(t,4.3,4.8)*(1-s(t,PRESS,PRESS+.25));T2(c,brief.disclaimer,1812,1040,28,500,C.muted,'right');c.restore()
}
const drops=Array.from({length:26},(_,i)=>({p:rand(),x:rand()*2-1,v:.5+rand()*.38,r:.7+rand()*.6}))
function tag(x,y,str,bg,fg,border){const w=tw(str,32,700)+52;box(c,x-w/2,y-29,w,58,29,bg);if(border)frameBox(c,x-w/2,y-29,w,58,29,border,2);T2(c,str,x,y+11,32,700,fg,'center')}

// Panel "what converts": one row per step, the two segments one above the other
const seeCta=[1500,872]
const pct=x=>(x*100).toFixed(1).replace('.',brief.decimal)+brief.percent
const keys=['product','cart','checkout','order']
function panelSee(t,keepOn){
 const op=ease(t,3.42,4.3);if(op<=0||keepOn<=.002)return
 const X=640,Y=262,w=1172*op,h=690
 c.save();c.globalAlpha=cl(op*2)*keepOn;c.translate((1-keepOn)*340,0)
 box(c,X,Y,w,h,40,C.card);frameBox(c,X,Y,w,h,40,C.line,2)
 c.beginPath();c.roundRect(X,Y,w,h,40);c.clip()
 const a0=s(t,3.95,4.4);c.globalAlpha*=a0
 T2(c,brief.panelSee,X+52,Y+82,42,750,C.text,'left',-.03)
 let lx=X+1172-52;const lw=(str,col)=>{const m=tw(str,30,600);T2(c,str,lx,Y+79,30,600,C.muted,'right');circ(c,lx-m-22,Y+69,9,col);lx-=m+66}
 lw(brief.mobile,C.bright);lw(brief.desktop,'#c9d8cf')
 line(X+52,Y+118,X+1120,Y+118,1.6,C.line)
 const hot=s(t,6.2,6.55)
 for(let i=0;i<4;i++){
  const y=Y+i*103+182,t0=4.32+i*.24,dim=i===1?1:1-.68*hot
  const k=keys[i],D=data.rates.desktop[k],Mo=data.rates.mobile[k],top=max(D,Mo),full=520,bx=X+440
  c.save();c.globalAlpha*=dim*s(t,t0-.15,t0+.15)
  T2(c,brief.steps[i],X+52,y+16,34,600,C.text)
  const g1=o(t,t0,t0+.7),g2=o(t,t0+.12,t0+.85),col=i===1?mixCol(C.bright,C.warn,hot):C.bright
  box(c,bx,y-29,full,27,9,'#0d1e14');box(c,bx,y+7,full,27,9,'#0d1e14')
  box(c,bx,y-29,full*D/top*g1,27,9,'#c9d8cf');box(c,bx,y+7,full*Mo/top*g2,27,9,col)
  T2(c,pct(D*g1),X+1120,y-6,29,600,C.muted,'right',-.03,M);T2(c,pct(Mo*g2),X+1120,y+31,29,600,i===1&&hot>.5?C.warn:C.text,'right',-.03,M)
  if(i===1&&hot>0){ // the gap
   const x1=bx+full*Mo/top+10,x2=bx+full*D/top-3;c.setLineDash([9,9]);c.globalAlpha*=hot;frameBox(c,x1,y+8,(x2-x1)*o(t,6.24,6.8),25,8,C.warn,2.4);c.setLineDash([])
  }
  c.restore()
 }
 // leak card
 const la=spring(t,6.96,7.66)
 if(la>0){
  c.save();c.globalAlpha*=cl(la);c.translate(0,46*(1-la));const y=Y+566
  box(c,X+36,y,1100,92,24,C.card2);frameBox(c,X+36,y,1100,92,24,'#5b4a2c',2)
  circ(c,X+82,y+46,11,C.warn);T2(c,brief.mobile+brief.colon+brief.leak.toLowerCase(),X+110,y+58,35,650,C.text)
  const hit=s(t,CLICK1-.08,CLICK1)-s(t,CLICK1+.02,CLICK1+.2),str=brief.testCta,bw=tw(str,31,700)+60
  c.save();c.translate(X+1136-18-bw/2,y+46);c.scale(1-.06*hit,1-.06*hit);box(c,-bw/2,-32,bw,64,20,C.bright);T2(c,str,0,11,31,700,C.ink,'center');c.restore()
  c.restore()
 }
 c.restore()
}
function mixCol(a,b,t){const h=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),A=h(a),B=h(b);return 'rgb('+A.map((v,i)=>Math.round(mix(v,B[i],t))).join(',')+')'}

// Panel "new test"
const PT={x:1030,y:262,w:782,h:690},LB={x:PT.x+PT.w/2,y:PT.y+PT.h-76,w:PT.w-88,h:92}
function panelTest(t){
 const op=ease(t,S3+.14,S3+.92),off=s(t,PRESS+.08,PRESS+.36);if(op<=0)return
 const {x,y,w,h}=PT
 c.save();c.globalAlpha=cl(op*1.6)*(1-off);c.translate(420*(1-op),0)
 box(c,x,y,w,h,40,C.card);frameBox(c,x,y,w,h,40,C.line,2)
 T2(c,brief.panelTest,x+46,y+78,42,750,C.text,'left',-.03);line(x+46,y+108,x+w-46,y+108,1.6,C.line)
 brief.fields.forEach(([k,v],i)=>{
  const t0=i===3?GROW-.06:10.08+i*.36,a=spring(t,t0,t0+.6),yy=y+158+i*56;if(a<=0)return
  c.save();c.globalAlpha*=cl(a);c.translate(34*(1-a),0);T2(c,k,x+46,yy,31,500,C.muted)
  if(i===3||i===1){const m=tw(v,31,700)+34;box(c,x+w-46-m,yy-35,m,48,14,i===3?'#0f3a24':'#0f2a1c');T2(c,v,x+w-46-17,yy,31,700,i===3?C.light:C.text,'right')}
  else T2(c,v,x+w-46,yy,31,650,C.text,'right')
  c.restore()
 })
 line(x+46,y+360,x+w-46,y+360,1.6,C.line)
 brief.guards.forEach((g,i)=>{
  const t0=12.48+i*.48,a=spring(t,t0,t0+.6),yy=y+414+i*56;if(a<=0)return
  c.save();c.globalAlpha*=cl(a);circ(c,x+64,yy-10,19*cl(a),C.green);tick(c,x+64,yy-9,22,o(t,t0+.08,t0+.45),'#fff',.17);T2(c,g,x+100,yy,30.5,550,C.text);c.restore()
 })
 c.restore()
 // the launch button leaves the panel and becomes the first visitor (drawn in visitors())
 if(t<=PRESS+.06){const a=op,hit=s(t,PRESS-.1,PRESS)-s(t,PRESS+.02,PRESS+.18);c.save();c.globalAlpha=cl(a*1.6);c.translate(LB.x+420*(1-op),LB.y);c.scale(1-.05*hit,1-.05*hit);launchButton(0);c.restore()}
}
function launchButton(q){
 const w=mix(LB.w,260,q),h=mix(LB.h,260,q);box(c,-w/2,-h/2,w,h,mix(26,130,q),C.bright)
 c.save();c.globalAlpha*=1-s(q,0,.35);T2(c,brief.launch,0,15,42,750,C.ink,'center');c.restore()
}

// ---------- scene 4: visitors arrive, the proof builds up, the winner ships
const SP=17,SL=.364,NV=data.test.visitors,BL=[{x:420,y:604},{x:1500,y:604}]
const dots=[0,1].map(b=>{
 const all=[];for(let r=0;r<30;r++)for(let q=0;q<30;q++){const x=(q-14.5)*SP+(14.5-r)*SP*SL,y=(r-14.5)*SP;all.push({x:BL[b].x+x,y:BL[b].y+y,d:hypot(x,y*1.12)+rand()*74})}
 all.sort((m,n)=>m.d-n.d);if(b===1){all[0].d=0}
 const flags=b?data.test.b:data.test.a;all.forEach((d,i)=>{d.on=flags[i]==='1';d.i=i;d.far=0});return all
})
if(!dots[1][0].on){const j=dots[1].findIndex(d=>d.on);[dots[1][0].on,dots[1][j].on]=[true,false]} // the first visitor on screen has its tick
const first=dots[1][0];for(const g of dots)for(const d of g)d.far=hypot(d.x-first.x,d.y-first.y)
// holdback: about 5% of the visitors keep the original (app default)
{let all=dots.flat(),k=0;while(k<round5(all.length)){const d=all[floor(rand()*all.length)];if(!d.hold&&d!==first){d.hold=true;k++}}}
function round5(n){return Math.round(n*.05)}
// Targets inside the Solen mark, matched left to right so that the crowd flows without crossing itself
{const all=dots.flat(),k=c,Z=600/48,pts=[];let g=12.6
 do{pts.length=0;for(let y=-300,row=0;y<=300;y+=g*.866,row++)for(let x=-430+(row%2)*g/2;x<=430;x+=g)if(blades.some(p=>{k.save();k.setTransform(1,0,0,1,0,0);const hit=k.isPointInPath(p,x/Z+32.73,y/Z+24);k.restore();return hit}))pts.push([x,y]);g-=.015}while(pts.length<all.length)
 for(let i=pts.length-1;i>0;i--){const j=floor(rand()*(i+1));[pts[i],pts[j]]=[pts[j],pts[i]]}
 pts.length=all.length;const by=(a,b)=>a[0]-b[0]||a[1]-b[1];pts.sort(by)
 const src=all.slice().sort((a,b)=>a.x-b.x||a.y-b.y);src.forEach((d,i)=>{d.tx=960+pts[i][0];d.ty=600+pts[i][1];d.w=rand()})}
function morph(d,t){
 if(t<MORPH)return [d.x,d.y,1]
 const q=ease(t,MORPH+d.w*.16,MORPH+.94+d.w*.2),b=sin(P*q)*(26+60*d.w),pull=ease(t,BURST-.3,BURST+.1)
 const x=mix(d.x,d.tx,q)+b*.35,y=mix(d.y,d.ty,q)-b*(d.y<604?1:-1),f=1-.1*pull
 return [960+(x-960)*f,600+(y-600)*f,mix(1,.72,q)]
}
const FILL1=WIN-.06
const progress=t=>{const x=u(t,FILL0,FILL1);return .5*x+.5*x*x*(3-2*x)}
function visitors(t){
 const zoom=ease(t,DOT-.18,DOT+1.12),radi=ease(t,PRESS+.1,PRESS+.74),n=progress(t)*NV
 // ripple
 const X=mix(LB.x,960,radi),Y=mix(LB.y,540,radi)
 if(t<DOT){for(let i=0;i<3;i++){const r=(1520-i*150)*ease(t,PRESS+.12+i*.04,PRESS+.86+i*.03);circ(c,X,Y,r,['#d6ffe4',C.light,C.green][i])}}
 const deep=s(t,DOT-.1,DOT+.72)
 if(t>=DOT-.12){c.save();if(t<DOT)c.globalAlpha=1;c.fillStyle=C.green;c.fillRect(0,0,1920,1080);c.globalAlpha=deep;firBack(mix(960,1500,s(t,WIN,WIN+.6)),600,1000,760,.4);c.restore()}
 const K=mix(130/7.4,1,1-(1-zoom)**1.0),cx=mix(960,first.x,zoom),cy=mix(540,first.y,zoom)
 const roll=t-ROLL,win=s(t,WIN,WIN+.5),dimA=1-.55*win*(1-s(t,ROLL,ROLL+.5))
 // dots
 if(t>DOT-.12){
  c.save();c.translate(cx,cy);c.scale(K,K);c.rotate(-.5*(1-zoom)*zoom*2);c.translate(-first.x,-first.y)
  const vis=s(t,DOT+.12,DOT+.7)
  if(vis>0){
   const dimW=mixCol('#ffffff','#4d5a52',1-dimA<=0?0:(1-dimA)/.55),dimG=mixCol('#47584e','#1b2820',(1-dimA)/.55)
   const sets={};const add=(col,d,r)=>{const m=morph(d,t);(sets[col]??=[]).push([m[0],m[1],r*m[2]])}
   for(let b=0;b<2;b++)for(const d of dots[b]){
    if(d===first)continue
    const a=n-d.i,rolled=roll>0?cl((roll*1750-d.far)/130):0
    if(a<=0&&rolled<=0){add('#10261a',d,3.2);continue}
    const g=cl(a*.12),pop=1+.7*sin(P*cl(a*.03))*(a<34?1:0)
    let col=d.on?(b?C.light:dimW):(b?'#1c6a42':dimG),r=(d.on?7.4:5.6)*g*pop
    if(rolled>0){const keep=d.hold;col=rolled>.5?(keep?'#ffffff':C.bright):col;r=mix(r,keep?7.2:6.9,rolled)*(1+.75*sin(P*rolled))}
    add(col,d,r)
   }
   for(const col in sets){c.globalAlpha=vis;c.fillStyle=col;c.beginPath();for(const [x,y,r] of sets[col]){c.moveTo(x+r,y);c.arc(x,y,r,0,TAU)}c.fill()}
  }
  c.restore()
 }
 // the button turning into the first visitor
 c.save();c.translate(t<DOT-.12?X:cx,t<DOT-.12?Y:cy)
 if(t<DOT-.12){const q=radi;launchButton(q)}else{const m=morph(first,t);circ(c,m[0]-first.x,m[1]-first.y,max(7.4*m[2],7.4*K*m[2]),t>ROLL?C.bright:mixCol(C.bright,C.light,cl(zoom*2)))}
 const R=t<DOT-.12?130:7.4*K;if(R>14)tick(c,0,0,R,o(t,PRESS+.72,PRESS+1.12),C.ink,.17)
 c.restore()
 if(t<DOT+.4)burstRing(t,960,540,PRESS+.82,190,'#eafff2',8)

 // --- texts
 const tx=s(t,DOT+.55,DOT+1),bye=1-s(t,BURST-.02,BURST+.2)
 if(tx<=0)return
 c.save();c.globalAlpha=bye
 words(brief.proof,960,160,100,t,DOT+.42,.018,C.text,'center',800,-.04,ROLL-.44)
 words(brief.ship,960,160,100,t,ROLL+.12,.022,C.text,'center')
 c.save();c.globalAlpha*=tx*(1-s(t,ROLL-.1,ROLL+.12));T2(c,brief.proofRule,960,222,36,500,C.muted,'center');c.restore()
 c.save();c.globalAlpha*=s(t,ROLL+.42,ROLL+.8);T2(c,brief.holdback,960,222,36,500,C.muted,'center');c.restore()
 // arm labels and counts
 const nn=floor(n+.001),lab=tx*(1-s(t,ROLL-.05,ROLL+.2))
 if(lab>0)for(const b of [0,1]){
  c.save();c.globalAlpha*=lab*(b?1:1-.5*win);const y=BL[b].y+SP*15+62
  T2(c,b?brief.variant:brief.original,BL[b].x-92,y-SP*0,40,750,b?C.light:C.text,'center',-.03)
  T2(c,nn+' '+brief.visitors,BL[b].x-92,y+46,30,500,C.muted,'center',-.03,M);c.restore()
 }
 // day counter and proof gauge
 const mid=tx*(1-s(t,ROLL-.08,ROLL+.16))
 if(mid>0){
  c.save();c.globalAlpha*=mid;const day=1+progress(t)*(data.test.days-1)
  T2(c,brief.day,960,452,46,600,C.muted,'center');odometer(day,960,640,216)
  const gw=300,gx=960-gw/2,gy=742,j=min(data.test.proof.length-1,max(0,n/10-1)),lo=floor(j),e=t>=WIN-.05?1:mix(data.test.proof[lo],data.test.proof[min(lo+1,data.test.proof.length-1)],j-lo)*(n>=1?1:0),full=e>=.999
  T2(c,brief.gauge,960,gy-22,32,600,full?C.light:C.text,'center')
  box(c,gx,gy,gw,24,12,'#12281b');box(c,gx,gy,max(24,gw*e),24,12,full?C.light:C.bright)
  frameBox(c,gx,gy,gw,24,12,full?C.light:'#2c5a3f',2);c.restore()
 }
 // winner
 const wi=spring(t,WIN,WIN+.62)*(1-s(t,ROLL-.02,ROLL+.2))
 if(wi>.01){
  c.save();c.globalAlpha*=cl(wi);c.translate(BL[1].x,BL[1].y);c.scale(mix(1.5,1,wi),mix(1.5,1,wi));c.rotate(-.05)
  const w=tw(brief.winner,72,800,-.04)+176;c.shadowColor='#000000aa';c.shadowBlur=60*W/1920;box(c,-w/2,-64,w,128,64,C.bright);c.shadowColor='transparent'
  circ(c,-w/2+66,0,36,C.ink);tick(c,-w/2+66,1,42,o(t,WIN+.12,WIN+.5),C.bright,.17);T2(c,brief.winner,-w/2+122,25,72,800,C.ink,'left',-.04);c.restore()
 }
 burstRing(t,BL[1].x,BL[1].y,WIN+.02,260,C.light,9)
 // legend
 c.save();c.globalAlpha*=tx
 let x=108;T2(c,brief.legend,x,1040,28,500,C.muted);x+=tw(brief.legend,28,500)+34
 if(lab>0){c.globalAlpha*=lab;circ(c,x+6,1031,8,'#fff');circ(c,x+28,1031,8,C.light);T2(c,brief.legendOn,x+48,1040,28,500,C.muted)}
 const ho=s(t,ROLL+.5,ROLL+.9);if(ho>0){c.globalAlpha=bye*ho;circ(c,x+6,1031,8,'#fff');T2(c,brief.legendHold,x+26,1040,28,500,C.muted)}
 c.restore()
 c.save();c.globalAlpha*=tx;T2(c,brief.disclaimer,1812,1040,28,500,C.muted,'right');c.restore()
 c.restore()
}
function odometer(v,x,y,size){
 const w=size*.6,one=v%10,f1=s(one-floor(one),.72,1),tens=floor(v/10),fT=floor(one)===9?f1:0
 c.save();c.beginPath();c.rect(x-w*1.3,y-size*.755,w*2.6,size*.775);c.clip()
 const two=v>=10?1:fT,ox=w*.5*two
 const dig=(d,dx,dy,a=1)=>{c.save();c.globalAlpha*=a;T2(c,String(d),x+dx,y+dy,size,800,C.text,'center',0);c.restore()}
 dig(floor(one),ox,-size*1.05*f1);dig((floor(one)+1)%10,ox,size*1.05*(1-f1))
 if(two>0)dig(max(1,tens),-ox-(1-two)*w*.4,size*1.05*(1-two),two)
 c.restore()
}

// ---------- scene 5: keep what wins. Paper pages bend through the frame.
const stubs=new T.Scene()
const paperArt=[3,1,2].map(i=>{ // snapshots of the real 3D pages, winning button on
 pages.forEach((p,j)=>{p.g.visible=false;p.g.children[2].visible=false});setButton(pages[i],1)
 pose(i,960,540,1,0,0,0,1.15+i);glazes.forEach(g=>g.uniforms.t.value=1+i*.7);renderer.render(sc,cam)
 const cv=cvs(PW*1.5,PH*1.5),z=W/1920;cv.getContext('2d').drawImage(renderer.domElement,(960-PW/2)*z,(540-PH/2)*z,PW*z,PH*z,0,0,cv.width,cv.height)
 setButton(pages[i],0);const tex=new T.CanvasTexture(cv);tex.anisotropy=8;tex.premultiplyAlpha=true;return tex})
pages.forEach(p=>p.g.children[2].visible=true)
const stubdata=[[190,190,-.42,.52,0],[640,60,.2,.36,2],[1330,96,.34,.42,1],[1760,250,.55,.56,0],[1700,900,-.34,.5,1],[1180,1010,-.4,.4,0],[610,1000,.42,.46,2],[140,860,.6,.54,1],[-10,520,-.5,.36,2],[1900,560,-.22,.38,2]]
const sheets=stubdata.map(([, , , ,q])=>{const m=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,uniforms:{map:{value:paperArt[q]},tm:{value:0}},
 vertexShader:`varying vec2 tx;varying float br;uniform float tm;void main(){vec3 p=position;float a=sin(tm)*.9*p.y/300.;float ph=p.y/260.*2.1+tm;p.z+=58.*cos(ph)+a*p.x*.4;p.x+=16.*sin(.6*ph)+cos(tm)*p.y*.04;br=.9+.12*cos(ph-.8)+.06*sin(tm+uv.x*1.4);tx=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
 fragmentShader:`uniform sampler2D map;varying vec2 tx;varying float br;void main(){vec4 a=texture2D(map,tx);if(a.a<.5)discard;gl_FragColor=vec4(min(vec3(1.),a.rgb/a.a*br+vec3(.1)*smoothstep(.98,1.08,br)),1.);}`})
 return obj(stubs,new T.PlaneGeometry(PW,PH,12,54),m)})
const confetti=[C.green,C.bright,C.light,C.ink,C.warn,'#0f5a38']
const bits=Array.from({length:150},(_,j)=>{const a=j*2.399;return [cos(a)*(600+rand()*800),sin(a)*(400+rand()*560),9+rand()*24,3+rand()*5,rand(),rand()]})
function keep(t){
 const T0=BURST,a=ease(t,T0,T0+.58)
 if(t<T0+.62){
  c.save();c.translate(960,mix(600,540,a));c.rotate(-.35*(1-a))
  for(const j of [2,1,0]){const r=ease(t,T0+.02-.014*j,T0+.6-.04*j);if(r>.001)box(c,-1300*r,-800*r,2600*r,1600*r,780*r,[C.paper,C.light,C.bright][j])}
  c.restore()
 }else{c.fillStyle=C.paper;c.fillRect(0,0,1920,1080)}
 if(t<T0+.2)return
 const d=t-T0-.2,push=1-o(t,T0+.28,T0+1.1),b=1+.3*push+.018*(t-T0)
 for(const [i,[x,y,size,speed,z,dir]] of bits.entries()){
  const r=o(d,z*.2,z*.2+.74),tr=1+.12*d*dir;if(!r)continue
  const X=960+x*r*tr+sin(d*2.4+z*10)*d*40,Y=540+y*r*tr-150*d+74*d*d;if(X<-30||X>1950||Y<-30||Y>1110)continue
  if(abs(X-960)<800&&abs(Y-540)<250&&d>.5)continue
  c.save();c.translate(X,Y);c.rotate(d*speed+i);c.scale(r,r*cos(d*speed+z*6));const col=confetti[i%6]
  if(i%7===0)mark(c,0,0,size*1.5,col);else if(i%5===0)circ(c,0,0,size*.42,col);else box(c,-size*.5,-size*.2,size,size*.4,2,col);c.restore()
 }
 for(const [i,[x,y,q,k]] of stubdata.entries()){
  const m=sheets[i],j=d-.04*(i%4),r=o(j,0,.9);m.visible=j>0
  m.rotation.set((1-r)*2.1+.3*cos(i+j*2.1),.42*sin(i*1.2+2.2*j)+(1-r)*3.2,q+(.16*sin(2.2*j+i)-.08*j)+(1-r)*i*.4)
  m.position.set((x-960)*r*(1+.05*j)+40*sin(i+j*2)*j,(540-y)*r*(1+.05*j)+j*90-46*j*j,(1-r)*400);m.scale.setScalar(max(.0001,k*(.94+.06*cos(j+i))*r));m.material.uniforms.tm.value=t*2.6+1.14*i
 }
 renderer.render(stubs,cam);c.drawImage(renderer.domElement,0,0,1920,1080)
 c.save();c.translate(960,540);c.scale(b,b);c.rotate(-.02*push)
 words(brief.keep[0],0,-14,206,t,T0+.24,.03,C.ink,'center',800,-.05);words(brief.keep[1],0,176,206,t,T0+.42,.026,C.ink,'center',800,-.05);c.restore()
}

// ---------- scene 6: signature
function finale(t){
 const T0=END,tilt=700 // bands lean like the logo
 if(t<T0+1.1){
  for(const i of [3,2,1,0]){const q=ease(t,T0+.02+(3-i)*.075,T0+.86+(3-i)*.075),x=2700-3500*q
   c.beginPath();c.moveTo(x+tilt*.56,-10);c.lineTo(4400,-10);c.lineTo(4400,1090);c.lineTo(x-tilt*.0,1090);c.closePath();c.fillStyle=[C.green,C.bright,C.light,C.ink][3-i]
   c.fillStyle=i===0?grad(c,0,0,1920,1080,'#07301d','#1c8450','#29c672'):[0,C.green,C.light,C.ink][i];c.fill()}
 }else{c.fillStyle=grad(c,0,0,1920,1080,'#07301d','#1c8450','#29c672');c.fillRect(0,0,1920,1080)}
 const settle=ease(t,T0+.5,T0+1.5),z=1.12-.12*settle+.006*sin(t-T0),sh=t-T0-.62
 c.save();c.translate(960,470);c.scale(z,z)
 const hh=196,ws=196,wW=(()=>{c.save();c.font="800 expanded "+ws+"px 'Archivo'";c.letterSpacing=(-.02*ws)+'px';const w=c.measureText('Solen').width;c.restore();return w})()
 const mw=hh*65.47/48,gap=52,total=mw+gap+wW,x0=-total/2
 mark(c,x0+mw/2,0,hh,'#fff',i=>spring(t,T0+.66+i*.085,T0+1.42+i*.085))
 c.save();c.font="800 expanded "+ws+"px 'Archivo'";c.letterSpacing=(-.02*ws)+'px';c.fillStyle='#fff'
 for(let j=0;j<5;j++){const h=T0+.92+j*.06,m=1-spring(t,h,h+.72);if(m>.998)continue;c.save();c.globalAlpha=cl(1-m);c.fillText('Solen'[j],x0+mw+gap+c.measureText('Solen'.slice(0,j)).width,70+150*m);c.restore()}
 c.restore();c.restore()
 c.save();c.globalAlpha=s(t,T0+1.5,T0+1.95);T2(c,brief.tagline,960,690+20*(1-o(t,T0+1.5,T0+2.1)),54,600,'#fff','center',-.025);c.restore()
 c.save();c.globalAlpha=s(t,T0+1.9,T0+2.2);const w=tw(brief.url,40,700)+72,y=794+24*(1-spring(t,T0+1.9,T0+2.5));box(c,960-w/2,y-42,w,76,38,'#fff');T2(c,brief.url,960,y+10,40,700,C.ink,'center');c.restore()
 c.save();c.globalAlpha=.78*s(t,T0+2.1,T0+2.5);T2(c,brief.disclaimer,960,1030,28,500,'#eafff2','center');c.restore()
}
