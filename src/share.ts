import { THEMES } from "./render.js";
import { CARD_STYLES } from "./cards.js";

// "Share" and "Embed" sections of the hosted report, and their client script.

const THEME_NAMES = [...Object.keys(THEMES), "codex"].sort((a, b) => Number(b.startsWith("thermal")) - Number(a.startsWith("thermal")));

// Plain string (no template literals or ${ } inside): it is embedded in the
// page's own template literal. BASE, USER and VIEW are defined by the page.
export const SHARE_JS = `
function $(id){return document.getElementById(id)}
function setText(id,v){$(id).textContent=v}
function build(){
  var t=$('t').value,a=$('a').value,m=$('m').value,w=$('w').value,bd=$('bd').checked,rd=$('rd').checked;
  var rest='';
  if(a!=='none')rest+='&anim='+a;
  if(m!=='tokens')rest+='&metric='+m;
  if(w!=='26')rest+='&weeks='+w;
  if(bd)rest+='&border=true';
  if(rd)rest+='&rounded=true';
  var U=BASE+'/u/'+USER+'.svg?theme=';
  var svg=U+t+rest;
  $('preview').src=svg;
  var codex=(t==='codex'||t==='codex-dark'||t==='codex-light');
  var thermal=(t==='thermal'||t==='thermal-light');
  var dark=codex?'codex-dark':thermal?'thermal':((t==='claude-light')?'claude':t);
  var light=codex?'codex-light':thermal?'thermal-light':((t==='claude'||t==='claude-light')?'claude-light':'github-light');
  setText('s-md','![my coding heatmap]('+svg+')');
  setText('s-pic','<div align="center">\\n  <picture>\\n    <source media="(prefers-color-scheme: dark)" srcset="'+U+dark+rest+'" />\\n    <source media="(prefers-color-scheme: light)" srcset="'+U+light+rest+'" />\\n    <img src="'+U+dark+rest+'" alt="coding heatmap" />\\n  </picture>\\n</div>');
}
function flash(btn,msg){var o=btn.getAttribute('data-label')||btn.textContent;btn.setAttribute('data-label',o);btn.textContent=msg;setTimeout(function(){btn.textContent=o},1600)}
function copy(id,btn){navigator.clipboard.writeText($(id).textContent).then(function(){flash(btn,'Copied')},function(){flash(btn,'Copy failed')})}
build();
(function(){
  if(!$('card-img'))return;
  function pick(name){return document.querySelector('input[name='+name+']:checked').value}
  function query(){
    var q='card='+pick('style');
    if($('c-theme').value!=='thermal')q+='&theme='+$('c-theme').value;
    if($('c-period').value!=='all')q+='&period='+$('c-period').value;
    return q;
  }
  function cardUrl(){return BASE+'/u/'+USER+'.svg?'+query()+'&shape='+pick('shape')}
  function update(){
    var img=$('card-img');
    img.setAttribute('data-shape',pick('shape'));
    img.src=cardUrl();
    // A fresh tag per visit, so X and chat apps refetch the card image.
    var link=BASE+'/u/'+USER+'?'+query()+'&v='+Date.now().toString(36);
    setText('s-url',link);
    $('tweet').href='https://twitter.com/intent/tweet?text='+encodeURIComponent($('c-period').selectedOptions[0].getAttribute('data-text'))+'&url='+encodeURIComponent(link);
  }
  // Rasterize in the browser at 2x. Cards embed no fonts or images, so the
  // canvas stays untainted and the PNG matches the preview.
  function png(){
    return fetch(cardUrl()).then(function(r){if(!r.ok)throw new Error('card '+r.status);return r.text()}).then(function(svg){
      return new Promise(function(ok,no){
        var u=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'})),i=new Image();
        i.onerror=no;
        i.onload=function(){
          var c=document.createElement('canvas');c.width=i.naturalWidth*2;c.height=i.naturalHeight*2;
          c.getContext('2d').drawImage(i,0,0,c.width,c.height);
          URL.revokeObjectURL(u);
          c.toBlob(function(b){b?ok(b):no(new Error('encode'))},'image/png');
        };
        i.src=u;
      });
    });
  }
  function fileName(){return 'ccmap-'+USER+'-'+pick('style')+'-'+pick('shape')+'.png'}
  $('card-dl').onclick=function(){
    var b=this;
    png().then(function(blob){
      var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fileName();a.click();
      setTimeout(function(){URL.revokeObjectURL(a.href)},4000);flash(b,'Saved');
    }).catch(function(){flash(b,'Failed, try again')});
  };
  $('card-copy').onclick=function(){
    var b=this;
    if(!window.ClipboardItem||!navigator.clipboard)return flash(b,'Not supported here');
    // Safari needs the pending promise handed over inside the click itself.
    navigator.clipboard.write([new ClipboardItem({'image/png':png()})]).then(function(){flash(b,'Copied')},function(){flash(b,'Copy failed')});
  };
  var probe=window.File&&new File([''],'a.png',{type:'image/png'});
  if(probe&&navigator.canShare&&navigator.canShare({files:[probe]})){
    $('card-share').hidden=false;
    $('card-share').onclick=function(){
      png().then(function(blob){return navigator.share({files:[new File([blob],fileName(),{type:'image/png'})],url:$('s-url').textContent})}).catch(function(){});
    };
  }
  document.querySelectorAll('.studio input,.studio select').forEach(function(el){el.addEventListener('change',update)});
  update();
})();
`;

const options = (names: string[], selected: string) =>
  names.map((t) => `<option${t === selected ? " selected" : ""}>${t}</option>`).join("");

const X_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z"/></svg>`;

const STYLE_NAMES: Record<(typeof CARD_STYLES)[number], string> = { skyline: "Skyline", mosaic: "Mosaic", receipt: "Receipt" };

export interface StudioPeriod { value: string; label: string; text: string }

export function studioSection(o: { theme: string; style: string; period: string; periods: StudioPeriod[]; esc: (s: string) => string }): string {
  const radio = (name: string, value: string, label: string, on: boolean) =>
    `<label><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""}><span>${label}</span></label>`;
  return `<section class="studio" id="share"><h2>Share it</h2>
    <div class="studio-grid">
      <div class="stage"><img id="card-img" alt="Share card preview"></div>
      <div class="panel">
        <fieldset><legend>Design</legend><div class="seg">${CARD_STYLES.map((s) => radio("style", s, STYLE_NAMES[s], s === o.style)).join("")}</div></fieldset>
        <fieldset><legend>Shape</legend><div class="seg">${radio("shape", "wide", "Wide", true)}${radio("shape", "portrait", "Portrait", false)}</div></fieldset>
        <div class="pair">
          <label class="field">Period<select id="c-period">${o.periods.map((p) => `<option value="${p.value}" data-text="${o.esc(p.text)}"${p.value === o.period ? " selected" : ""}>${p.label}</option>`).join("")}</select></label>
          <label class="field">Colors<select id="c-theme">${options(THEME_NAMES, o.theme)}</select></label>
        </div>
        <div class="actions">
          <button class="btn primary" id="card-dl">Download PNG</button>
          <button class="btn" id="card-copy">Copy image</button>
          <button class="btn" id="card-share" hidden>Share image</button>
          <a class="btn" id="tweet" href="#" target="_blank" rel="noopener">${X_ICON}Post on X</a>
        </div>
        <div class="snip"><div class="snip-h"><span>Link with this card as its preview</span><button onclick="copy('s-url',this)">Copy</button></div><pre><code id="s-url"></code></pre></div>
      </div>
    </div>
  </section>`;
}

export function embedSection(): string {
  return `<details class="embed"><summary>Embed the heatmap badge</summary>
    <div class="ctl">
      <label>Theme <select id="t" oninput="build()">${options(THEME_NAMES, "thermal")}</select></label>
      <label>Animation <select id="a" oninput="build()"><option>none</option><option>ember</option><option>wave</option><option>cascade</option></select></label>
      <label>Metric <select id="m" oninput="build()"><option>tokens</option><option>cost</option></select></label>
      <label>Weeks <select id="w" oninput="build()"><option>26</option><option>53</option></select></label>
      <label><input type="checkbox" id="bd" oninput="build()"> Border</label>
      <label><input type="checkbox" id="rd" oninput="build()"> Rounded corners</label>
    </div>
    <img id="preview" class="preview" alt="Badge preview">
    <div class="snip"><div class="snip-h"><span>GitHub README, follows the reader's light or dark mode</span><button onclick="copy('s-pic',this)">Copy</button></div><pre><code id="s-pic"></code></pre></div>
    <div class="snip"><div class="snip-h"><span>Plain Markdown</span><button onclick="copy('s-md',this)">Copy</button></div><pre><code id="s-md"></code></pre></div>
  </details>`;
}
