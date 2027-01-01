// 遊玩中的抬頭資訊：氣血、牽掛與方向、時辰、劍意與傷藥、互動提示、觸控按鈕。
// 原則：平靜時只淡一點，不整組消失。血量、要去哪裡、能按什麼，任何視口任何時候都看得到；直式、橫式、觸控只換位置。
import * as THREE from 'three';
import './hud.css';
import type { GameData } from '../data/schema.ts';
import { type Game, han } from '../game.ts';
import { type Act, HINT } from '../input.ts';
import { shichen } from '../sim/clock.ts';
import { exitOf } from '../sim/door.ts';
import { goalsOn } from '../sim/goals.ts';
import { Guide } from '../sim/guide.ts';
import { xpToNext } from '../sim/stats.ts';
import { bar, setBar, txt } from './bars.ts';
import { h, icon, key } from './dom.ts';

export class Hud {
  el: HTMLElement; vit: HTMLElement; quest: HTMLElement; private hp = bar('.hp'); private mp = bar('.mp'); private lv = h('div.lv.shadow'); private hour = h('span'); private exArrow = h('i.arw'); private exText = h('span'); /** 屋裡：出口在哪個方向、幾步遠 */ private exit = h('div.exit', null, this.exArrow, this.exText); private clock = h('div.clock.shadow', null, this.hour, this.exit);
  private qName = h('b'); private qText = h('span'); private qArrow = h('i.arw'); private qDist = h('span'); private qWay = h('div.way.hide', null, this.qArrow, this.qDist); private qid = 'main'; private qKey = ''; private goal: { x: number; z: number } | null = null; private goalT = 0; /** 箭頭沿走得通的路指，不直直指向牆或河 */ private guide: Guide | null = null; /** 剛更新的牽掛亮一陣子 */ private fresh = 0;
  private skill: HTMLElement; private skRing = h('div.ring.msk.m-ring'); private skIc = h('span'); private skCd = h('b.cd2.shadow'); private skCap = h('div.cap.shadow'); private tonic: HTMLElement; private tnIc = h('span'); private tnCap = h('div.cap.shadow'); private kitKey = '';
  prompt = h('button.prompt.hide'); mark = h('i.tgt.hide'); private promptKey = '';
  private stickEl: HTMLElement; private stickK = h('div.k.msk.m-blot'); private tbSkill: HTMLElement; private tbTonic: HTMLElement; private tbSwap: HTMLElement; private tbLock: HTMLElement; private tbIc = h('span'); private tbCd = h('i.cd'); private tbName = h('small'); private tbCount = h('small');
  private calmT = 0; /** 正在調息的劍意 */ private wait = ''; private g!: Game; private v = new THREE.Vector3(); private sig = new Map<HTMLElement, string>();

  constructor(private data: GameData, ...inside: HTMLElement[]) {
    this.vit = h('div.vit', null, this.hp.el, this.mp.el, this.lv); this.quest = h('div.quest.shadow.hide', null, this.qName, this.qText, this.qWay);
    const orb = (...k: Node[]) => h('div.orb', null, h('div.bg.msk.m-blot'), ...k); this.tonic = h('div.act.tonic', null, orb(this.tnIc), this.tnCap); this.skill = h('div.act.skill', null, orb(this.skRing, this.skIc, this.skCd), this.skCap);
    this.stickEl = h('div.stick.hide', null, h('div.a.msk.m-ring'), this.stickK);
    const b = (act: Act, cls: string, ...kid: (Node | string)[]) => { const e = h('button.tb' + cls, { 'aria-label': act }, ...kid); this.tap(e, () => { this.g.input.press(act); navigator.vibrate?.(8); }); return e; };
    const guard = h('button.tb', { 'aria-label': 'guard' }, '擋'); this.tap(guard, () => this.g.input.hold(true), () => this.g.input.hold(false));
    this.tbSkill = b('skill', '', this.tbIc, this.tbCd, this.tbName); this.tbTonic = b('drink', '.sm', '藥', this.tbCount); this.tbSwap = b('right', '.sm', '換'); this.tbLock = b('lock', '.sm', '鎖');
    const pad = h('div.touch', null, this.stickEl, b('light', '.big', '劍'), b('heavy', '', '重'), guard, b('dodge', '', '閃'), this.tbSkill, this.tbLock, this.tbTonic, this.tbSwap, b('bag', '.sm', '囊'));
    this.el = h('div.hud.hide', null, ...inside, this.vit, this.clock, this.quest, h('div.kit', null, this.tonic, this.skill), this.mark, this.prompt, pad); this.prompt.addEventListener('click', () => this.g.interact());
  }
  private tap(e: HTMLElement, dn: () => void, up?: () => void) { e.addEventListener('touchstart', q => { q.preventDefault(); e.classList.add('dn'); dn(); }, { passive: false }); for (const k of ['touchend', 'touchcancel']) e.addEventListener(k, () => { e.classList.remove('dn'); up?.(); }); }
  attach(g: Game) { this.g = g; g.input.onStick = s => { this.stickEl.classList.toggle('hide', !s); if (!s) return; this.stickEl.style.left = s.x + 'px'; this.stickEl.style.top = s.y + 'px'; this.stickK.style.transform = `translate(${s.dx * 3.6}rem,${s.dy * 3.6}rem)`; }; }
  /** 換了輸入裝置：按鍵名稱要跟著換。 */
  device() { this.promptKey = this.kitKey = ''; }
  show(on: boolean) { this.el.classList.toggle('hide', !on); if (!on) this.setPrompt(null); }

  update(dt: number, g: Game, busy: boolean) {
    const s = g.core.state, st = g.core.stats, fight = !!g.battle?.inCombat;
    setBar(this.hp, s.hp / st.hp, dt); setBar(this.mp, s.mp / st.mp, dt); txt(this.hp.num, `${s.hp}／${st.hp}`); txt(this.mp.num, `${s.mp}／${st.mp}`); txt(this.lv, `第${han(s.level)}重　${Number.isFinite(xpToNext(s.level)) ? `${s.xp}／${xpToNext(s.level)}` : '圓滿'}`); txt(this.hour, shichen(s.clock)); this.drawExit(g);
    this.calmT = fight || s.hp < st.hp * 0.995 || s.mp < st.mp * 0.6 ? 0 : this.calmT + dt; this.el.classList.toggle('peace', this.calmT > 3.5); this.el.classList.toggle('fight', fight);
    this.drawKit(g); this.drawQuest(dt, g, fight || busy); this.setPrompt(g.target);
  }
  // ---------- 出口 ----------
  /** 每間屋子都一樣：時辰底下一行，指著出口、寫幾步遠。站到門口時由互動提示接手。 */
  private drawExit(g: Game) {
    const q = exitOf(g.zone), at = q && g.target?.kind === 'portal' && g.target.id === q.id; this.el.classList.toggle('room', !!q); this.exit.classList.toggle('off', !q || !!at); if (!q) return;
    this.point(this.exArrow, q.pos[0], q.pos[1]); txt(this.exText, `${q.verb}　${Math.round(Math.hypot(q.pos[0] - g.dir.heroAt.x, q.pos[1] - g.dir.heroAt.z))} 步`);
  }
  /** 把箭頭轉向世界上的一點（以目前鏡頭為準，上方是畫面深處）。 */
  private point(e: HTMLElement, x: number, z: number) {
    const y = this.g.dir.rig.yaw, p = this.g.dir.heroAt, dx = x - p.x, dz = z - p.z, right = dx * Math.cos(y) - dz * Math.sin(y), fwd = -dx * Math.sin(y) - dz * Math.cos(y); e.style.transform = `rotate(${Math.round(Math.atan2(right, fwd) * 57.3)}deg)`;
  }
  // ---------- 牽掛 ----------
  /** 改追另一條牽掛；結束了就回到主線。 */
  track(id: string) { this.qid = id; this.qKey = ''; this.fresh = 14; }
  private drawQuest(dt: number, g: Game, hush: boolean) {
    const s = g.core.state, now = (k: string) => { const q = this.data.quests[k], st = q?.stages[s.quests[k] ?? '']; return st && !st.end ? { q: q!, st } : null; }; let cur = now(this.qid); if (!cur && this.qid !== 'main') { this.qid = 'main'; cur = now('main'); }
    this.quest.classList.toggle('hide', !cur || hush); this.fresh = Math.max(0, this.fresh - dt); this.quest.classList.toggle('calm', this.fresh <= 0); if (!cur) return;
    const k = this.qid + s.quests[this.qid]; if (k !== this.qKey) { this.qKey = k; this.goalT = 0; this.qName.replaceChildren(h('i'), cur.q.name); this.qText.textContent = cur.st.text; }
    const p = g.dir.heroAt; if ((this.goalT -= dt) <= 0) { this.goalT = 0.4; const l = goalsOn(this.data, s, s.zone).filter(q => q.quest === this.qid); this.goal = l.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] ?? null; }
    const sp = g.battle!.space; if (this.guide?.space !== sp) this.guide = new Guide(sp, g.zone.bounds);
    const t = this.goal, d = t ? Math.hypot(t.x - p.x, t.z - p.z) : 0; this.qWay.classList.toggle('hide', !t || d < 2.4); if (!t || d < 2.4) return;
    const w = this.guide.step(p.x, p.z, t.x, t.z, dt); this.point(this.qArrow, w.x, w.z); txt(this.qDist, `${Math.round(w.d)} 步`);
  }
  // ---------- 劍意與傷藥 ----------
  private drawKit(g: Game) {
    const s = g.core.state, b = g.battle, id = s.activeSkill, sk = this.data.skills[id]!, cd = b?.cooldownLeft(id) ?? 0, full = Math.max(0.1, sk.cooldown + (b?.mod('cooldown', id) ?? 0)), t = b?.bestTonic() ?? null, n = t ? (s.inventory[t] ?? 0) : 0, K = HINT[g.input.device], own = Object.keys(s.skills).length, k = `${id}|${t}|${n}|${own}`;
    if (k !== this.kitKey) { this.kitKey = k; this.skIc.replaceChildren(icon(sk.element)); this.skCap.replaceChildren(key(K.skill!), sk.name, h('small', null, `真氣 ${sk.mp}`)); this.tnIc.replaceChildren(...(t ? [icon(this.data.items[t]!.icon)] : [])); this.tnCap.replaceChildren(key(K.drink!), ...(t ? [this.data.items[t]!.name, h('small', null, `×${n}`)] : ['無藥'])); this.tbIc.replaceChildren(icon(sk.element)); this.tbName.textContent = sk.name; this.tbCount.textContent = t ? `×${n}` : ''; this.tonic.classList.toggle('dim', !t); this.tbTonic.classList.toggle('dim', !t); this.tbSwap.classList.toggle('none', own < 2); }
    this.skRing.style.setProperty('--k', `${Math.round((1 - cd / full) * 100)}%`); this.tbCd.style.setProperty('--k', `${Math.round(cd / full * 100)}%`); txt(this.skCd, cd > 0.05 ? String(Math.ceil(cd)) : ''); const off = s.mp < sk.mp || cd > 0; this.skill.classList.toggle('dim', off); this.tbSkill.classList.toggle('dim', off);
    if (this.wait && this.wait === id && cd <= 0) { this.fx('skill', 'ready'); if (b?.inCombat) g.audio.ui('ready'); } this.wait = cd > 0 ? id : '';
    this.tbLock.classList.toggle('none', !b?.foes.some(f => f.state !== 'dead' && f.state !== 'yield' && f.def?.brain !== 'dummy' && Math.hypot(f.x - b.player.x, f.z - b.player.z) < 17));
  }
  /** 按下去的回應：用出來了亮一下，用不出來就搖頭，調息完了再亮一圈。 */
  fx(what: 'skill' | 'drink' | 'mp', k: 'cast' | 'deny' | 'ready') { for (const e of { skill: [this.skill, this.tbSkill], drink: [this.tonic, this.tbTonic], mp: [this.mp.el] }[what]) { e.classList.remove('cast', 'deny', 'ready'); void e.offsetWidth; e.classList.add(k); } }
  // ---------- 互動提示 ----------
  /** 橫在畫面上方的大字（新的牽掛、地名）；亮著的時候提示讓到底下，不疊在一起。 */
  cards: HTMLElement[] = [];
  /** 一次只有一個提示，寫明按什麼、做什麼。沒有對象時連文字一起清掉，不留一個看得到卻按不動的提示。 */
  private setPrompt(tg: Game['target']) {
    const dev = this.g.input.device, k = tg ? tg.kind + tg.id + dev : ''; if (k !== this.promptKey) { this.promptKey = k; this.prompt.replaceChildren(...(tg ? [key(dev === 'touch' ? '點' : HINT[dev].interact!), tg.verb ? `${tg.verb}　${tg.label}` : tg.label] : [])); }
    this.prompt.classList.toggle('hide', !tg); if (!tg) { this.mark.classList.add('hide'); return; }
    // 鍵鼠與手把：跟著目標頭上走，但整塊夾在畫面內。觸控：固定在拇指搆得到、按鈕不擋的地方，另在目標頭上點一個記號。
    const q = this.g.dir.project(this.v.set(tg.x, tg.y, tg.z)), W = innerWidth, H = innerHeight, tall = H > W, e = this.prompt, hw = e.offsetWidth / 2 + 10, eh = e.offsetHeight; let x = q.x, y = q.y - 6;
    if (dev === 'touch') { const sw = this.rect('.tb[aria-label=right]'); /* 不壓到右手的按鈕；「換」學到第二式才有 */ x = tall ? Math.min(W / 2, (sw.width ? sw.left : W * 2) - hw - 4) : Math.min(W * 0.47, this.rect('.tb[aria-label=dodge]').left - hw - 4); y = tall ? this.rect('.tb[aria-label=drink]').top - 12 : H * 0.8; } else if (tg.kind === 'portal' && this.g.zone.kind === 'interior') {
      x = W / 2; y = H * .87;
    } else if (!q.on) { x = W / 2; y = H * 0.76; }
    x = Math.max(hw, Math.min(W - hw, x)); y = Math.max(eh + 10, Math.min(H * 0.9, y)); if (dev !== 'touch') for (const r of [this.vit, this.quest, ...this.cards.filter(c => !c.classList.contains('hide'))].map(c => c.getBoundingClientRect())) if (r.height && x - hw < r.right && x + hw > r.left && y - eh < r.bottom + 6) y = Math.max(y, r.bottom + eh + 14);
    this.at(e, x, y); this.mark.classList.toggle('hide', dev !== 'touch' || !q.on); if (dev === 'touch') this.at(this.mark, q.x, q.y);
  }
  private at(e: HTMLElement, x: number, y: number) { const s = `${Math.round(x)},${Math.round(y)}`; if (this.sig.get(e) === s) return; this.sig.set(e, s); e.style.left = Math.round(x) + 'px'; e.style.top = Math.round(y) + 'px'; }
  private rect(sel: string) { return this.el.querySelector(sel)!.getBoundingClientRect(); }
}
