"""Build the offline playable film (one HTML file). Python 3.9+, standard library only.

python3 build.py --out film.html [--copy en.json]
"""
import argparse, base64, json
from pathlib import Path

HERE = Path(__file__).resolve().parent
A = HERE / "assets"
p = argparse.ArgumentParser()
p.add_argument("--out", type=Path, default=Path("film.html"))
p.add_argument("--copy", type=Path, help="JSON file overriding keys of assets/brief.json (another language)")
p.add_argument("--audio", type=Path, default=A / "mix.wav")
a = p.parse_args()
read = lambda f: f.read_text(encoding="utf-8-sig")
js = lambda o: json.dumps(o, ensure_ascii=False).replace("<", "\\u003c")
brief = json.loads(read(A / "brief.json"))
if a.copy:
    extra = json.loads(read(a.copy))
    if set(extra) - set(brief):
        p.error("unknown keys: " + ", ".join(set(extra) - set(brief)))
    brief.update(extra)
audio = base64.b64encode(a.audio.read_bytes()).decode() if a.audio.exists() else ""
page = f"""<!doctype html><html lang=fr><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><title>{brief['title']}</title>
<style>{read(A / 'fonts.css')}
body{{background:#040A06;display:grid;place-content:center;min-height:100svh;margin:0;color:#EEF5F0;font:16px 'Inter Tight',system-ui}}
main{{width:min(100vw,154svh,1600px)}}canvas{{display:block;width:100%;aspect-ratio:16/9;cursor:pointer}}
footer{{display:flex;align-items:center;gap:14px;padding:14px}}button{{padding:12px 18px;border:0;border-radius:99px;font:inherit;font-weight:700;background:#2BD07A;color:#07130C;cursor:pointer}}input{{flex:1;min-width:60px;accent-color:#2BD07A}}output{{font-variant-numeric:tabular-nums}}</style>
<main><section></section><footer><button disabled>...</button><input type=range min=0 max=30.7 value=0 step=.01 aria-label="Position"><output>0.0 s</output></footer></main>
<audio preload=auto src="data:audio/wav;base64,{audio}"></audio>
<script>{read(A / 'three.js')}
</script><script type=module>
const brief={js(brief)},data={js(json.loads(read(A / 'data.json')))},markSvg={js(read(A / 'mark.svg'))};
async function boot(){{
{read(A / 'motion.js')}
const play=document.querySelector('button'),track=document.querySelector('audio'),seek=document.querySelector('input'),time=document.querySelector('output')
document.querySelector('section').append(out)
const show=t=>{{window.draw(t,false);seek.value=t;time.textContent=t.toFixed(1)+' s'}}
let id;const update=()=>{{show(track.currentTime);if(!track.paused)id=requestAnimationFrame(update)}}
const toggle=()=>{{if(track.paused){{if(track.currentTime>=30.6)track.currentTime=0;track.play()}}else track.pause()}}
play.disabled=false;play.textContent='Play';play.onclick=out.onclick=toggle
track.onplay=()=>{{play.textContent='Pause';cancelAnimationFrame(id);update()}}
track.onpause=()=>{{play.textContent='Play';cancelAnimationFrame(id)}}
seek.oninput=()=>{{track.pause();track.currentTime=+seek.value;show(track.currentTime)}}
show(0);window.ready=true
}}
boot().catch(e=>{{document.querySelector('section').textContent='WebGL2 requis. '+e.message;console.error(e);window.failed=true}})
</script></html>"""
a.out.parent.mkdir(parents=True, exist_ok=True)
a.out.write_text(page, encoding="utf8")
print(a.out)
