// 마무리 영상: 트리 앞에서 캐릭터 10명이 서로 손 흔들고 인사하고 박수 치며 신나게 노는 10초(세로).
// 사용: node reel.cjs <맵> <이름> "목표x,목표z,각도,트리까지거리,카메라높이,기울기,화각,캐릭터까지거리"
// 환경 변수 W(1080), H(1920), FRAMES(300), FPS(30), EVERY(1: 몇 장마다 한 장을 저장할지), SNOW, VIEW
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [map, name, spec] = process.argv.slice(2);
  const [tx, tz, ang, r, camH, pitch, fov, charDist] = spec.split(',').map(Number);
  const W = +(process.env.W || 1080), H = +(process.env.H || 1920), FRAMES = +(process.env.FRAMES || 300), FPS = +(process.env.FPS || 30), EVERY = +(process.env.EVERY || 1);
  const dir = `v/${name}`; fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.text().startsWith('hidden')) console.log(m.text()); }); const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.clock.install();
  await p.goto(`http://localhost:4173/?map=${map}&intro=0&time=night&snow=${process.env.SNOW || 'heavy'}&view=${process.env.VIEW || 600}&admin=1&debug=1&quality=0`);
  await p.waitForSelector('.loading-screen', { timeout: 60000 }).catch(() => {});
  await p.waitForFunction(() => !document.querySelector('.loading-screen'), null, { timeout: 300000 });
  await p.waitForTimeout(3000);
  const rad = ang * Math.PI / 180;
  await p.evaluate(({ tx, tz, r, camH, pitch, fov, rad, charDist, HIDE, OFF }) => {
    const walk = window.__walk, chars = window.__chars;
    window.__fly.set(true);
    window.__hideNow = () => { const r = window.__hideRoot; if (r) r.traverse((m) => { if (m.isMesh || m.isPoints || m.isLine || m.isSprite) { m.visible = false; if (m.material) { m.material.colorWrite = false; m.material.depthWrite = false; } } }); };
    const hideTimer = setInterval(() => window.__hideNow(), 30); void hideTimer;
    if (HIDE) window.__three.traverse((o) => { if (o.isGroup && o.children.length > 2 && Math.abs(o.position.x - HIDE[0]) < 1.5 && Math.abs(o.position.z - HIDE[1]) < 1.5) { window.__hideRoot = o; console.log("hidden", o.position.x, o.position.z, o.children.length); } });
    const style = document.createElement('style');
    style.textContent = 'body *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}';
    document.head.appendChild(style);
    window.__three.traverse((o) => { if (o.isPoints && o.geometry && o.geometry.attributes.aBorn) o.visible = false; });
    for (const c of [...chars.listCharacters()]) if (!c.isLocal) chars.removeCharacter(c.id);
    const cam0 = { x: tx + r * Math.sin(rad), z: tz + r * Math.cos(rad) };
    const vr = rad + OFF; const fx = -Math.sin(vr), fz = -Math.cos(vr), rx = Math.cos(vr), rz = -Math.sin(vr);
    const base = { x: cam0.x + fx * charDist, z: cam0.z + fz * charDist };
    const at = (sx, d) => ({ x: base.x + rx * sx + fx * d, z: base.z + rz * sx + fz * d });
    const ground = walk.groundHeight(cam0.x, cam0.z);
    const C = chars.OUTFIT_COLORS;
    // 썸네일 사진과 같은 옷(목도리, 모자)
    const looks = [[0, 5], [3, 4], [5, 2], [2, 0], [1, 4], [4, 3], [6, 7], [7, 1], [0, 2], [3, 6]];
    // 서 있는 일곱: 앞줄 넷, 뒷줄 셋. 나머지 셋(7, 8, 9)은 둘레를 뛰어다닌다.
    const spots = [[-1.5, 1.3], [-0.5, 1.4], [-1.0, 0], [0, 0.1], [0.5, 1.3], [1.5, 1.4], [1.0, 0]];
    const S = window.__reel = { cam0, fx, fz, rx, rz, at, ground, camH, pitch, fov, rad, spots, last: -1, lap: { cx: 0, cd: 0.7, a: 2.0, b: 1.9 } };
    const face = (c, x, z) => Math.atan2(x - c.x, z - c.z);
    S.face = face;
    looks.forEach(([scarf, hat], i) => {
      const pos = i < 7 ? at(spots[i][0], spots[i][1]) : at(0, 0);
      chars.addCharacter({ id: 'pose-' + i, isLocal: false, look: { scarfColor: C[scarf], hatColor: C[hat] }, x: pos.x, z: pos.z, heading: face(pos, cam0.x, cam0.z), gesture: null, gestureStartedMs: 0, spotId: null, holding: null, holdingUntilMs: 0, smileUntilMs: 0 });
    });
    // 시간표: [초, 누구들, 몸짓, 마주 볼 상대(-1이면 카메라)]
    S.plan = [
      [0.3, [0], 'wave', 1], [0.4, [1], 'wave', 0], [0.9, [4], 'bow', 5], [1.0, [5], 'bow', 4],
      [1.5, [2], 'clap', 3], [1.6, [3], 'clap', 2], [1.8, [6], 'wave', -1],
      [2.7, [4], 'wave', -1], [2.8, [5], 'wave', -1], [2.6, [0], 'clap', -1], [2.7, [1], 'clap', -1],
      [3.5, [2], 'bow', 3], [3.6, [3], 'bow', 2], [3.9, [6], 'clap', 3],
      [4.6, [0], 'wave', -1], [4.7, [1], 'bow', -1], [4.9, [4], 'clap', 5], [5.0, [5], 'clap', 4],
      [5.6, [2], 'wave', -1], [5.7, [3], 'wave', -1], [5.8, [6], 'bow', -1],
      [6.5, [0], 'bow', 1], [6.6, [1], 'wave', 0], [6.8, [4], 'wave', -1], [6.9, [5], 'bow', -1],
      [8.0, [1, 4], 'wave', -1], [8.08, [0, 5], 'wave', -1], [8.16, [2, 3, 6], 'wave', -1], [8.24, [7, 8, 9], 'wave', -1],
    ];
    S.step = (t) => {
      const now = Date.now();
      // 카메라: 천천히 다가가며 조금 올라간다.
      const e = t / 10, push = 0.5 * (e * e * (3 - 2 * e) * 0.4 + e * 0.6);
      Object.assign(window.__film, { on: true, x: cam0.x + fx * push, y: ground + camH + 0.15 * e, z: cam0.z + fz * push, yaw: vr, pitch: pitch * Math.PI / 180, fov });
      for (const [at0, who, act, to] of S.plan) {
        if (!(at0 > S.last && at0 <= t)) continue;
        for (const i of who) {
          const c = chars.getCharacter('pose-' + i);
          const o = to < 0 ? cam0 : chars.getCharacter('pose-' + to);
          // 상대를 볼 때도 카메라 쪽으로 반쯤만 돌아서 얼굴이 보이게 한다.
          const hc = face(c, cam0.x, cam0.z), ho = face(c, o.x, o.z);
          c.heading = hc + Math.atan2(Math.sin(ho - hc), Math.cos(ho - hc)) * (to < 0 ? 0 : 0.6);
          chars.startGesture(c.id, act, now, true);
        }
      }
      // 뛰어다니는 셋: 둘레를 한 바퀴 반 돌고 7.4초에 자기 자리에 선다.
      const L = S.lap, END = 7.4;
      const u = Math.min(t / END, 1), prog = u * u * (3 - 2 * u) * 0.25 + u * 0.75 - (u > 0.85 ? 0 : 0);
      [7, 8, 9].forEach((i, k) => {
        const c = chars.getCharacter('pose-' + i);
        const endPh = [Math.PI * 0.5, Math.PI * 1.5, Math.PI][k];           // 끝나는 자리: 오른쪽, 왼쪽, 뒤
        const ph = endPh - (1 - prog) * Math.PI * 3;                         // 한 바퀴 반
        const pos = at(L.cx + Math.sin(ph) * L.a, L.cd - Math.cos(ph) * L.b);
        if (t < END) { c.heading = Math.atan2(pos.x - c.x, pos.z - c.z) || c.heading; }
        else c.heading = face(pos, cam0.x, cam0.z);
        c.x = pos.x; c.z = pos.z;
      });
      for (let i = 0; i < 10; i++) chars.getCharacter('pose-' + i).smileUntilMs = now + 60000;
      S.last = t;
    };
    S.step(0);
  }, { tx, tz, r, camH, pitch, fov, rad, charDist, HIDE: process.env.HIDE ? process.env.HIDE.split(',').map(Number) : null, OFF: +(process.env.YAW || 0) * Math.PI / 180 });
  await p.keyboard.press('KeyH');
  await p.waitForTimeout(+(process.env.SETTLE || 12000));
  await p.clock.pauseAt(new Date(Date.now() + 3600e3));
  const t0 = Date.now();
  for (let i = 0; i < FRAMES; i++) {
    await p.evaluate((t) => window.__reel.step(t), i / FPS);
    await p.clock.runFor(1000 / FPS);
    if (i % EVERY === 0) await p.screenshot({ path: `${dir}/${String(i / EVERY).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 95 });
    if (i % 20 === 0) console.log(name, i, Math.round((Date.now() - t0) / 1000) + 's');
  }
  console.log('errors', JSON.stringify(errs)); await b.close();
})();
