// Один скролл вниз: слайд стекает и открывает следующий. Скролл вверх собирает его обратно.
// В покое показан обычный HTML-слайд; как только начинается прокрутка,
// его точная копия рисуется в WebGL и плавится потёками.
(() => {
  const $ = s => document.querySelector(s);
  const root = document.documentElement, stage = $('.stage'), hero = $('.hero'), film = $('#film');
  if (!window.FILM || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const gl = film.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return;

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
uniform sampler2D uPhoto,uBlur,uMask,uName,uGrain,uSnap;
uniform vec2 uR,uPar,uMouse;      // размер сцены, сдвиг фото, курсор (px)
uniform vec4 uImg;                // фото: x, y, ширина, высота (px)
uniform float uDpr,uL,uP,uMode;   // плотность, ширина надписи, ход стекания 0..1, какой слайд течёт

float h1(float n){return fract(sin(n*127.1+3.7)*43758.5453);}
float vn(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}

// верхняя граница плёнки: у каждого потёка своя скорость
float edge(float x){
  float w=clamp(uR.x/17.,44.,96.);
  float q=x/w+uMode*28.4; q+=(vn(q*.45+5.)-.5)*1.5;      // потёки разной ширины
  float n=smoothstep(.1,.9,vn(q+3.)*.74+vn(q*.31+17.)*.26);
  return uR.y*mix(1.25,2.9,n)*pow(uP,mix(2.3,1.3,n));
}
float smax(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}

// расстояние до края плёнки в px: внутри > 0
float field(vec2 p){
  float a=edge(p.x),s=(edge(p.x+3.)-edge(p.x-3.))/6.;
  float d=(p.y-a)/sqrt(1.+s*s);
  for(int i=0;i<9;i++){                       // отставшие капли
    float k=float(i),x=(k+.2+.6*h1(k+20.))/9.*uR.x;
    float r=mix(5.,13.,h1(k+50.))*clamp(uR.x/1100.,.6,1.25);
    float t=clamp((uP-.16-.3*h1(k+70.))/.55,0.,1.);
    float y=mix(-60.,uR.y+90.,t*t*(.6+.4*t));
    vec2 q=p-vec2(x+sin(y*.012+k)*5.,y);
    q.y*=q.y<0.?.3:.95;                       // хвост капли вытянут вверх
    d=smax(d,r-length(q),18.);
  }
  return d;
}

vec3 over(vec3 b,vec3 s,float a){return mix(b,s,a);}
vec3 overlay(vec3 b,vec3 s){return mix(2.*b*s,1.-2.*(1.-b)*(1.-s),step(.5,b));}

// слайд как картинка, p в px
vec3 slide(vec2 p){
  vec2 uv=p/uR;
  if(uMode>.5)return texture2D(uSnap,uv).rgb;
  vec3 sharp=texture2D(uPhoto,(p-uPar-uImg.xy)/uImg.zw).rgb;
  sharp=((sharp-.5)*1.08+.5)*.88;
  vec3 g=texture2D(uBlur,(p-uImg.xy)/uImg.zw).rgb;
  g=mix(vec3(dot(g,vec3(.213,.715,.072))),g,1.12)*.88;
  vec2 gs=uR+80.,gp=p+40.;
  g=over(g,mix(vec3(150.,122.,94.),vec3(84.,62.,46.),gp.y/gs.y)/255.,mix(.16,.2,gp.y/gs.y));
  float rd=length((gp-gs*vec2(.5,.3))/(gs*vec2(1.2,.9)));
  g=over(g,vec3(1.,.886,.745),.12*max(0.,1.-rd/.6));
  g=over(g,overlay(g,texture2D(uGrain,gp/320.).rgb),.27);
  vec4 m=texture2D(uMask,uv);                 // r вырез, g размытый вырез, b кант
  sharp=over(sharp,vec3(18.,10.,4.)/255.,.7*(1.-m.g));
  vec3 c=mix(g,sharp,m.r);
  vec2 dir=vec2(.9063,.4226);
  float t=dot(p-uR*.5,dir)/(uR.x*dir.x+uR.y*dir.y)+.5;
  float a=t<.32?mix(.62,.16,t/.32):t<.55?mix(.16,.46,(t-.32)/.23):t<.78?mix(.46,.12,(t-.55)/.23):mix(.12,.5,(t-.78)/.22);
  c=over(c,vec3(1.,.933,.839),a*m.b);
  float l=length(p-uMouse)/(uL*.3);
  c=over(c,vec3(1.,.93,.84),(l<.35?mix(1.,.55,l/.35):.55*max(0.,(1.-l)/.65))*m.b);
  vec4 n=texture2D(uName,uv);
  c=over(c,vec3(24.,14.,6.)/255.,.75*n.g);
  return over(c,vec3(246.,234.,217.)/255.,n.r);
}

void main(){
  vec2 p=vec2(gl_FragCoord.x,uR.y*uDpr-gl_FragCoord.y)/uDpr;
  float d=field(p);
  if(d<-34.){gl_FragColor=vec4(0.);return;}
  vec2 g=vec2(field(p+vec2(1.5,0.))-field(p-vec2(1.5,0.)),field(p+vec2(0.,1.5))-field(p-vec2(0.,1.5)))/3.;
  g/=max(length(g),.001);
  float on=smoothstep(0.,.05,uP);
  float cover=smoothstep(-.8,.8,d);

  // содержимое едет вниз вместе с потёком, у края рвётся на потёки, в толще сползает ровнее
  float slope=(edge(p.x+4.)-edge(p.x-4.))/8.;
  float rim=clamp(1.-d/20.,0.,1.);            // скруглённый край жидкости
  float calm=uR.y*1.35*pow(uP,1.75);          // ровное сползание в толще слоя
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){                       // 4 выборки, чтобы тонкие линии не рвались
    float x=p.x+(float(i)-1.5)*.25/uDpr*min(1.+abs(slope)*.25,2.);
    float a=edge(x),deep=smoothstep(0.,uR.y*.9,p.y-a);
    vec2 s=vec2(x,p.y-mix(a,calm,deep));
    s-=g*rim*rim*18.*on;
    s.x+=clamp(slope,-5.,5.)*2.*on;
    c+=slide(clamp(s,vec2(0.),uR))*.25;
  }

  float fold=slope/(1.+abs(slope));           // мягкие складки потёков
  c*=1.-fold*.2*on;
  vec2 L=normalize(vec2(-.55,-.83));
  float lit=dot(-g,L);
  c*=1.-rim*rim*.42*max(0.,-lit)*on;
  c+=vec3(1.,.93,.82)*(pow(max(lit,0.),5.)*smoothstep(.15,.6,rim)*smoothstep(1.,.72,rim)*.5+rim*rim*rim*.12)*on;

  float shade=(1.-cover)*.3*exp(-max(0.,-d)/8.)*on; // тень плёнки на втором слайде
  gl_FragColor=vec4(c*cover+vec3(.05,.03,.015)*shade,cover+shade);
}`;

  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT));
  const fs = sh(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(pr, fs);
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn('melt:', gl.getShaderInfoLog(fs)); return; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n);
  const u = Object.fromEntries(['uR', 'uPar', 'uMouse', 'uImg', 'uDpr', 'uL', 'uP', 'uMode'].map(n => [n, U(n)]));

  const units = ['uPhoto', 'uBlur', 'uMask', 'uName', 'uGrain', 'uSnap'], tex = {};
  units.forEach((n, i) => { gl.uniform1i(U(n), i); tex[n] = gl.createTexture(); });
  const put = (n, src, wrap = gl.CLAMP_TO_EDGE) => {
    gl.activeTexture(gl.TEXTURE0 + units.indexOf(n));
    gl.bindTexture(gl.TEXTURE_2D, tex[n]);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    for (const [k, v] of [['MIN_FILTER', gl.LINEAR], ['MAG_FILTER', gl.LINEAR], ['WRAP_S', wrap], ['WRAP_T', wrap]]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], v);
  };
  const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const cssUri = v => v.trim().replace(/^url\(["']?/, '').replace(/["']?\)$/, '');

  let W, H, dpr, L, box, ready = false, blur = {}, build = 0;

  // маски букв и надписи берём прямо из стилей страницы
  async function measure() {
    const id = ++build, r = stage.getBoundingClientRect(), cs = getComputedStyle(root);
    const nW = r.width, nH = r.height, nd = Math.min(devicePixelRatio || 1, 1.5, 2400 / nW);
    const h = $('h1'), nL = h.offsetWidth, ratio = parseFloat(cs.getPropertyValue('--ratio')), lh = nL / ratio;
    const w = Math.round(nW * nd), ht = Math.round(nH * nd);
    const sized = v => cssUri(cs.getPropertyValue(v)).replace('%3Csvg ', `%3Csvg width='${Math.round(nL * nd)}' height='${Math.round(lh * nd)}' `);
    const [cut, rim] = await Promise.all([img(sized('--cut')), img(sized('--rim'))]);
    if (id !== build) return;
    const X = (nW - nL) / 2 * nd, Y = (nH - lh) / 2 * nd, lw = nL * nd, lhh = lh * nd;
    // слой: белым по прозрачному -> в нужный цветовой канал
    const layer = draw => { const c = cv(w, ht), x = c.getContext('2d'); draw(x); return c; };
    const white = c => { const x = c.getContext('2d'); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, w, ht); return c; };
    const soft = (c, oy, sigma) => layer(x => { x.shadowColor = '#fff'; x.shadowBlur = sigma * 2; x.shadowOffsetX = w * 2; x.shadowOffsetY = oy; x.drawImage(c, -w * 2, 0); });
    const pack = list => {
      const out = cv(w, ht), o = out.getContext('2d');
      o.fillStyle = '#000'; o.fillRect(0, 0, w, ht);
      list.forEach(([c, col]) => {
        const t = layer(x => { x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, w, ht); });
        o.globalCompositeOperation = 'lighter'; o.drawImage(t, 0, 0);
      });
      return out;
    };
    const letters = white(layer(x => x.drawImage(cut, X, Y, lw, lhh))), line = layer(x => x.drawImage(rim, X, Y, lw, lhh));
    put('uMask', pack([[letters, '#f00'], [soft(letters, nL * .004 * nd, nL * .007 * nd), '#0f0'], [line, '#00f']]));

    const dj = $('.dj'), ds = getComputedStyle(dj), size = parseFloat(ds.fontSize);
    const name = layer(x => {
      x.font = `400 ${size * nd}px ${ds.fontFamily}`; x.fillStyle = '#fff';
      const m = x.measureText('Dj'), asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
      x.fillText('Dj', X + (dj.offsetLeft + parseFloat(ds.paddingLeft)) * nd, Y + dj.offsetTop * nd + (dj.offsetHeight * nd - asc - desc) / 2 + asc);
    });
    put('uName', pack([[name, '#f00'], [soft(name, size * .02 * nd, size * .045 * nd), '#0f0']]));

    [W, H, dpr, L] = [nW, nH, nd, nL];
    film.width = w; film.height = ht;
    const man = $('.sharp .man'), tall = innerWidth <= innerHeight;
    const mt = new DOMMatrix(getComputedStyle(man).transform);
    box = [man.offsetLeft + mt.e, man.offsetTop + mt.f, man.offsetWidth, man.offsetHeight];
    put('uBlur', tall ? blur.tall : blur.wide);
    if (LAST > 1) put('uSnap', snapshot(w, ht, nd, r));      // нужен, только если слайдов больше двух
    ready = true; shown = -1; wake();
  }

  function draw(k, p) {
    const v = (k, d) => parseFloat(hero.style.getPropertyValue(k)) || d;
    gl.viewport(0, 0, film.width, film.height);
    gl.uniform2f(u.uR, W, H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uL, L); gl.uniform1f(u.uP, p); gl.uniform1f(u.uMode, k);
    gl.uniform2f(u.uPar, v('--px', 0), v('--py', 0)); gl.uniform4f(u.uImg, ...box);
    gl.uniform2f(u.uMouse, v('--mx', innerWidth * .3), v('--my', innerHeight * .3));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Второй слайд целиком рисуем в картинку: фото, названия, стрелки
  function snapshot(w, ht, nd, r) {
    const c = cv(w, ht), x = c.getContext('2d'), wall = getComputedStyle(slides[1]);
    x.fillStyle = wall.backgroundColor; x.fillRect(0, 0, w, ht);
    x.scale(nd, nd); x.translate(-r.left, -r.top);
    x.imageSmoothingQuality = 'high';
    const p = $('.social img').getBoundingClientRect();
    x.drawImage(profile, p.left, p.top, p.width, p.height);
    document.querySelectorAll('.links a').forEach(a => {
      const s = getComputedStyle(a), g = document.createRange(); g.selectNodeContents(a.firstChild);
      const t = g.getBoundingClientRect();
      x.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; x.fillStyle = s.color;
      if ('letterSpacing' in x) x.letterSpacing = s.letterSpacing;
      const text = a.firstChild.textContent.trim().toUpperCase();
      x.fillText(text, t.left, t.top + x.measureText(text).fontBoundingBoxAscent);
      const svg = a.querySelector('svg'), o = getComputedStyle(svg);
      if (+o.opacity > .1) {
        const q = svg.getBoundingClientRect();
        x.save(); x.translate(q.left, q.top); x.scale(q.width / 24, q.height / 24);
        x.globalAlpha = +o.opacity; x.strokeStyle = s.color; x.lineWidth = 2.6; x.stroke(new Path2D('M4 20 20 4M7 4h13v13')); x.restore();
      }
    });
    return c;
  }

  // ---- Листание: один жест = один слайд, дальше стекание идёт само ----
  const DOWN = 600, UP = 450;                                 // длительность вниз и обратно, мс
  const slides = [...stage.querySelectorAll('.slide')], LAST = slides.length - 1;
  let pos = 0, target = 0, shown = -1, raf = 0, last = 0, settled = false, doneAt = 0;
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  function frame(now) {
    raf = 0;
    const dt = Math.max(0, Math.min(50, now - last)); last = now; // время кадра бывает чуть раньше last
    pos = pos < target ? Math.min(target, pos + dt / DOWN) : Math.max(target, pos - dt / UP);
    if (ready && pos !== shown) {
      if (pos > 0 && !settled) { settled = true; hero.getAnimations?.({ subtree: true }).forEach(a => a.finish()); }
      const k = Math.min(LAST, Math.floor(pos + 1e-6)), f = Math.max(0, pos - k), FADE = .04, on = f > 1e-5;
      if (on) draw(k, Math.max(0, (f - FADE) / (1 - FADE)));
      film.style.visibility = on ? 'visible' : 'hidden';
      film.style.zIndex = f < FADE ? (LAST - k) * 2 + 1 : 20; // сначала копия лежит под HTML-слайдом
      slides.forEach((s, i) => {
        const gone = i < k || (i === k && f >= FADE);
        s.style.visibility = gone ? 'hidden' : '';
        s.style.opacity = i === k && on && !gone ? 1 - f / FADE : '';
      });
      shown = pos;
    }
    if (pos !== target) raf = requestAnimationFrame(frame); else doneAt = now;
  }

  const go = i => { target = Math.max(0, Math.min(LAST, i)); wake(); };
  // шаг на соседний слайд; встречный жест разворачивает стекание с полпути
  const step = dir => {
    if (pos !== target) { if (dir !== Math.sign(target - pos)) go(target + dir); }
    else go(target + dir);
  };
  // если слайд не влез в экран, сначала прокручиваем его самого
  const inner = dir => {
    const s = slides[target], room = s.scrollHeight - s.clientHeight;
    return room > 2 && getComputedStyle(s).overflowY === 'auto' && (dir > 0 ? s.scrollTop < room - 1 : s.scrollTop > 1);
  };

  function controls() {
    let wheelAt = 0, prev = 0;
    addEventListener('wheel', e => {
      if (e.ctrlKey) return;                                  // масштаб страницы
      const dir = Math.sign(e.deltaY), size = Math.abs(e.deltaY) * (e.deltaMode ? 33 : 1), now = performance.now();
      if (!dir) return;
      const fresh = now - wheelAt > 140, stronger = size >= 30 && size >= prev;
      const back = pos !== target && dir !== Math.sign(target - pos);
      wheelAt = now; prev = size;
      if (pos === target && inner(dir)) return;
      e.preventDefault();
      // инерция тачпада затухает: такие события не листают следующий слайд
      if (back ? fresh || stronger : pos === target && (fresh || (stronger && now - doneAt > 150))) step(dir);
    }, { passive: false });

    let y0 = null, used = false;
    addEventListener('touchstart', e => { y0 = e.touches.length === 1 ? e.touches[0].clientY : null; used = false; }, { passive: true });
    addEventListener('touchmove', e => {
      if (y0 === null || e.touches.length > 1 || (window.visualViewport && visualViewport.scale > 1.01)) return;
      const d = y0 - e.touches[0].clientY;
      if (!used && inner(Math.sign(d))) return;
      if (e.cancelable) e.preventDefault();
      if (!used && Math.abs(d) > 24) { used = true; step(Math.sign(d)); }
    }, { passive: false });

    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target.closest?.('a[href],button');
      const dir = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key] || (e.key === ' ' && !onButton ? (e.shiftKey ? -1 : 1) : 0);
      if (dir) { if (!inner(dir)) { e.preventDefault(); step(dir); } }
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(LAST);
    });
    // клавиша Tab открывает слайд, на котором стоит ссылка
    slides.forEach((s, i) => s.addEventListener('focusin', () => { if (i !== target) go(i); }));
  }

  let profile;
  (async () => {
    const grain = getComputedStyle($('.glass'), '::after').backgroundImage;
    const font = (f, t) => document.fonts.load(f, t).catch(() => 0);
    const [photo, wide, tall, noise, prof] = await Promise.all([img(FILM.photo), img(FILM.wide), img(FILM.tall), img(cssUri(grain)), FILM.profile && img(FILM.profile),
      font('40px "Pinyon Script"', 'Dj'), font('800 40px "Sofia Sans Extra Condensed"', 'TIKTOK')]);
    blur = { wide, tall }; profile = prof;
    put('uPhoto', photo);
    const n = cv(512, 512); n.getContext('2d').drawImage(noise, 0, 0, 512, 512); put('uGrain', n, gl.REPEAT);
    slides.forEach((s, i) => { s.style.zIndex = (LAST - i) * 2; });
    scrollTo(0, 0);
    root.classList.add('melt');
    await measure();
    controls();
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(measure, 120); });
    document.fonts.ready.then(measure);
    film.addEventListener('webglcontextlost', () => { ready = false; root.classList.remove('melt'); slides.forEach(s => { s.style.visibility = s.style.opacity = s.style.zIndex = ''; }); });
  })().catch(e => { root.classList.remove('melt'); console.warn('melt:', e); });
})();
