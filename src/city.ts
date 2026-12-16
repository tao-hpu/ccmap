// Interactive version of the report's skyline: the same towers on a canvas that
// turns by itself and can be dragged. Replaces the SVG when scripts run; the SVG
// stays for readers without them.

// Plain string (no template literals or ${ } inside): it is embedded in the
// page's own template literal. CITY (see citySpec) and T (strings) are
// defined by the page.
export const CITY_JS = `
(function(){
  var box=document.querySelector('.city'),svg=box&&box.querySelector('svg');
  if(!svg||!CITY.cells.length)return;
  var cv=document.createElement('canvas'),g=cv.getContext&&cv.getContext('2d');
  if(!g)return;
  // Hover texts already sit in the SVG, one per tower in the same order.
  var tips=[].map.call(svg.querySelectorAll('.tw title'),function(t){return t.textContent});
  var N=CITY.weeks,TALL=N*0.3,START={yaw:0.56,pitch:0.4},PAD=0.09,RAD=Math.PI/180;
  var grid=[],lit=[];
  CITY.cells.forEach(function(c){
    var o={w:c[0],q:c[1],t:c[2],s:Math.max(1,Math.round(c[2]*12)),dim:!!c[3],tip:c[2]?tips[lit.length]:''};
    if(c[2])lit.push(o);
    (grid[o.w]=grid[o.w]||[])[o.q]=o;
  });
  cv.tabIndex=0;
  cv.setAttribute('role','img');
  cv.setAttribute('aria-label',svg.getAttribute('aria-label')+T.keys);
  svg.style.display='none';
  box.appendChild(cv);
  var bar=document.createElement('div');bar.className='city-bar';
  var btn=document.createElement('button');btn.type='button';btn.className='btn';
  var note=document.createElement('span');note.textContent=T.drag;
  bar.appendChild(note);bar.appendChild(btn);box.appendChild(bar);

  var yaw=START.yaw,pitch=START.pitch,vel=0,W=0,H=0,dpr=1;
  var still=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var auto=!still,held=false,hover=false,seen=true,idleUntil=0,raf=0,last=0,timer=0,pid=null,shapes=[],peak=null;
  function label(){btn.textContent=auto?T.pause:T.rotate}
  label();

  function mix(a,b,t){
    var x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);
    function ch(s){return Math.round(((x>>s)&255)*(1-t)+((y>>s)&255)*t)}
    return 'rgb('+ch(16)+','+ch(8)+','+ch(0)+')';
  }
  function size(){
    W=box.clientWidth;H=Math.round(Math.max(W*0.4,Math.min(W*0.82,340)));
    dpr=Math.min(2,window.devicePixelRatio||1);
    cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);cv.style.height=H+'px';
  }
  function poly(p,fill){
    g.beginPath();g.moveTo(p[0],p[1]);
    for(var i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
    g.closePath();g.fillStyle=fill;g.fill();
  }
  function draw(){
    var cy=Math.cos(yaw),sy=Math.sin(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    // Centred on the plot, y pointing down the screen.
    function X(w,q){return (w-N/2)*cy-(q-3.5)*sy}
    function Y(w,q){return ((w-N/2)*sy+(q-3.5)*cy)*sp}
    // Fit the turning city into the canvas, with room for the label on top.
    var x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
    [[0,0],[N,0],[0,7],[N,7]].forEach(function(p){
      var x=X(p[0],p[1]),y=Y(p[0],p[1]);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    });
    lit.forEach(function(c){y0=Math.min(y0,Y(c.w+0.5,c.q+0.5)-c.t*TALL*cp-sp)});
    var top=48,k=Math.min((W-12)/(x1-x0),(H-top-8)/(y1-y0));
    var ox=W/2-k*(x0+x1)/2,oy=top+(H-top-8)/2-k*(y0+y1)/2;
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    // Light comes from the left, so a face darkens as it turns right.
    var S=CITY.shade;
    function face(nx){
      var sh=S[0]+(S[1]-S[0])*(nx+1)/2,memo={};
      return function(c){
        var id=(c.dim?'d':'')+c.s;
        return memo[id]||(memo[id]=CITY.steps[c.s-1].slice(1).map(function(hex){
          var m=mix(hex,CITY.shadow,sh);
          return c.dim?fade(m):m;
        }));
      };
    }
    function fade(rgb){
      var v=rgb.match(/\\d+/g),b=parseInt(CITY.bg.slice(1),16);
      return 'rgb('+[16,8,0].map(function(s,i){return Math.round(v[i]*(1-CITY.veil)+((b>>s)&255)*CITY.veil)}).join(',')+')';
    }
    var fw=face(sy>0?cy:-cy),fq=face(cy>0?-sy:sy);
    shapes=[];peak=null;
    // Back to front: the far side of each axis depends on where we look from.
    for(var i=0;i<N;i++)for(var j=0;j<7;j++){
      var w=sy>0?i:N-1-i,q=cy>0?j:6-j,c=grid[w]&&grid[w][q];
      if(!c)continue;
      var a=w+PAD,b=w+1-PAD,m=q+PAD,n=q+1-PAD,h=c.t?Math.max(0.15,c.t*TALL)*cp*k:0;
      function px(u,v){return ox+k*X(u,v)}
      function py(u,v){return oy+k*Y(u,v)}
      var roof=[px(a,m),py(a,m)-h,px(b,m),py(b,m)-h,px(b,n),py(b,n)-h,px(a,n),py(a,n)-h];
      if(!c.t){poly(roof,CITY.ground);continue}
      var sides=[[sy>0?b:a,m,sy>0?b:a,n,fw],[a,cy>0?n:m,b,cy>0?n:m,fq]];
      sides.forEach(function(s){
        var ax=px(s[0],s[1]),ay=py(s[0],s[1]),bx=px(s[2],s[3]),by=py(s[2],s[3]);
        if(Math.abs(ax-bx)<0.3)return;
        var gr=g.createLinearGradient(0,Math.min(ay,by)-h,0,Math.max(ay,by)),f=s[4](c);
        gr.addColorStop(0,f[0]);gr.addColorStop(0.5,f[1]);gr.addColorStop(1,f[2]);
        poly([ax,ay,bx,by,bx,by-h,ax,ay-h],gr);
      });
      var lid=CITY.steps[c.s-1][0];
      poly(roof,c===hot?CITY.text:c.dim?fade(mix(lid,lid,0)):lid);
      shapes.push([c,roof,h]);
      if(CITY.peak&&w===CITY.peak[0]&&q===CITY.peak[1])peak=[px(w+0.5,q+0.5),py(w+0.5,q+0.5)-h];
    }
    if(peak)tag();
  }
  function tag(){
    var x=peak[0],y=peak[1],ly=Math.max(16,y-30);
    g.strokeStyle=CITY.text;g.lineWidth=1.5;g.beginPath();g.moveTo(x,y-3);g.lineTo(x,ly-12);g.stroke();
    var right=x<W/2,tx=x+(right?10:-10);
    g.textAlign=right?'left':'right';g.lineJoin='round';g.strokeStyle=CITY.bg;g.lineWidth=5;
    [[CITY.label,ly,"600 14px 'CM Mono','PingFang SC','Microsoft YaHei',monospace",CITY.text],[T.busiest,ly+17,"500 12px 'CM Mono','PingFang SC','Microsoft YaHei',monospace",CITY.sub]].forEach(function(t){
      g.font=t[2];g.strokeText(t[0],tx,t[1]);g.fillStyle=t[3];g.fillText(t[0],tx,t[1]);
    });
  }

  function moving(now){return auto&&!held&&!hover&&now>idleUntil}
  function frame(now){
    raf=0;
    var dt=Math.min(50,now-(last||now));last=now;
    if(!held&&vel){
      yaw+=vel*dt;vel*=Math.pow(0.995,dt);
      if(Math.abs(vel)<0.00002)vel=0;
    }else if(moving(now))yaw+=6*RAD*dt/1000;
    yaw=(yaw+Math.PI*2)%(Math.PI*2);
    draw();
    // Nothing left to animate: rest() or the next event starts the loop again.
    if(vel||moving(now))kick();else last=0;
  }
  function kick(){if(!raf&&seen)raf=requestAnimationFrame(frame)}
  function rest(ms){idleUntil=performance.now()+ms;clearTimeout(timer);timer=setTimeout(kick,ms+20)}
  // The city moves under a resting pointer, so its tooltip no longer applies.
  function forget(){
    hot=null;hover=false;cv.removeAttribute('data-tip');
    var tip=document.getElementById('tip');if(tip)tip.classList.remove('on');
  }

  var hot=null,px0=0,py0=0,t0=0;
  function inside(s,x,y){
    // Footprint of a tower on screen: its roof, swept down by its height.
    var r=s[1],hit=false;
    for(var d=0;d<=1;d++){
      var i,j;
      for(i=0,j=3;i<4;j=i++){
        var ax=r[i*2],ay=r[i*2+1]+d*s[2],bx=r[j*2],by=r[j*2+1]+d*s[2];
        if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)hit=!hit;
      }
      if(hit)return true;
    }
    for(var e=0;e<4;e++){
      var f=(e+1)%4,lx=r[e*2],ly=r[e*2+1],mx=r[f*2],my=r[f*2+1];
      if(x<Math.min(lx,mx)||x>Math.max(lx,mx)||lx===mx)continue;
      var yy=ly+(my-ly)*(x-lx)/(mx-lx);
      if(y>=yy&&y<=yy+s[2])return true;
    }
    return false;
  }
  function point(e){
    var b=cv.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,found=null;
    for(var i=shapes.length-1;i>=0&&!found;i--)if(inside(shapes[i],x,y))found=shapes[i][0];
    if(found)cv.setAttribute('data-tip',found.tip);else cv.removeAttribute('data-tip');
    hover=!!found;if(hover)vel=0;
    if(found!==hot){hot=found;kick()}
  }
  cv.addEventListener('pointerdown',function(e){
    if(e.button||e.ctrlKey||held)return; // ctrl+click opens the menu on a Mac
    held=true;pid=e.pointerId;vel=0;forget();px0=e.clientX;py0=e.clientY;t0=e.timeStamp;
    cv.classList.add('held');
    try{cv.setPointerCapture(e.pointerId)}catch(_){}
  });
  cv.addEventListener('pointermove',function(e){
    if(held&&e.pointerId!==pid)return;
    if(held&&e.pointerType==='mouse'&&!e.buttons)drop(e); // released where we could not see it
    if(!held){if(e.pointerType==='mouse')point(e);return}
    var dx=e.clientX-px0,dy=e.clientY-py0,dt=Math.max(1,e.timeStamp-t0);
    px0=e.clientX;py0=e.clientY;t0=e.timeStamp;
    var turn=-dx*Math.PI/Math.max(320,W)*1.4;
    yaw+=turn;vel=Math.max(-0.004,Math.min(0.004,turn/dt));
    if(e.pointerType==='mouse')pitch=Math.max(0.14,Math.min(1.35,pitch+dy*0.006));
    kick();
  });
  function drop(e){
    if(!held||e.pointerId!==pid)return;
    held=false;pid=null;cv.classList.remove('held');
    if(still||e.timeStamp-t0>80)vel=0;
    if(e.pointerType!=='mouse'&&e.type==='pointerup'&&!vel)point(e);
    rest(2500);kick();
  }
  cv.addEventListener('pointerup',drop);
  cv.addEventListener('pointercancel',drop);
  cv.addEventListener('lostpointercapture',drop);
  // A finger leaves as soon as it lifts; its tooltip stays until the next touch.
  cv.addEventListener('pointerleave',function(e){if(!held&&e.pointerType==='mouse'){forget();kick()}});
  document.addEventListener('pointerdown',function(e){if(hot&&e.target!==cv){forget();kick()}});
  cv.addEventListener('dblclick',function(){forget();yaw=START.yaw;pitch=START.pitch;vel=0;rest(2500);kick()});
  cv.addEventListener('keydown',function(e){
    var d={ArrowLeft:[0.12,0],ArrowRight:[-0.12,0],ArrowUp:[0,-0.08],ArrowDown:[0,0.08]}[e.key];
    if(!d||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    e.preventDefault();forget();yaw+=d[0];pitch=Math.max(0.14,Math.min(1.35,pitch+d[1]));vel=0;rest(2500);kick();
  });
  btn.onclick=function(){auto=!auto;idleUntil=0;vel=0;label();kick()};
  if(window.IntersectionObserver)new IntersectionObserver(function(en){seen=en[en.length-1].isIntersecting;last=0;kick()}).observe(cv);
  window.addEventListener('resize',function(){size();kick()});
  if(document.fonts)document.fonts.ready.then(kick);
  size();draw();rest(1200);kick();
})();
`;
