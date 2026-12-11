// Android: a tap that drifts inside the system Back-gesture strip at either side edge, or a drag that starts there, is read
// as Back and leaves the game (REPORT 2026-12-10). On Android no HUD control may start inside that strip, a stray Back while
// a battle is live is caught once, and the battlefield repaints itself after the GPU process drops its canvases.

const GUARD = 32; // CSS px kept clear at each side edge (Android's strip is 24 dp by default, ~32 dp at high sensitivity)
const WIDE = 0.6; // a button wider than this share of the window (a menu button) only needs WIDE_GAP
const WIDE_GAP = 12;
const SIZES = [[412, 915], [915, 412], [863, 256]]; // a phone upright, on its side, and the site's landscape player frame
const ALL_NUTS = ['chinquapin', 'pecan', 'walnut', 'hickory', 'sweetgum', 'hedgeapple'];

const settle = (t, ms = 150) => t.page.waitForTimeout(ms);
async function sizeTo(t, w, h) {
  await t.page.setViewportSize({ width: w, height: h });
  await t.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await settle(t, 100);
}
const bg = (t, o) => t.game('backGuard', o);
// every visible button under `sel`: its gaps to the four window edges
const buttons = (t, sel) => t.page.evaluate((s) => [...document.querySelectorAll(s + ' button')].filter((e) => {
  const q = e.getBoundingClientRect(), cs = getComputedStyle(e);
  return q.width > 0 && q.height > 0 && cs.visibility !== 'hidden';
}).map((e) => {
  const q = e.getBoundingClientRect();
  return { id: e.id || e.dataset.nut || e.dataset.act || e.textContent.trim().slice(0, 14), w: q.width, l: q.left, r: innerWidth - q.right, t: q.top, b: innerHeight - q.bottom, vw: innerWidth };
}), sel);
function checkInsets(t, tag, list, { vertical = false } = {}) {
  t.expect(list.length > 0, `${tag}: some buttons to check`);
  for (const b of list) {
    const need = b.w > b.vw * WIDE ? WIDE_GAP : GUARD;
    t.expect(b.l >= need - 0.5 && b.r >= need - 0.5, `${tag}: ${b.id} (${Math.round(b.w)} px wide) clears both side strips by ${need} (left ${b.l.toFixed(0)}, right ${b.r.toFixed(0)})`);
    if (vertical) t.expect(b.t >= -0.5 && b.b >= -0.5, `${tag}: ${b.id} inside the window (top ${b.t.toFixed(0)}, bottom ${b.b.toFixed(0)})`);
  }
}
// the player's own turn to aim, with the rival's turn (if it went first) played out
async function humanAim(t) {
  await t.page.waitForFunction(() => { const s = window.__game.getState(), b = s.battle; return b && b.phase === 'aim' && b.teams[b.turn.team].human && !s.aiActive; }, null, { timeout: 30000 });
  await t.waitForStable();
}
// a press in the open sky above the battlefield: a user activation, which the guard needs before it may add a history entry
async function tapField(t) {
  const p = await t.page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight * 0.45 }));
  await t.page.mouse.click(p.x, p.y);
  await settle(t);
}
const battle = (t, extra = {}) => t.game('newGame', { mode: 'quick', levelId: 'gray', seed: 7, size: 3, rounds: 1, loadout: 'all', unlocked: ALL_NUTS, ...extra });

export const tests = [
  {
    name: 'android-01 HUD and menu buttons stay out of the Back-gesture strips',
    viewports: ['desktop'],
    async run(t) {
      await t.game('setState', { settings: { tutorial: false } });
      // without Android the layout is as it was: Throw! 10 px from the right edge of an upright phone
      await sizeTo(t, 412, 915);
      await battle(t);
      await t.waitForStable();
      const plain = (await buttons(t, '#hud')).find((b) => b.id === 'b-throw');
      t.expect(Math.abs(plain.r - 10) <= 1, `off Android Throw! keeps its place (right ${plain.r.toFixed(0)})`);

      await bg(t, { android: true });
      for (const [w, h] of [...SIZES, [360, 740]]) {
        const tag = `${w}x${h}`;
        await sizeTo(t, w, h);
        await t.game('scene', 'title');
        await t.waitForStable();
        checkInsets(t, `${tag} title`, await buttons(t, '#screens'));
        if (w === 863) await t.shot('android-title-863x256');
        await t.game('scene', 'quick');
        await settle(t);
        checkInsets(t, `${tag} quick battle`, await buttons(t, '#screens'));

        await battle(t);
        await t.waitForStable();
        const hud = await buttons(t, '#hud');
        t.equal(hud.filter((b) => ALL_NUTS.includes(b.id) || b.id === 'acorn').length, 7, `${tag}: all seven nuts in the bar`);
        checkInsets(t, `${tag} in play`, hud, { vertical: true });
        const bar = await t.page.evaluate(() => { const n = document.getElementById('nutbar'); return n.scrollWidth - n.clientWidth; });
        t.expect(bar <= 1, `${tag}: the nut bar shows every nut without scrolling (${bar} px over)`);
        await t.shot(`android-play-${tag}`);

        await t.game('scene', 'pause');
        await settle(t);
        checkInsets(t, `${tag} pause`, await buttons(t, '#screens'));
        await t.game('act', 'menu', 'settings');
        await settle(t);
        checkInsets(t, `${tag} settings`, await buttons(t, '#screens'));
        await t.game('resume');
      }
      await bg(t, { android: false });
    },
  },
  {
    name: 'android-02 one stray Back is caught while a battle is live',
    viewports: ['desktop'],
    async run(t) {
      // Put a page before the game so a Back that is not caught has somewhere to go.
      const url = t.page.url();
      await t.page.goto('about:blank');
      await t.page.goto(url, { waitUntil: 'load' });
      await t.page.waitForFunction(() => !!window.__game && window.__game.getState().ready, null, { timeout: 10000 });
      await t.game('setState', { settings: { tutorial: false, turnTimer: 0 } });
      await sizeTo(t, 412, 915);
      await battle(t);
      await humanAim(t);

      t.expect(!(await bg(t)).armed, 'off Android the guard never arms');
      await tapField(t);
      let g = await bg(t);
      t.expect(!g.armed && !g.onEntry, 'off Android a press adds no history entry');

      await bg(t, { android: true });
      t.expect(!(await bg(t)).armed, 'not armed before a press');
      await tapField(t);
      g = await bg(t);
      t.expect(g.armed && g.onEntry && g.arms === 1 && g.live, `a press in a live battle arms the guard ${JSON.stringify(g)}`);
      const before = await t.state();

      // Back in the middle of a pull: the pull is dropped and the aim goes back to where it was
      const c = { x: 206, y: 420 };
      await t.page.mouse.move(c.x, c.y);
      await t.page.mouse.down();
      await t.page.mouse.move(c.x - 60, c.y + 50, { steps: 4 });
      await t.page.mouse.move(c.x - 120, c.y + 90, { steps: 4 });
      const pulled = (await t.state()).battle;
      t.expect(JSON.stringify(pulled.teams[pulled.turn.team].aim) !== JSON.stringify(before.battle.teams[before.battle.turn.team].aim), 'the pull changed the aim');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      g = await bg(t);
      t.expect(g.caught === 1 && !g.armed && !g.onEntry, `the first Back is caught ${JSON.stringify(g)}`);
      // (on a phone the system takes the finger; here the mouse button is still down, and letting it go must not throw)
      await t.page.mouse.up();
      await settle(t, 300);
      let s = await t.state();
      t.equal([s.scene, s.screen, s.paused], ['battle', null, false], 'still in the battle, not paused (nothing runs by the clock on the player\'s own turn)');
      t.equal([s.battle.phase, s.battle.turn, s.battle.teams[s.battle.turn.team].stats.throws, s.battle.hash === before.battle.hash],
        ['aim', before.battle.turn, before.battle.teams[before.battle.turn.team].stats.throws, true], 'the battle is untouched: no throw went out');
      t.equal(s.battle.teams[s.battle.turn.team].aim, before.battle.teams[before.battle.turn.team].aim, 'the aim is back where it was');
      const call = await t.page.evaluate(() => { const e = document.getElementById('call'); return { text: e.textContent, on: e.classList.contains('show') }; });
      t.expect(call.on && /again to leave/.test(call.text), `the battle says how to leave (${JSON.stringify(call)})`);
      t.expect(/again to leave/.test(s.lastSaid), 'and says it aloud');
      await t.shot('back-caught', { wait: false });

      // With the turn timer on the clock runs, so a caught Back pauses the battle and the pause card says how to leave.
      await t.game('setState', { settings: { turnTimer: 60 } });
      await tapField(t);
      t.expect((await bg(t)).armed, 'the next press re-arms the guard');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      s = await t.state();
      t.equal([s.screen, s.paused, (await bg(t)).caught], ['pause', true, 2], 'a Back with the turn timer running pauses the battle');
      const note = await t.page.evaluate(() => { const e = document.querySelector('#screens .backnote'); return e ? e.textContent : ''; });
      t.expect(/again to leave/.test(note), `the pause card says how to leave (${note})`);
      await t.shot('back-paused');

      // Back closes an open card before anything else: on the pause card it resumes.
      await t.page.mouse.click(206, 120); // a press on the dimmed backdrop, which closes nothing
      await settle(t);
      t.expect((await bg(t)).armed, 'a press with the pause card open re-arms the guard');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      s = await t.state();
      t.equal([s.screen, s.paused, s.scene], [null, false, 'battle'], 'Back closed the pause card and the battle goes on');
      t.equal((await bg(t)).caught, 3, 'counted as a caught Back');

      // Unarmed, Back leaves as usual.
      t.expect(!(await bg(t)).armed, 'not armed again until the next press');
      await t.page.evaluate(() => { setTimeout(() => history.back(), 0); }); // the page goes away under the call, so let it return first
      await t.page.waitForURL('about:blank', { timeout: 5000 });
      t.equal(t.page.url(), 'about:blank', 'the next Back leaves the page');
    },
  },
  {
    name: 'android-03 the guard steps aside on the title screen and when the battle ends',
    viewports: ['desktop'],
    async run(t) {
      await t.game('setState', { settings: { tutorial: false, turnTimer: 0 } });
      await sizeTo(t, 915, 412);
      await bg(t, { android: true });
      await t.page.mouse.click(5, 5); // a press on the title screen
      await settle(t);
      let g = await bg(t);
      t.expect(!g.armed && !g.live && !g.onEntry, `the title screen never arms ${JSON.stringify(g)}`);
      const len = await t.page.evaluate(() => history.length);

      await battle(t);
      await humanAim(t);
      await tapField(t);
      t.expect((await bg(t)).armed, 'armed in a live battle');
      t.equal(await t.page.evaluate(() => history.length), len + 1, 'one entry added');

      await t.game('scene', 'title');
      await settle(t, 300);
      g = await bg(t);
      t.expect(!g.armed && !g.onEntry && !g.live, `the title screen disarms and steps off the entry ${JSON.stringify(g)}`);
      t.equal(g.caught, 0, 'stepping off is not counted as a caught Back');
      await t.page.mouse.click(5, 5);
      await settle(t);
      t.expect(!(await bg(t)).armed, 'a press on the title screen does not arm');

      await battle(t);
      await humanAim(t);
      await tapField(t);
      t.expect((await bg(t)).armed, 'armed in the next battle');
      await t.game('act', 'endRound', 0); // the player's family wins the only round
      await t.page.waitForFunction(() => window.__game.getState().screen === 'results', null, { timeout: 10000 });
      await settle(t, 300);
      g = await bg(t);
      t.expect(!g.armed && !g.onEntry && !g.live, `the end of the battle disarms ${JSON.stringify(g)}`);
      t.equal(g.caught, 0, 'still no caught Back');
      await t.page.mouse.click(5, 5);
      await settle(t);
      t.expect(!(await bg(t)).armed, 'a press on the results card does not arm');
      await bg(t, { android: false });
    },
  },
  {
    name: 'android-04 the battlefield repaints after the canvas context comes back',
    viewports: ['desktop'],
    async run(t) {
      await t.game('setState', { settings: { tutorial: false } });
      await battle(t);
      await t.waitForStable();
      const x = 600, y = Math.round(await t.game('act', 'surfaceY', x)) + 60; // a point of solid ground
      t.equal(await t.game('act', 'visualAlpha', x, y), 255, 'the ground is painted');
      const before = await t.game('canvasLoss');
      t.equal(before, { lost: false, recoveries: 0 }, 'no loss yet');
      // what a GPU-process restart leaves: the cached terrain blank, then the context lost and restored
      await t.page.evaluate(() => { const cv = window.__FS.renderer.terrain.cv; cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); window.__FS.renderer.trees.invalidate(); });
      t.equal(await t.game('act', 'visualAlpha', x, y), 0, 'the cached terrain is blank');
      await t.page.evaluate(() => document.getElementById('view').dispatchEvent(new Event('contextlost')));
      t.expect((await t.game('canvasLoss')).lost, 'contextlost noted');
      await t.page.evaluate(() => document.getElementById('view').dispatchEvent(new Event('contextrestored')));
      await t.waitForStable();
      const after = await t.game('canvasLoss');
      t.equal(after, { lost: false, recoveries: 1 }, 'one recovery');
      t.equal(await t.game('act', 'visualAlpha', x, y), 255, 'the terrain is painted again');
      const s = await t.state();
      t.equal([s.scene, s.screen], ['battle', null], 'still in the battle');
      await t.shot('after-context-restore');
    },
  },
];
