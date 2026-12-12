// 홍보 영상 한 편을 한 장씩 그려서 만든다(그래픽 장치가 없는 기계에서도 끊김 없는 영상이 나온다).
// 준비: npm run build 뒤에 npx vite preview --host 127.0.0.1 --port 4173 (혼자 접속하는 버전)
// 사용: node tools/film-shoot.cjs <맵> <이름> "x,y,z,방위,기울기" "x,y,z,방위,기울기"   -> v/<이름>/0000.jpg ...
// 자리 대신 "o:목표x,목표y,목표z,거리,높이,각도"를 적으면 그 목표를 바라보며 둘레를 돈다(근접 구도).
// 그런 다음: ffmpeg -framerate 30 -i v/<이름>/%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 16 <이름>.mp4
// 브라우저의 시계를 멈춰 두고 1/30초씩만 흘려 가며 찍기 때문에, 한 장을 그리는 데 몇 초가 걸려도 영상은 제 속도로 나온다.
// node shoot.cjs <map> <name> "x,y,z,yaw,pitch" "x,y,z,yaw,pitch"   : 시작 자리에서 끝 자리까지 천천히 움직이며 한 장씩 찍는다
// 환경 변수 FRAMES(기본 300), FPS(30), W, H, SNOW, VIEW
const { chromium } = require('playwright');
const fs = require('fs');
const parsePose = (s) => { if (s.startsWith('o:')) { const [tx, ty, tz, r, h, a] = s.slice(2).split(',').map(Number); return { orbit: [tx, ty, tz, r, h, a] }; } return { flat: s.split(',').map(Number) }; };
const toCam = (v) => { if (v.flat) return v.flat; const [tx, ty, tz, r, h, a] = v.orbit; const rad = a * Math.PI / 180; return [tx + r * Math.sin(rad), ty + h, tz + r * Math.cos(rad), a, Math.atan2(h, r) * 180 / Math.PI]; };
(async () => {
  const [map, name, from, to] = process.argv.slice(2);
  const PA = parsePose(from), PB = parsePose(to); const A = PA.flat || PA.orbit, B = PB.flat || PB.orbit;
  const W = +(process.env.W || 1080), H = +(process.env.H || 1920), FRAMES = +(process.env.FRAMES || 300), FPS = +(process.env.FPS || 30);
  const dir = `v/${name}`; fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.clock.install();
  await p.goto(`http://localhost:4173/?map=${map}&intro=0&time=night&snow=${process.env.SNOW || 'heavy3'}&view=${process.env.VIEW || 1200}&admin=1&debug=1&quality=0`);
  await p.waitForSelector('.loading-screen', { timeout: 60000 }).catch(() => {});
  await p.waitForFunction(() => !document.querySelector('.loading-screen'), null, { timeout: 300000 });
  await p.waitForTimeout(3000);
  const pose = (t) => { const e = t * t * (3 - 2 * t) * 0.3 + t * 0.7; const v = A.map((a, i) => a + (B[i] - a) * e); return PA.orbit ? toCam({ orbit: v }) : v; };
  const set = (v) => p.evaluate(([x, y, z, yaw, pitch]) => Object.assign(window.__film, { on: true, x, y, z, yaw: yaw * Math.PI / 180, pitch: pitch * Math.PI / 180 }), v);
  await p.evaluate(() => {
    window.__fly.set(true);
    const canvas = document.querySelector('canvas');
    const style = document.createElement('style');
    style.textContent = 'body *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}';
    document.head.appendChild(style);
    void canvas;
  });
  await p.keyboard.press('KeyH');
  await set(pose(0));
  await p.waitForTimeout(+(process.env.SETTLE || 15000));
  await p.clock.pauseAt(new Date(Date.now() + 3600e3));
  const t0 = Date.now();
  for (let i = 0; i < FRAMES; i++) {
    await set(pose(i / (FRAMES - 1)));
    await p.clock.runFor(1000 / FPS);
    await p.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 95 });
    if (i % 20 === 0) console.log(name, i, Math.round((Date.now() - t0) / 1000) + 's');
  }
  console.log('errors', JSON.stringify(errs)); await b.close();
})();
