/*
 * ショールームの3D表示（three.js）。普通の <script> として読み込む（ファイルを直接開いても動くように ES モジュールにしない）
 * three.js 本体は index.html の importmap から動的 import する
 * - 写真のカメラを実測した値で3Dのカメラを合わせ、車をスポットライトの床に立たせる
 * - 天井のランプを本物のスポットライトとして置き、影・光の筋・床の映り込みを描く
 * - 車はターンテーブルのように回す（光と部屋は動かないので、ハイライトがボディを流れる）
 */
(function () {
let THREE, GLTFLoader;

const CAM_H = 1.5;   // 目線の高さ（m）
// 写真上の割合で実測した値。horizon: 床の線の消失点 / spot: 光の輪の中心 / f: 焦点距離（写真の幅に対する比）
const PHOTO = {
  pc: { src: 'assets/images/top/hf-showroom@2x.jpg', aspect: 804 / 1440, horizon: 0.5055, spot: 0.6113, f: 0.6396, zoom: 1.7, posY: 0.62 },
  sp: { src: 'assets/images/top/sp-hf-showroom.jpg', aspect: 1040 / 780, horizon: 0.528, spot: 0.6115, f: 1.159, zoom: 1.5, posY: 0.62 }
};
const PAINT = {
  Black:    { color: 0x050506, metalness: 0.15, roughness: 0.16 },
  Midnight: { color: 0x030a24, metalness: 0.35, roughness: 0.2 },
  Carmine:  { color: 0x5c0008, metalness: 0.35, roughness: 0.24 }
};

async function initShowroom(stage, opts) {
  THREE = await import('three');
  ({ GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'));
  const isSP = opts.isSP;
  const reduce = opts.reduce;
  const P = isSP ? PHOTO.sp : PHOTO.pc;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSP ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = false;
  const canvas = renderer.domElement;
  canvas.className = 'showroom_canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', opts.label || '3Dモデル');
  canvas.style.touchAction = 'pan-y';

  // 背景の写真は CSS（.showroom_stage の background）で描く。canvas は透明にして重ねる

  /* ---------- 車の部屋（本体）と、床の下の鏡像の部屋 ---------- */
  const scene = new THREE.Scene();
  const mirrorScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

  // 天井のランプ：真上からのスポットライト（影つき）
  const LAMP = new THREE.Vector3(0, 7.2, 0.4);
  const spot = new THREE.SpotLight(0xfff1dc, 520, 0, THREE.MathUtils.degToRad(30), 0.75, 2);
  spot.position.copy(LAMP);
  spot.target.position.set(0, 0, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(isSP ? 1024 : 2048, isSP ? 1024 : 2048);
  spot.shadow.camera.near = 3; spot.shadow.camera.far = 12;
  spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.03; spot.shadow.radius = 6;
  scene.add(spot, spot.target);
  // カメラ側からのごく弱い補助光（側面の階調を少しだけ起こす）
  const fill = new THREE.DirectionalLight(0xdfe6ff, 0.25);
  fill.position.set(-4, 2.5, 9);
  scene.add(fill);
  // 鏡像の部屋：床の下に反転したランプ（映り込みの車の屋根側が明るく見える）
  const mSpot = spot.clone(); mSpot.castShadow = false;
  mSpot.position.set(LAMP.x, -LAMP.y, LAMP.z);
  mSpot.target.position.set(0, 0, 0);
  mirrorScene.add(mSpot, mSpot.target);

  // 床の影受け（光の輪の上に車の影だけを落とす）
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.72 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // 接地の暗がり（タイヤ周りの密着した影）。車と一緒に回る
  const aoTex = makeContactTexture();
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5.3), new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, toneMapped: false, color: 0x000000 }));
  ao.rotation.x = -Math.PI / 2; ao.position.y = 0.003;
  ao.material.alphaMap = aoTex; ao.material.map = null; ao.material.opacity = 0.85;

  // 光の筋：ランプから床へ向かうかすかな光（空気中のほこりに当たって見える程度）
  const beam = makeBeam(LAMP, 3.6);
  scene.add(beam);

  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  const turntable = new THREE.Group();
  const mirrorTable = new THREE.Group();
  mirrorTable.scale.y = -1;
  turntable.add(ao);
  scene.add(turntable);
  mirrorScene.add(mirrorTable);

  /* ---------- 環境光（部屋の映り込み） ---------- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  {
    const env = pmrem.fromEquirectangular(makeRoomEnv()).texture;
    scene.environment = env; mirrorScene.environment = env;
    scene.environmentIntensity = 0.85;
    mirrorScene.environmentIntensity = 0.55;
  }

  /* ---------- 車 ---------- */
  let paintMats = [];
  let ready = false;
  const loader = new GLTFLoader();
  const buf = await opts.model();      // gzip した GLB を展開した ArrayBuffer
  // テクスチャは data URI の <img> で読む（createImageBitmap 経由だと fetch になり、埋め込み表示で止められることがある）
  const cib = self.createImageBitmap; try { self.createImageBitmap = undefined; } catch (e) {}
  loader.parse(buf, '', (gltf) => {
    const car = gltf.scene;
    car.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const m = o.material;
      if (/^Paint/.test(m.name)) {
        m.clearcoat = 1; m.clearcoatRoughness = 0.035; m.envMapIntensity = 1.6;   // 天井の照明の映り込みをはっきり
        paintMats.push(m);
      } else if (m.name === 'Glass') {
        m.envMapIntensity = 1.6;
      }
    });
    turntable.add(car);
    // 鏡像：形は共有し、材質だけ「床に近いほど濃く、離れると消える」半透明に
    const mirrorCar = car.clone(true);
    mirrorCar.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = false;
      const mm = o.material.clone();
      mm.transparent = true; mm.depthWrite = false;
      fadeByHeight(mm, 0.34, 1.35);
      o.material = mm;
      if (/^Paint/.test(mm.name)) paintMats.push(mm);
    });
    mirrorTable.add(mirrorCar);
    setPaint(opts.variant || 'Black');
    ready = true;
    layout();
    requestRender();
    opts.onReady && opts.onReady();
  }, (err) => { opts.onError && opts.onError(err); });
  try { self.createImageBitmap = cib; } catch (e) {}

  function setPaint(name) {
    const p = PAINT[name] || PAINT.Black;
    paintMats.forEach((m) => { m.color.setHex(p.color); m.metalness = p.metalness; m.roughness = p.roughness; });
    requestRender();
  }

  /* ---------- 写真に合わせたカメラ ---------- */
  let W = 0, H = 0;
  function layout() {
    W = stage.clientWidth; H = stage.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H, false);
    const pw = W * P.zoom, ph = pw * P.aspect;
    const top = (H - ph) * P.posY;
    const f = P.f * pw;
    const horizon = top + P.horizon * ph;
    const spotY = top + P.spot * ph;
    const dist = CAM_H / ((spotY - horizon) / f);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(H / 2 / f));
    camera.aspect = W / H;
    camera.position.set(0, CAM_H, dist);
    camera.lookAt(0, CAM_H, 0);      // 水平に見る（写真の縦の線がまっすぐなので、カメラも傾けない）
    camera.updateProjectionMatrix();
    // 地平線を枠の中心から写真の位置へずらす（レンズのシフト）
    const ndcY = 1 - 2 * horizon / H;
    camera.projectionMatrix.elements[9] = -ndcY;   // 符号はビュー空間の z が負のため
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // 背景の写真：枠の幅×zoom で拡大し、縦位置は posY（カメラの計算と必ず一致させるためここで指定）
    stage.style.backgroundSize = (P.zoom * 100) + '% auto';
    stage.style.backgroundPosition = '50% ' + (P.posY * 100) + '%';
    requestRender();
  }
  const ro = new ResizeObserver(layout);
  ro.observe(stage);

  /* ---------- 操作：ドラッグで回す（慣性つき）、しばらく触らなければゆっくり回る ---------- */
  let angle = THREE.MathUtils.degToRad(isSP ? -30 : -36);
  let vel = 0, dragging = false, lastX = 0, lastT = 0, idleSince = performance.now();
  const AUTO = reduce ? 0 : THREE.MathUtils.degToRad(9);   // 1秒あたり
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastT = e.timeStamp; vel = 0;
    canvas.setPointerCapture(e.pointerId); stage.classList.add('is-dragging'); requestRender();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dt = Math.max(1, e.timeStamp - lastT);
    const d = dx / W * Math.PI * 1.6;
    angle += d; vel = d / dt * 1000;
    lastX = e.clientX; lastT = e.timeStamp; requestRender();
  });
  const end = () => { if (!dragging) return; dragging = false; idleSince = performance.now(); stage.classList.remove('is-dragging'); requestRender(); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      angle += (e.key === 'ArrowLeft' ? -1 : 1) * THREE.MathUtils.degToRad(15);
      idleSince = performance.now(); requestRender(); e.preventDefault();
    }
  });
  canvas.tabIndex = 0;

  /* ---------- 描画：画面内にあるときだけ回す ---------- */
  let visible = false, raf = 0, prev = 0, needs = true;
  function requestRender() { needs = true; if (!raf && visible) raf = requestAnimationFrame(tick); }
  function tick(t) {
    raf = 0;
    const dt = prev ? Math.min(0.05, (t - prev) / 1000) : 0;
    prev = t;
    let moving = false;
    if (!dragging) {
      if (Math.abs(vel) > 0.01) { angle += vel * dt; vel *= Math.pow(0.04, dt); moving = true; }
      else if (AUTO && t - idleSince > 2500) { angle += AUTO * dt; moving = true; }
    }
    turntable.rotation.y = angle;
    mirrorTable.rotation.y = angle;
    beam.material.uniforms.uTime.value = t / 1000;
    if (needs || moving || dragging) {
      renderer.clear();
      if (ready) {
        mirrorScene.overrideMaterial = depthOnly;      // 1回目：深度だけ（車の内側の面が透けないように）
        renderer.render(mirrorScene, camera);
        mirrorScene.overrideMaterial = null;
        renderer.render(mirrorScene, camera);          // 2回目：一番手前の面だけ色を重ねる
      }
      renderer.clearDepth();
      renderer.render(scene, camera);
      needs = false;
    }
    if (visible && (moving || dragging || AUTO)) raf = requestAnimationFrame(tick); else prev = 0;
  }
  const io = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting);
    if (visible) { prev = 0; requestRender(); }
  });
  io.observe(stage);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestRender(); });

  layout();
  return { canvas, setPaint, layout, get angle() { return angle; }, set angle(v) { angle = v; requestRender(); }, renderer };
}

/* 鏡像の材質：床（y=0）から離れるほど薄くする */
function fadeByHeight(mat, strength, falloff) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= ' + strength.toFixed(3) + ' * smoothstep(-' + falloff.toFixed(3) + ', 0.0, vWorldY);');
  };
  mat.customProgramCacheKey = () => 'fade' + strength + falloff;
}

/* 接地影のテクスチャ（角の丸い長方形をぼかしたもの） */
function makeContactTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
  g.filter = 'blur(12px)';
  g.fillStyle = '#fff';
  const r = 20, x = 24, y = 26, w = 80, h = 204;
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.fill();
  return new THREE.CanvasTexture(c);   // 車の前後（Z）方向に長い
}

/* 光の筋（円すい。縁と下に行くほど薄く、ゆっくり揺らぐ） */
function makeBeam(from, radius) {
  const h = from.y;
  const geo = new THREE.CylinderGeometry(0.18, radius, h, 64, 1, true);
  geo.translate(0, -h / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffe6c4) }, uTop: { value: h } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY; varying vec3 vP;
      void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vY = position.y; vP = wp.xyz;
      vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz);
      gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uTop; varying vec3 vN; varying vec3 vV; varying float vY; varying vec3 vP;
      float n(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);     // 縁ほど薄い
        float t = clamp(-vY / uTop, 0.0, 1.0);                               // 0=ランプ, 1=床
        float fall = (1.0 - t*0.65) * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.82, t);
        float haze = 0.85 + 0.15*sin(vP.x*1.7 + uTime*0.4) * sin(vP.z*1.3 - uTime*0.3);
        gl_FragColor = vec4(uColor * edge * fall * haze * 0.085, 0.0);
      }`
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(from);
  m.renderOrder = 10;
  return m;
}

/* 部屋の光（環境マップ）をその場で作る：天井のランプ・床の照り返し・天井のライン照明・赤いライン・窓 */
function makeRoomEnv() {
  const W = 512, H = 256;
  const data = new Float32Array(W * H * 4);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI;
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W * 2 - 1) * Math.PI;
      let r = 0, g = 0, b = 0;
      const add = (k, c) => { r += k * c[0]; g += k * c[1]; b += k * c[2]; };
      add(lat > 0 ? 0.018 + 0.02 * lat : 0.008, [1, 0.98, 0.95]);            // 暗いコンクリートの部屋
      const d = Math.PI / 2 - lat;
      add(Math.exp(-((d / 0.06) ** 2)) * 60, [1, 0.93, 0.82]);                 // 天井の吊りランプ
      add(Math.exp(-((d / 0.5) ** 2)) * 0.35, [1, 0.95, 0.88]);
      const dn = Math.PI / 2 + lat;
      add(Math.pow(Math.max(0, 1 - dn / 0.75), 0.7) * 0.9, [1, 0.92, 0.8]);    // 床のスポットの照り返し
      for (const lo of [-2.4, -0.8, 0.8, 2.4]) {                                 // 天井のライン照明
        add(Math.exp(-(((lat - 0.8) / 0.06) ** 2)) * Math.max(0, 1 - Math.abs(wrap(lon - lo)) / 0.6) * 3.2, [1, 0.97, 0.92]);
      }
      for (const lo of [Math.PI / 2, -Math.PI / 2]) {                            // 横からの柔らかい光
        add(Math.exp(-((wrap(lon - lo) / 0.6) ** 2) - (((lat - 0.25) / 0.35) ** 2)) * 0.35, [0.95, 0.97, 1]);
      }
      for (const lo of [-1.2, 0, 1.2]) {                                         // 天井のパネル
        if (Math.abs(lat - 1.05) < 0.05 && Math.abs(lon - lo) < 0.5) add(1, [1.4, 1.35, 1.25]);
      }
      const band = Math.exp(-(((lat - 0.03) / 0.012) ** 2));                     // 壁の赤いライン
      for (const c of [0, Math.PI]) add(band * Math.sqrt(Math.max(0, 1 - Math.abs(wrap(lon - c)) / 0.9)) * 1.1, [1, 0.08, 0.06]);
      for (const c of [Math.PI / 2, -Math.PI / 2]) {                             // 窓の夜景のぼんやりした光
        if (Math.abs(wrap(lon - c)) < 0.9 && lat > -0.02 && lat < 0.5) add(1, [0.02, 0.025, 0.035]);
      }
      const i = ((H - 1 - y) * W + x) * 4;   // テクスチャは下から上
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 1;
    }
  }
  // 半精度にする（スマホは 32bit 浮動小数のテクスチャを補間できないことがある）
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(data[i], 65000));
  const t = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

window.SakamotoShowroom = { init: initShowroom };
})();
