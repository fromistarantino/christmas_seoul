// 프로필 3x1 배너용 사진: 트리 앞에 캐릭터 10명을 세우고 몸짓을 시킨 뒤 가로로 긴 한 장을 찍는다.
// 사용: node banner.cjs <맵> <이름> "목표x,목표z,각도,트리까지거리,카메라높이,기울기,화각,캐릭터까지거리"
// 환경 변수 W(3240), H(1440), SNOW(heavy), VIEW(600), TIME(night)
const { chromium } = require('playwright');
(async () => {
  const [map, name, spec] = process.argv.slice(2);
  const [tx, tz, ang, r, camH, pitch, fov, charDist] = spec.split(',').map(Number);
  const W = +(process.env.W || 3240), H = +(process.env.H || 1440);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.text().startsWith('hidden')) console.log(m.text()); }); const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.clock.install();
  await p.goto(`http://localhost:4173/?map=${map}&intro=0&time=${process.env.TIME || 'night'}&snow=${process.env.SNOW || 'heavy'}&view=${process.env.VIEW || 600}&admin=1&debug=1&quality=0`);
  await p.waitForSelector('.loading-screen', { timeout: 60000 }).catch(() => {});
  await p.waitForFunction(() => !document.querySelector('.loading-screen'), null, { timeout: 300000 });
  await p.waitForTimeout(3000);
  const rad = ang * Math.PI / 180;
  const cam = { x: tx + r * Math.sin(rad), z: tz + r * Math.cos(rad) };
  const info = await p.evaluate(({ cam, camH, pitch, fov, rad, charDist, aspect, HIDE }) => {
    const walk = window.__walk, chars = window.__chars, world = window.__world;
    window.__fly.set(true);
    window.__hideNow = () => { const r = window.__hideRoot; if (r) r.traverse((m) => { if (m.isMesh || m.isPoints || m.isLine || m.isSprite) { m.visible = false; if (m.material) { m.material.colorWrite = false; m.material.depthWrite = false; } } }); };
    const hideTimer = setInterval(() => window.__hideNow(), 30); void hideTimer;
    if (HIDE) window.__three.traverse((o) => { if (o.isGroup && o.children.length > 2 && Math.abs(o.position.x - HIDE[0]) < 1.5 && Math.abs(o.position.z - HIDE[1]) < 1.5) { window.__hideRoot = o; console.log("hidden", o.position.x, o.position.z, o.children.length); } });
    const style = document.createElement('style');
    style.textContent = 'body *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}';
    document.head.appendChild(style);
    const ground = walk.groundHeight ? walk.groundHeight(cam.x, cam.z) : 0;
    Object.assign(window.__film, { on: true, x: cam.x, y: ground + camH, z: cam.z, yaw: rad, pitch: pitch * Math.PI / 180, fov });
    // 다른 캐릭터는 치우고, 내 캐릭터는 멀리 보낸다.
    for (const c of [...chars.listCharacters()]) if (!c.isLocal) chars.removeCharacter(c.id);
    // 보는 방향과 오른쪽 방향
    const fx = -Math.sin(rad), fz = -Math.cos(rad), rx = Math.cos(rad), rz = -Math.sin(rad);
    const half = Math.tan(fov * Math.PI / 360) * aspect; // 거리 1에서의 화면 반폭
    // 화면에서의 가로 자리(-1~1)와 앞뒤 어긋남(m), 몸짓. 3등분 선(±0.333) 가까이에는 세우지 않는다.
    const C = window.__chars.OUTFIT_COLORS;
    const plan = [
      [-0.86, 0.9, 'wave', 0, 5], [-0.66, 0.0, 'smile', 3, 4], [-0.47, 1.0, 'bow', 5, 2],
      [-0.215, 0.2, 'wave', 2, 0], [-0.075, 1.3, 'smile', 1, 4], [0.075, 1.2, 'wave', 4, 3], [0.215, 0.1, 'smile', 6, 7],
      [0.47, 1.0, 'wave', 7, 1], [0.66, 0.0, 'bow', 0, 2], [0.86, 0.8, 'smile', 3, 6],
    ];
    const out = [];
    plan.forEach(([sx, back, act, scarf, hat], i) => {
      const d = charDist + back;
      const x = cam.x + fx * d + rx * sx * half * d, z = cam.z + fz * d + rz * sx * half * d;
      const heading = Math.atan2(cam.x - x, cam.z - z) + (((i * 37) % 7) - 3) * 0.04;
      chars.addCharacter({ id: 'pose-' + i, isLocal: false, look: { scarfColor: C[scarf], hatColor: C[hat] }, x, z, heading, gesture: null, gestureStartedMs: 0, spotId: null, holding: null, holdingUntilMs: 0, smileUntilMs: 0 });
      out.push({ i, x: +x.toFixed(1), z: +z.toFixed(1), act, walk: walk.isWalkable ? walk.isWalkable(x, z) : null });
    });
    // 입김은 당겨 찍으면 얼굴 앞에 큰 빛 덩어리로 보여서 이 사진에서는 끈다.
    window.__three.traverse((o) => { if (o.isPoints && o.geometry && o.geometry.attributes.aBorn) o.visible = false; });
    window.__plan = plan;
    const me = world.getLocalCharacter();
    return { ground, keys: Object.keys(walk).slice(0, 30), me: me && [me.x, me.z], out };
  }, { cam, camH, pitch, fov, rad, charDist, aspect: W / H, HIDE: process.env.HIDE ? process.env.HIDE.split(',').map(Number) : null });
  console.log(JSON.stringify(info));
  await p.keyboard.press('KeyH');
  await p.waitForTimeout(+(process.env.SETTLE || 12000));
  await p.clock.pauseAt(new Date(Date.now() + 3600e3));
  // 몸짓을 조금씩 어긋나게 시작해서, 찍는 순간에 저마다 다른 모습이 되게 한다.
  const delays = [350, 0, 1100, 350, 0, 350, 0, 350, 900, 0];
  for (let t = 0; t <= 1400; t += 50) {
    await p.evaluate(({ t, delays }) => {
      const chars = window.__chars, now = Date.now();
      window.__plan.forEach(([, , act], i) => {
        const c = chars.getCharacter('pose-' + i);
        if (act === 'smile') c.smileUntilMs = now + 60000;
        else if (t === delays[i]) { chars.startGesture(c.id, act, now, true); c.gestureStartedMs = now; }
      });
    }, { t, delays });
    await p.clock.runFor(50);
  }
  if (process.env.ZFOV) await p.evaluate((f) => { window.__film.fov = f; }, +process.env.ZFOV);
  if (process.env.SEQ) { for (let k = 0; k < +process.env.SEQ; k++) { await p.clock.runFor(100); await p.screenshot({ path: `b/${name}_${k}.png` }); const st = await p.evaluate(() => { const c = window.__chars.getCharacter('pose-3'); return [c.gesture, Date.now() - c.gestureStartedMs]; }); console.log(k, JSON.stringify(st)); } }
  else await p.screenshot({ path: `b/${name}.png` });
  console.log('errors', JSON.stringify(errs)); await b.close();
})();
