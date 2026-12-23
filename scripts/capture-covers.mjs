/**
 * 封面取帧脚本 —— 把每个场景的**真实渲染帧**截成首页封面。
 *
 * 为什么需要它：矢量重绘无法承载丝绒花瓣、曲面折射水珠与半浮点泛光，
 * 画出来一定是扁平卡通。封面必须是这台渲染器自己吐出来的像素。
 * 设计理由与验收标准见 docs/platform/12-cover-art-pipeline.md。
 *
 * 依赖：playwright-core（本仓库未内置浏览器）。
 *   npm i -D playwright-core
 *   npx playwright install chromium
 *
 * 用法：
 *   node scripts/capture-covers.mjs                     # 全部场景
 *   ONLY=peony-glow node scripts/capture-covers.mjs     # 只取一个
 *   BASE_URL=http://localhost:3010 node scripts/capture-covers.mjs
 *
 * 取帧流程（顺序不能变）：
 *   1. 视口 1440×1080 —— 4:3，与画廊卡 aspect-[4/3] 完全一致，避免 object-cover 二次裁切
 *   2. 暂停时间轴 —— 否则截屏期间进度还在走，同一份配方取不到同一帧
 *   3. 点时间轴轨道 seek 到代表时刻 —— 用 [role=slider] 的 boundingBox 换算点击位置
 *   4. 隐藏 HUD —— 只留 #root 第一个子节点的第一个子元素（WebGL 画布容器）
 *   5. 截 JPEG q88
 */
import { chromium } from 'playwright-core';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:3010';
const OUT = path.resolve('public/assets/images');

/** 场景 id → 时间轴取点。缺省 0.55：越过开场、主体成型、尚未进入解体段落。 */
const RATIO = {
  'peony-glow': 0.53,
  'silk-wave': 0.55,
  'mud-and-skylight': 0.55,
  'tiger-awakening': 0.55,
  'vesper-bloom': 0.6,
  'memory-tree': 0.81,
  'plum-rain': 0.767,
  'particle-fountain': 0.6,
  'nocturnal-wings': 0.58,
  'garden-of-light': 0.6,
  'butterfly-starmap': 0.70,
  'frostborn': 0.7333,
  'chrysalis': 0.5625,
};

/** 滚动叙事场景没有播放条与时间轴轨道：用 Home + 滚轮推进到目标进度 */
const SCROLL_IDS = new Set(['frostborn']);

const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const ids = Object.keys(RATIO).filter((id) => !only || only.includes(id));

const snake = (id) => id.replace(/-/g, '_');

for (const id of ids) {
  // 每个场景开一个新浏览器：WebGL 上下文不复用，避免连续截屏触发 context loss
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  try {
    const page = await (await browser.newContext({ deviceScaleFactor: 1 })).newPage();
    await page.setViewportSize({ width: 1440, height: 1080 });
    await page.goto(`${BASE}/#/effect/${id}`, { waitUntil: 'load' });
    await page.waitForTimeout(SCROLL_IDS.has(id) ? 6000 : 2200);

    if (SCROLL_IDS.has(id)) {
      await page.keyboard.press('Home');
      await page.waitForTimeout(1100);
      let remaining = RATIO[id] * 7200;
      while (remaining > 0.5) {
        const step = Math.min(220, remaining);
        await page.mouse.move(720, 540);
        await page.mouse.wheel(0, step);
        remaining -= step;
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(1300);
    } else {
      await page.locator('button[aria-label="暂停"]').first().click({ timeout: 2500 }).catch(() => {});

      const track = page.locator('[role="slider"][aria-label*="时间轴"]').first();
      const box = await track.boundingBox();
      if (box) await page.mouse.click(box.x + box.width * RATIO[id], box.y + box.height / 2);
      await page.waitForTimeout(700);
    }

    await page.evaluate(() => {
      const shell = document.getElementById('root')?.firstElementChild;
      if (!shell) return;
      [...shell.children].forEach((c, i) => {
        if (i > 0) c.style.setProperty('display', 'none', 'important');
      });
    });
    await page.waitForTimeout(600);

    const file = path.join(OUT, `effect_${snake(id)}_cover.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    console.log(`saved ${id} @ ${RATIO[id]} -> ${path.basename(file)}`);
  } finally {
    await browser.close();
  }
}
