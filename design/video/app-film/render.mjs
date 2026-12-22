// Render the film with Playwright's Chromium and FFmpeg.
// Stills: node render.mjs film.html stills outdir 1280 2 0,1.5,3
// Film:   node render.mjs film.html film out.mp4 1920 60 4 [workers]
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {mkdirSync,writeFileSync,existsSync,rmSync} from 'node:fs'
import {pathToFileURL,fileURLToPath} from 'node:url'
import path from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
const [html,mode,out,size='1920',a5='60',a6='4',a7='4']=process.argv.slice(2)
const DUR=30.72
const open=async samples=>{
 const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling']})
 const p=await browser.newPage();p.on('pageerror',e=>console.error('pageerror',e.message));p.on('console',m=>{if(m.type()==='error')console.error(m.text())})
 const url=pathToFileURL(path.resolve(html));url.searchParams.set('w',size);url.searchParams.set('multi',samples)
 await p.goto(url.href);await p.waitForFunction(()=>window.ready===true||window.failed,null,{timeout:60000});if(await p.evaluate(()=>window.failed))throw Error('The film did not start');return {browser,p}
}
if(mode==='stills'){
 mkdirSync(out,{recursive:true});const {browser,p}=await open(a5)
 for(const t of a6.split(',').map(Number)){const d=await p.evaluate(t=>window.draw(t),t);writeFileSync(path.join(out,t.toFixed(2).padStart(5,'0')+'.jpg'),Buffer.from(d,'base64'))}
 await browser.close()
}else{
 const fps=+a5,total=Math.round(DUR*fps),workers=+a7,dir=out+'.frames';mkdirSync(dir,{recursive:true})
 let next=0,done=0;const t0=Date.now()
 await Promise.all(Array.from({length:workers},async()=>{
  const {browser,p}=await open(a6)
  while(next<total){const i=next++,file=path.join(dir,String(i).padStart(5,'0')+'.jpg');if(!existsSync(file)){const d=await p.evaluate(t=>window.draw(t),i/fps);writeFileSync(file,Buffer.from(d,'base64'))}
   if(++done%100===0)console.log(done+'/'+total,Math.round((Date.now()-t0)/1000)+' s')}
  await browser.close()
 }))
 const wav=fileURLToPath(new URL('./assets/mix.wav',import.meta.url))
 const r=spawnSync('ffmpeg',['-v','error','-y','-framerate',String(fps),'-i',path.join(dir,'%05d.jpg'),'-i',wav,'-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-crf',process.env.CRF||'18','-preset','slow','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-af','volume=-0.8dB','-ar','48000','-c:a','aac','-b:a','256k','-shortest','-movflags','+faststart',out],{stdio:'inherit'})
 if(r.status!==0)throw Error('ffmpeg failed');rmSync(dir,{recursive:true});console.log(out)
}
