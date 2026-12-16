// Rank icons: the 8×8 pixel drawings of src/stats.ts as blocks of cubes, seen
// from the same angle as the skyline. `voxels` draws them once, for cards and
// for pages without scripts; VOXEL_JS is the same drawing for the page, where
// the current rank turns. tests/voxel.test.ts checks that the two agree.

export type VoxelFills = Record<string, string>; // character in the drawing -> colour
export const YAW = -0.5;
export const VOXEL_BOX = "-5.4 -5.4 10.8 10.8"; // holds a drawing at every angle

const PITCH = 0.4;
const THICK: Record<string, number> = { o: 1.1 }; // half depth; "o" sits back from the rest
const half = (ch: string) => THICK[ch] ?? 1.5;

function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return `rgb(${[16, 8, 0].map((s) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t)).join(",")})`;
}

// `shadow` is what a face turned away from the light fades into.
export function voxels(rows: string[], fills: VoxelFills, shadow: string, yaw = YAW): string {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH);
  const at = (x: number, y: number, z: number) => `${(x * cy + z * sy).toFixed(2)} ${((z * cy - x * sy) * sp - y * cp).toFixed(2)}`;
  const face = (color: string, p: string[]) => `<path d="M${p.join("L")}Z" fill="${color}" stroke="${color}"/>`;
  // Light comes from the left: a face darkens as its normal turns right.
  const lit = (color: string, nx: number) => mix(color, shadow, 0.06 + 0.5 * (nx + 1) / 2);
  const n = rows.length;
  const has = (r: number, i: number, d: number) => { const ch = rows[r]?.[i]; return !!ch && !!fills[ch] && half(ch) >= d; };
  let out = "";
  // Far columns first, and each column from the bottom up.
  for (let j = 0; j < n; j++) for (let r = n - 1; r >= 0; r--) {
    const i = sy < 0 ? j : n - 1 - j, color = fills[rows[r][i]];
    if (!color) continue;
    const d = half(rows[r][i]), a = i - n / 2, b = a + 1, t = n / 2 - r, u = t - 1;
    const side = sy < 0 ? b : a, z = cy > 0 ? d : -d;
    if (!has(r, sy < 0 ? i + 1 : i - 1, d)) out += face(lit(color, cy * (sy < 0 ? 1 : -1)), [at(side, u, -d), at(side, u, d), at(side, t, d), at(side, t, -d)]);
    out += face(lit(color, sy * (cy > 0 ? 1 : -1)), [at(a, u, z), at(b, u, z), at(b, t, z), at(a, t, z)]);
    if (!has(r - 1, i, d)) out += face(mix(color, "#ffffff", 0.32), [at(a, t, -d), at(b, t, -d), at(b, t, d), at(a, t, d)]);
  }
  return `<g stroke-width=".03">${out}</g>`; // the stroke hides seams between cubes
}

// Plain string, see city.ts. RANK (rows, fills, shadow) is defined by the page.
// The icon makes one turn when it comes into view, then waits to be dragged.
export const VOXEL_JS = `
function voxels(rows,fills,shadow,yaw){
  var cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(${PITCH}),sp=Math.sin(${PITCH}),n=rows.length,out='';
  function half(ch){return ch==='o'?${THICK.o}:1.5}
  function at(x,y,z){return (x*cy+z*sy).toFixed(2)+' '+((z*cy-x*sy)*sp-y*cp).toFixed(2)}
  function mix(a,b,t){
    var x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);
    return 'rgb('+[16,8,0].map(function(s){return Math.round(((x>>s)&255)*(1-t)+((y>>s)&255)*t)}).join(',')+')';
  }
  function face(c,p){return '<path d="M'+p.join('L')+'Z" fill="'+c+'" stroke="'+c+'"/>'}
  function lit(c,nx){return mix(c,shadow,0.06+0.5*(nx+1)/2)}
  function has(r,i,d){var ch=rows[r]&&rows[r][i];return !!ch&&!!fills[ch]&&half(ch)>=d}
  for(var j=0;j<n;j++)for(var r=n-1;r>=0;r--){
    var i=sy<0?j:n-1-j,c=fills[rows[r][i]];
    if(!c)continue;
    var d=half(rows[r][i]),a=i-n/2,b=a+1,t=n/2-r,u=t-1,s=sy<0?b:a,z=cy>0?d:-d;
    if(!has(r,sy<0?i+1:i-1,d))out+=face(lit(c,cy*(sy<0?1:-1)),[at(s,u,-d),at(s,u,d),at(s,t,d),at(s,t,-d)]);
    out+=face(lit(c,sy*(cy>0?1:-1)),[at(a,u,z),at(b,u,z),at(b,t,z),at(a,t,z)]);
    if(!has(r-1,i,d))out+=face(mix(c,'#ffffff',0.32),[at(a,t,-d),at(b,t,-d),at(b,t,d),at(a,t,d)]);
  }
  return '<g stroke-width=".03">'+out+'</g>';
}
(function(){
  var svg=document.querySelector('.rank-now svg');
  if(!svg)return;
  var yaw=${YAW},io=null,pid=null,x0=0,raf=0;
  function draw(){raf=0;svg.innerHTML=voxels(RANK.rows,RANK.fills,RANK.shadow,yaw)}
  function ask(){if(!raf)raf=requestAnimationFrame(draw)}
  var turn=0;
  function spin(){
    var t0=0,from=yaw;
    function step(now){
      t0=t0||now;
      var t=Math.min(1,(now-t0)/2600),e=1-Math.pow(1-t,3);
      yaw=from+e*Math.PI*2;draw();
      turn=t<1?requestAnimationFrame(step):0;
    }
    turn=requestAnimationFrame(step);
  }
  function stop(){if(turn)cancelAnimationFrame(turn);turn=0}
  svg.style.cursor='grab';svg.style.touchAction='pan-y pinch-zoom';
  svg.addEventListener('pointerdown',function(e){
    if(e.button||e.ctrlKey||pid!==null)return;
    stop();if(io)io.disconnect();pid=e.pointerId;x0=e.clientX;svg.style.cursor='grabbing';
    try{svg.setPointerCapture(pid)}catch(_){}
  });
  svg.addEventListener('pointermove',function(e){
    if(e.pointerId!==pid)return;
    yaw+=(e.clientX-x0)*0.018;x0=e.clientX;ask();
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(function(n){
    svg.addEventListener(n,function(e){if(e.pointerId===pid){pid=null;svg.style.cursor='grab'}});
  });
  if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches||!window.IntersectionObserver)return;
  io=new IntersectionObserver(function(en){
    if(!en[en.length-1].isIntersecting)return;
    io.disconnect();spin();
  },{threshold:0.6});
  io.observe(svg);
})();
`;
