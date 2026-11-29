/**
 * Petalunda board renderer — every petal, ripple and dewdrop is drawn
 * procedurally on canvas. No image assets anywhere.
 *
 * Interaction model: press a cell to PREVIEW (ghost arrows show where every
 * seed will glide), release to drop the dew pebble for real.
 */
import type { LevelDef, GameState, RippleEvent } from '../core/types.ts';
import { applyRipple, makeHelper, compassFrom } from '../core/rules.ts';
import { petalColor, zoneTheme, hexToRgba, Ease } from './theme.ts';
import { audio } from '../audio/audio.ts';

interface Tween {
  t0: number;
  dur: number;
  update: (k: number) => void;
  complete?: () => void;
  done: boolean;
}

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number;
  color: string; kind: 'petal' | 'spark' | 'dust';
  rot: number; vr: number; grav: number;
}

interface VisSeed {
  idx: number;
  x: number; y: number;      // current pixel position
  color: number;
  alive: boolean;
  scale: number;
  squash: number;            // 1 = round; >1 stretched along motion
  displayColor: string;      // interpolated during dye transitions
  fromColor: string;
  dyeK: number;              // 0..1 color blend
}

interface FlowerVis {
  pos: number;
  color: number;
  twin: boolean;
  charged: boolean;
  bloomed: boolean;
  bloomK: number;            // 0..1 growth animation
  phase: number;             // sway phase
  popT: number;              // time of bloom for staggered delay
}

interface RippleVis {
  x: number; y: number;
  r: number; maxR: number;
  alpha: number;
}

export interface BoardCallbacks {
  onCommitStart?: () => void;
  onCommitEnd?: (won: boolean, lost: boolean) => void;
}

export class BoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private level: LevelDef | null = null;
  private state: GameState | null = null;
  private helper: ReturnType<typeof makeHelper> | null = null;
  private zone = 0;
  private skin = 0;

  private tweens: Tween[] = [];
  private particles: Particle[] = [];
  private ripples: RippleVis[] = [];
  private flowers: FlowerVis[] = [];
  private seedsVis: VisSeed[] = [];

  private cellPx = 0;
  private originX = 0;
  private originY = 0;
  private raf = 0;
  private running = false;
  private interactive = false;
  private time = 0;

  // preview state
  private pressing = false;
  private previewCell = -1;
  private previewTargets: Map<number, { x: number; y: number; dirs: number[]; paths: number[][] }> | null = null;

  private cb: BoardCallbacks = {};
  private hitTest = (e: PointerEvent): number => -1;
  private commitFn: ((cell: number) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, cb: BoardCallbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.cb = cb;
    this.bindInput();
  }

  // ------------------------------------------------------------- layout
  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    // Canvas not laid out yet (screen hidden) — never shrink to zero,
    // negative cell sizes would break the render loop.
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.level) return;
    const pad = 14;
    const size = Math.min(w, h) - pad * 2;
    if (size <= 10) return;
    this.cellPx = size / Math.max(this.level.w, this.level.h);
    this.originX = (w - this.cellPx * this.level.w) / 2;
    this.originY = (h - this.cellPx * this.level.h) / 2;
  }

  private cx(cell: number): number {
    return this.originX + (cell % this.level!.w) * this.cellPx + this.cellPx / 2;
  }
  private cy(cell: number): number {
    return this.originY + Math.floor(cell / this.level!.w) * this.cellPx + this.cellPx / 2;
  }

  // ------------------------------------------------------------- lifecycle
  load(level: LevelDef, state: GameState, zone: number, skin: number): void {
    this.level = level;
    this.state = state;
    this.helper = makeHelper(level);
    this.zone = zone;
    this.skin = skin;
    this.tweens = [];
    this.particles = [];
    this.ripples = [];
    this.flowers = level.patches.map(([pos, color, twin], i) => ({
      pos, color, twin: twin === 1,
      charged: state.patches[i].charged,
      bloomed: state.patches[i].bloomed,
      bloomK: state.patches[i].bloomed ? 1 : 0,
      phase: (pos * 2.399) % (Math.PI * 2),
      popT: 0,
    }));
    this.seedsVis = state.seeds.map((s, i) => ({
      idx: i, x: 0, y: 0, color: s.color, alive: s.alive,
      scale: 0, squash: 1, displayColor: petalColor(s.color).base,
      fromColor: petalColor(s.color).base, dyeK: 1,
    }));
    this.resize();
    this.syncSeedsToState(true);
    this.interactive = true;
    // entrance: seeds pop in
    this.seedsVis.forEach((s, i) => {
      s.scale = 0;
      this.addTween(300 + i * 60, 460, (k) => { s.scale = Ease.outBack(k); });
    });
    this.start();
  }

  private syncSeedsToState(instant = false): void {
    if (!this.state) return;
    this.state.seeds.forEach((s, i) => {
      const v = this.seedsVis[i];
      if (!v) return;
      v.alive = s.alive;
      v.color = s.color;
      const tx = this.cx(s.pos);
      const ty = this.cy(s.pos);
      if (instant) {
        v.x = tx; v.y = ty;
        v.displayColor = petalColor(s.color).base;
        v.dyeK = 1;
      }
    });
  }

  setSkin(skin: number): void { this.skin = skin; }
  setInteractive(on: boolean): void { this.interactive = on; this.previewCell = -1; this.pressing = false; }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      try {
        this.time = now;
        this.resize();
        this.tick(now);
        this.draw(now);
      } catch (err) {
        // a single bad frame must never kill the garden
        console.error('render error', err);
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  // ------------------------------------------------------------- tweens
  private addTween(delay: number, dur: number, update: (k: number) => void, complete?: () => void): Promise<void> {
    return new Promise((resolve) => {
      this.tweens.push({
        t0: performance.now() + delay,
        dur,
        update,
        complete: () => { complete?.(); resolve(); },
        done: false,
      });
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.tweens.push({
        t0: performance.now() + ms, dur: 0,
        update: () => {},
        complete: () => resolve(),
        done: false,
      });
    });
  }

  private tick(now: number): void {
    for (const tw of this.tweens) {
      if (tw.done) continue;
      if (now < tw.t0) continue;
      const raw = tw.dur <= 0 ? 1 : Math.min(1, (now - tw.t0) / tw.dur);
      tw.update(raw);
      if (raw >= 1) {
        tw.done = true;
        tw.complete?.();
      }
    }
    this.tweens = this.tweens.filter((t) => !t.done);

    // particles
    for (const p of this.particles) {
      p.life += 16;
      p.x += p.vx; p.y += p.vy;
      p.vy += p.grav;
      p.rot += p.vr;
      p.vx *= 0.985; p.vy *= 0.985;
    }
    this.particles = this.particles.filter((p) => p.life < p.maxLife);
    // ripples
    for (const r of this.ripples) {
      r.r += (r.maxR - r.r) * 0.09 + 0.6;
      r.alpha *= 0.955;
    }
    this.ripples = this.ripples.filter((r) => r.alpha > 0.02);
  }

  // ------------------------------------------------------------- input
  private bindInput(): void {
    const cellOf = (e: PointerEvent): number => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (!this.level) return -1;
      const gx = Math.floor((x - this.originX) / this.cellPx);
      const gy = Math.floor((y - this.originY) / this.cellPx);
      if (gx < 0 || gy < 0 || gx >= this.level.w || gy >= this.level.h) return -1;
      return gy * this.level.w + gx;
    };
    this.hitTest = cellOf;

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.interactive || !this.level || !this.state) return;
      const cell = cellOf(e);
      if (cell < 0) return;
      this.pressing = true;
      this.previewCell = cell;
      this.buildPreview(cell);
      audio.tap();
      e.preventDefault();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.pressing || !this.interactive) return;
      const cell = cellOf(e);
      if (cell !== this.previewCell && cell >= 0) {
        this.previewCell = cell;
        this.buildPreview(cell);
      }
    });
    const cancel = () => { this.pressing = false; this.previewCell = -1; this.previewTargets = null; };
    this.canvas.addEventListener('pointerleave', cancel);
    this.canvas.addEventListener('pointercancel', cancel);
    this.canvas.addEventListener('pointerup', (e) => {
      if (!this.pressing || !this.interactive) { cancel(); return; }
      const cell = cellOf(e);
      this.pressing = false;
      this.previewTargets = null;
      if (cell === this.previewCell && cell >= 0 && this.commitFn) {
        const fn = this.commitFn;
        this.previewCell = -1;
        fn(cell);
      } else {
        this.previewCell = -1;
      }
    });
  }

  onCommit(fn: (cell: number) => void): void { this.commitFn = fn; }

  /** Silent simulation for the press-preview. */
  private buildPreview(cell: number): void {
    if (!this.level || !this.state) return;
    const res = applyRipple(this.level, this.state, cell, this.helper, false);
    const map = new Map<number, { x: number; y: number; dirs: number[]; paths: number[][] }>();
    const finalPos = res.state.seeds.map((s) => s.pos);
    this.state.seeds.forEach((s, i) => {
      if (!s.alive) return;
      const moved = res.state.seeds[i].alive;
      void moved;
      const path: number[] = [];
      // reconstruct the straight ray for arrow drawing
      const w = this.level!.w;
      const ex = cell % w, ey = Math.floor(cell / w);
      const sx = s.pos % w, sy = Math.floor(s.pos / w);
      const dir = compassFrom(ex, ey, sx, sy);
      if (dir >= 0) {
        const dx = Math.sign(sx - ex) || 0;
        const dy = Math.sign(sy - ey) || 0;
        let x = sx, y = sy;
        path.push(y * w + x);
        while (x >= 0 && x < w && y >= 0 && y < w) {
          x += dx; y += dy;
          if (x < 0 || x >= w || y < 0 || y >= w) break;
          path.push(y * w + x);
        }
      }
      map.set(i, {
        x: this.cx(finalPos[i]), y: this.cy(finalPos[i]),
        dirs: dir >= 0 ? [dir] : [],
        paths: [path],
      });
    });
    this.previewTargets = map;
  }

  // ------------------------------------------------------------- commit
  /** Play one drop with full animation. Returns when the board settles. */
  async commit(cell: number): Promise<void> {
    if (!this.level || !this.state) return;
    this.interactive = false;
    this.cb.onCommitStart?.();

    const res = applyRipple(this.level, this.state, cell, this.helper, true);
    const events = res.events;
    const px = this.cx(cell);
    const py = this.cy(cell);

    // 1. droplet falls
    const dropY = { y: py - this.cellPx * 3.2 };
    await this.addTween(0, 170, (k) => {
      dropY.y = (py - this.cellPx * 3.2) + (this.cellPx * 3.2) * Ease.inCubic(k);
    });
    audio.drop();
    // 2. splash ripple
    this.ripples.push({ x: px, y: py, r: this.cellPx * 0.2, maxR: this.cellPx * 4.2, alpha: 0.55 });
    this.ripples.push({ x: px, y: py, r: this.cellPx * 0.1, maxR: this.cellPx * 2.6, alpha: 0.4 });
    this.spawnParticles(px, py, 10, '#BFE8FF', 'spark', 1.6);
    await this.wait(60);

    // 3. seed glides
    const pathEvents = events.filter((e) => e.type === 'path') as Extract<RippleEvent, { type: 'path' }>[];
    const teleports = events.filter((e) => e.type === 'teleport') as Extract<RippleEvent, { type: 'teleport' }>[];
    const dyes = events.filter((e) => e.type === 'dye') as Extract<RippleEvent, { type: 'dye' }>[];
    const bumps = events.filter((e) => e.type === 'bump') as Extract<RippleEvent, { type: 'bump' }>[];
    const lilies = events.filter((e) => e.type === 'lily') as Extract<RippleEvent, { type: 'lily' }>[];
    const promises: Promise<void>[] = [];

    for (const ev of pathEvents) {
      const v = this.seedsVis[ev.seed];
      if (!v) continue;
      const cells = ev.cells;
      const segs: { from: number; to: number; jump: boolean }[] = [];
      for (let i = 0; i < cells.length - 1; i++) {
        const a = cells[i], b = cells[i + 1];
        const adjacent = Math.abs((a % this.level!.w) - (b % this.level!.w)) <= 1 &&
          Math.abs(Math.floor(a / this.level!.w) - Math.floor(b / this.level!.w)) <= 1;
        segs.push({ from: a, to: b, jump: !adjacent });
      }
      const w = this.level!.w;
      const totalDist = segs.reduce((acc, s) => acc + (s.jump ? 0.6 : Math.max(
        Math.abs((s.from % w) - (s.to % w)), Math.abs(Math.floor(s.from / w) - Math.floor(s.to / w)))), 0);
      const dur = Math.min(760, 180 + totalDist * 85);
      audio.slide(totalDist);
      promises.push(this.addTween(0, dur, (k) => {
        const eek = Ease.inOutCubic(k);
        // position along the polyline
        let idxF = eek * segs.length;
        const segI = Math.min(segs.length - 1, Math.floor(idxF));
        const segK = Math.min(1, idxF - segI);
        const seg = segs[segI];
        const ax = this.cx(seg.from), ay = this.cy(seg.from);
        const bx = this.cx(seg.to), by = this.cy(seg.to);
        if (seg.jump && segK < 0.5) {
          const kk = segK * 2;
          v.x = ax; v.y = ay;
          v.scale = 1 - kk * 0.85;
        } else if (seg.jump) {
          const kk = (segK - 0.5) * 2;
          v.x = bx; v.y = by;
          v.scale = 0.15 + kk * 0.85;
        } else {
          v.x = ax + (bx - ax) * segK;
          v.y = ay + (by - ay) * segK;
          v.scale = 1;
        }
        v.squash = 1 + Math.sin(Math.PI * (idxF % 1)) * 0.12;
        // trail sparkles
        if (Math.random() < 0.3) {
          this.spawnParticles(v.x, v.y, 1, petalColor(v.color).light, 'spark', 0.7);
        }
      }));
      // teleport swirls
      for (const tp of teleports.filter((t) => t.seed === ev.seed)) {
        this.spawnParticles(this.cx(tp.from), this.cy(tp.from), 8, '#9BD4E8', 'spark', 1.2);
        this.spawnParticles(this.cx(tp.to), this.cy(tp.to), 8, '#9BD4E8', 'spark', 1.2);
        audio.teleport();
      }
    }
    // dye color transitions
    for (const d of dyes) {
      const v = this.seedsVis[d.seed];
      if (!v) continue;
      audio.dye();
      v.fromColor = v.displayColor;
      promises.push(this.addTween(120, 260, (k) => {
        v.displayColor = blendHex(v.fromColor, petalColor(d.color).base, k);
        v.dyeK = 1;
      }));
      this.spawnParticles(this.cx(d.cell), this.cy(d.cell), 6, petalColor(d.color).base, 'spark', 1.0);
    }
    // bump feedback
    for (const b of bumps) {
      const v = this.seedsVis[b.seed];
      if (!v) continue;
      audio.bump();
      this.spawnParticles(this.cx(b.cell), this.cy(b.cell), 5, '#C9BBA5', 'dust', 0.8);
      promises.push(this.addTween(0, 200, (k) => {
        v.scale = 1 + Math.sin(Math.PI * k) * 0.18;
      }));
    }
    for (const l of lilies) {
      this.spawnParticles(this.cx(l.cell), this.cy(l.cell), 6, '#8FD48A', 'petal', 1.0);
    }

    await Promise.all(promises);

    // 4. adopt the new logical state
    this.state = res.state;
    this.syncSeedsToState(true);

    // 5. blooms
    const blooms = events.filter((e) => e.type === 'bloom') as Extract<RippleEvent, { type: 'bloom' }>[];
    const charges = events.filter((e) => e.type === 'charge') as Extract<RippleEvent, { type: 'charge' }>[];
    let combo = 0;
    const bloomPromises: Promise<void>[] = [];
    for (const b of blooms) {
      const fl = this.flowers.find((f) => f.pos === b.cell);
      const vi = this.seedsVis[b.seed];
      if (vi) vi.alive = false;
      const delay = combo * 110;
      audio.bloom(combo);
      combo++;
      if (fl) {
        fl.bloomed = true;
        fl.popT = this.time + delay;
        bloomPromises.push(this.addTween(delay, 520, (k) => { fl.bloomK = Ease.outBack(k); }));
      }
      bloomPromises.push(this.addTween(delay, 480, (k) => {
        if (vi) { vi.scale = 1 - Ease.inCubic(k); }
      }));
      // petal burst
      this.addTween(delay, 10, () => {}, () => {
        this.spawnParticles(this.cx(b.cell), this.cy(b.cell), 14, petalColor(b.color).base, 'petal', 2.0);
        this.spawnParticles(this.cx(b.cell), this.cy(b.cell), 8, petalColor(b.color).light, 'spark', 1.4);
        this.ripples.push({ x: this.cx(b.cell), y: this.cy(b.cell), r: 4, maxR: this.cellPx * 1.9, alpha: 0.5 });
      });
    }
    for (const c of charges) {
      const fl = this.flowers.find((f) => f.pos === c.cell);
      const vi = this.seedsVis[c.seed];
      if (vi) vi.alive = false;
      audio.charge();
      if (fl) {
        fl.charged = true;
        bloomPromises.push(this.addTween(0, 420, (k) => { fl.bloomK = Math.max(fl.bloomK, 0.45 * Ease.outBack(k)); }));
      }
      bloomPromises.push(this.addTween(0, 380, (k) => { if (vi) vi.scale = 1 - Ease.inCubic(k); }));
    }
    await Promise.all(bloomPromises);

    const lost = !res.won && res.state.drops >= (this.level.budget ?? 99);
    this.cb.onCommitEnd?.(res.won, lost);
    if (!res.won && !lost) this.interactive = true;
  }

  /** Instantly restore a state (undo / restart). */
  restore(state: GameState): void {
    this.state = state;
    this.tweens = [];
    this.flowers.forEach((f, i) => {
      const p = state.patches[i];
      f.charged = p.charged;
      f.bloomed = p.bloomed;
      f.bloomK = p.bloomed ? 1 : 0;
    });
    this.syncSeedsToState(true);
    this.seedsVis.forEach((s) => { s.scale = 1; });
    this.interactive = true;
  }

  getState(): GameState | null { return this.state; }

  /** Hint pulse on a cell. */
  async hintPulse(cell: number): Promise<void> {
    let pulse = 0;
    for (let i = 0; i < 3; i++) {
      await this.addTween(0, 600, (k) => { pulse = k; });
    }
    void pulse;
    this.ripples.push({ x: this.cx(cell), y: this.cy(cell), r: 4, maxR: this.cellPx * 2.2, alpha: 0.8 });
    this.spawnParticles(this.cx(cell), this.cy(cell), 16, '#FFE9A8', 'spark', 1.6);
  }

  celebrate(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    for (let i = 0; i < 60; i++) {
      const colors = ['#FF7A9C', '#FFC94D', '#5BC8FF', '#B48CFF', '#8FD48A'];
      this.spawnParticles(
        Math.random() * w, -10 - Math.random() * h * 0.3,
        1, colors[i % colors.length], 'petal', 2.6 + Math.random(),
      );
    }
  }

  // ------------------------------------------------------------- particles
  private spawnParticles(x: number, y: number, n: number, color: string, kind: Particle['kind'], power: number): void {
    if (this.particles.length > 320) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.4 + Math.random() * 1.6) * power;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - power * 0.4,
        life: 0, maxLife: 500 + Math.random() * 700,
        size: (kind === 'petal' ? 5 : 3) + Math.random() * 4,
        color, kind,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.2,
        grav: kind === 'dust' ? 0.01 : 0.025,
      });
    }
  }

  // ------------------------------------------------------------- drawing
  private draw(now: number): void {
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    if (!this.level || this.cellPx <= 2) return;
    const theme = zoneTheme(this.zone);
    const cs = this.cellPx;

    // panel
    const pad = cs * 0.34;
    roundRect(ctx, this.originX - pad, this.originY - pad,
      cs * this.level.w + pad * 2, cs * this.level.h + pad * 2, cs * 0.42);
    ctx.fillStyle = theme.board;
    ctx.shadowColor = 'rgba(60,60,80,0.18)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.stroke();

    // cells + special tiles
    for (let gy = 0; gy < this.level.h; gy++) {
      for (let gx = 0; gx < this.level.w; gx++) {
        const i = gy * this.level.w + gx;
        const x = this.originX + gx * cs;
        const y = this.originY + gy * cs;
        // checker tint
        roundRect(ctx, x + cs * 0.06, y + cs * 0.06, cs * 0.88, cs * 0.88, cs * 0.18);
        ctx.fillStyle = (gx + gy) % 2 === 0 ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.28)';
        ctx.fill();
        this.drawTile(ctx, i, x, y, cs, now);
      }
    }

    // patches (below seeds)
    for (const f of this.flowers) {
      this.drawFlower(ctx, f, cs, now);
    }

    // preview
    if (this.pressing && this.previewCell >= 0 && this.previewTargets) {
      this.drawPreview(ctx, cs, now);
    }

    // seeds
    for (const v of this.seedsVis) {
      if (!v.alive || v.scale <= 0.01) continue;
      this.drawSeed(ctx, v, cs);
    }

    // ripples
    for (const r of this.ripples) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(140,200,235,${r.alpha})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(190,230,250,${r.alpha * 0.7})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // particles
    for (const p of this.particles) {
      const k = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, Math.min(1, k * 1.4));
      if (p.kind === 'petal') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'spark') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * k * 0.6 + 1, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.4 - k * 0.4), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha *= 0.5;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawTile(ctx: CanvasRenderingContext2D, i: number, x: number, y: number, cs: number, now: number): void {
    const lv = this.level!;
    const cx = x + cs / 2, cy = y + cs / 2;
    if (lv.rocks.includes(i)) {
      // stone
      const seed = (i * 7919) % 97 / 97;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((seed - 0.5) * 0.4);
      roundRect(ctx, -cs * 0.36, -cs * 0.32, cs * 0.72, cs * 0.64, cs * 0.22);
      ctx.fillStyle = '#A8A29A';
      ctx.fill();
      roundRect(ctx, -cs * 0.36, -cs * 0.32, cs * 0.72, cs * 0.3, cs * 0.2);
      ctx.fillStyle = '#C4BFB6';
      ctx.fill();
      ctx.fillStyle = 'rgba(120,150,90,0.5)';
      ctx.beginPath();
      ctx.arc(-cs * 0.12 + seed * cs * 0.2, cs * 0.1, cs * 0.07, 0, Math.PI * 2);
      ctx.arc(cs * 0.16 - seed * cs * 0.1, -cs * 0.08, cs * 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (lv.lilies.includes(i)) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i * 1.7) % 6.28);
      ctx.beginPath();
      ctx.ellipse(0, 0, cs * 0.4, cs * 0.4, 0, 0.35, Math.PI * 2 - 0.35);
      ctx.fillStyle = '#79C97B';
      ctx.fill();
      ctx.strokeStyle = '#5BA85F';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    } else if (lv.moons.includes(i)) {
      roundRect(ctx, x + cs * 0.1, y + cs * 0.1, cs * 0.8, cs * 0.8, cs * 0.2);
      ctx.fillStyle = 'rgba(230,235,255,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,160,220,0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // crescent
      ctx.beginPath();
      ctx.arc(cx + cs * 0.04, cy, cs * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#8E9BD8';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + cs * 0.11, cy - cs * 0.03, cs * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(230,235,255,1)';
      ctx.fill();
    } else if (lv.dyes.some((d) => d[0] === i)) {
      const dye = lv.dyes.find((d) => d[0] === i)!;
      const col = petalColor(dye[1]);
      roundRect(ctx, x + cs * 0.12, y + cs * 0.12, cs * 0.76, cs * 0.76, cs * 0.18);
      ctx.fillStyle = hexToRgba(col.base, 0.28);
      ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = hexToRgba(col.deep, 0.85);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      // droplet
      ctx.beginPath();
      ctx.moveTo(cx, cy - cs * 0.16);
      ctx.quadraticCurveTo(cx + cs * 0.14, cy + cs * 0.02, cx, cy + cs * 0.13);
      ctx.quadraticCurveTo(cx - cs * 0.14, cy + cs * 0.02, cx, cy - cs * 0.16);
      ctx.fillStyle = col.base;
      ctx.fill();
    } else if (this.helper?.whirlOf.has(i)) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(now / 900 + i);
      ctx.strokeStyle = 'rgba(90,160,200,0.9)';
      ctx.lineWidth = 2.5;
      for (let arm = 0; arm < 3; arm++) {
        ctx.beginPath();
        for (let t = 0; t < 1; t += 0.1) {
          const ang = t * Math.PI * 1.2 + (arm * Math.PI * 2) / 3;
          const r = cs * 0.08 + t * cs * 0.3;
          const px = Math.cos(ang) * r, py = Math.sin(ang) * r;
          if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawFlower(ctx: CanvasRenderingContext2D, f: FlowerVis, cs: number, now: number): void {
    const x = this.cx(f.pos), y = this.cy(f.pos);
    const col = petalColor(f.color);
    // soil
    ctx.beginPath();
    ctx.ellipse(x, y + cs * 0.04, cs * 0.3, cs * 0.26, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(122,94,66,0.22)';
    ctx.fill();
    // ring
    ctx.beginPath();
    ctx.arc(x, y, cs * 0.26, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(col.base, f.bloomed ? 0.9 : 0.55);
    ctx.lineWidth = f.twin ? 3.5 : 2.5;
    ctx.stroke();
    if (f.twin && !f.bloomed) {
      ctx.beginPath();
      ctx.arc(x, y, cs * 0.34, 0, Math.PI * 2);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = hexToRgba(col.base, 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (f.bloomK > 0.01) {
      // flower
      const k = f.bloomK;
      const sway = Math.sin(now / 700 + f.phase) * 0.08;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(sway);
      ctx.scale(k, k);
      const petals = 6;
      for (let p = 0; p < petals; p++) {
        const ang = (p / petals) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
          Math.cos(ang - 0.5) * cs * 0.16, Math.sin(ang - 0.5) * cs * 0.16,
          Math.cos(ang) * cs * 0.3, Math.sin(ang) * cs * 0.3,
        );
        ctx.quadraticCurveTo(
          Math.cos(ang + 0.5) * cs * 0.16, Math.sin(ang + 0.5) * cs * 0.16,
          0, 0,
        );
        ctx.fillStyle = f.charged && !f.bloomed ? hexToRgba(col.base, 0.6) : col.base;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, cs * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = col.light;
      ctx.fill();
      ctx.strokeStyle = col.deep;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    } else if (f.charged) {
      // bud for charged twin
      ctx.beginPath();
      ctx.arc(x, y, cs * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = col.base;
      ctx.fill();
    } else {
      // unbloomed target: a faint flower silhouette waiting to wake
      ctx.save();
      ctx.translate(x, y);
      const sway = Math.sin(now / 900 + f.phase) * 0.06;
      ctx.rotate(sway);
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
          Math.cos(ang - 0.6) * cs * 0.1, Math.sin(ang - 0.6) * cs * 0.1,
          Math.cos(ang) * cs * 0.19, Math.sin(ang) * cs * 0.19,
        );
        ctx.quadraticCurveTo(
          Math.cos(ang + 0.6) * cs * 0.1, Math.sin(ang + 0.6) * cs * 0.1,
          0, 0,
        );
        ctx.fillStyle = hexToRgba(col.base, 0.52);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, cs * 0.055, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(col.deep, 0.75);
      ctx.fill();
      ctx.restore();
      // glyph hint for colorblind accessibility
      drawGlyph(ctx, x + cs * 0.22, y + cs * 0.22, cs * 0.07, f.color);
      // gentle pulse
      const pulse = 0.5 + 0.5 * Math.sin(now / 500 + f.phase);
      ctx.beginPath();
      ctx.arc(x, y, cs * 0.3 + pulse * 2, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(col.base, 0.16 + pulse * 0.12);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawSeed(ctx: CanvasRenderingContext2D, v: VisSeed, cs: number): void {
    const r = cs * 0.24 * v.scale;
    if (r <= 0.2) return;
    const col = v.displayColor;
    ctx.save();
    ctx.translate(v.x, v.y);
    // glow
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.7);
    g.addColorStop(0, hexToRgba(col, 0.35));
    g.addColorStop(1, hexToRgba(col, 0));
    ctx.fillStyle = g;
    ctx.fill();
    // body (skin variants)
    if (this.skin === 1) {
      // tulip: three rounded petals
      ctx.fillStyle = col;
      for (const dx of [-0.5, 0, 0.5]) {
        ctx.beginPath();
        ctx.moveTo(dx * r * 0.7, r * 0.5);
        ctx.quadraticCurveTo(dx * r * 1.3 - r * 0.3, -r * 0.9, dx * r * 0.6, -r * 1.1);
        ctx.quadraticCurveTo(dx * r * 1.1, 0, dx * r * 0.7, r * 0.5);
        ctx.fill();
      }
    } else if (this.skin === 2) {
      // starlight: 5-point star
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 === 0 ? r * 1.15 : r * 0.5;
        const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    } else {
      // classic orb — a seed with a tiny double-leaf sprout
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      const g2 = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      g2.addColorStop(0, '#ffffff');
      g2.addColorStop(0.35, col);
      g2.addColorStop(1, blendHex(col, '#000000', 0.25));
      ctx.fillStyle = g2;
      ctx.fill();
      // sprout: stem + two leaves
      ctx.strokeStyle = '#5FA85F';
      ctx.lineWidth = Math.max(1.2, r * 0.14);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.75);
      ctx.lineTo(0, -r * 1.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-r * 0.28, -r * 1.2, r * 0.3, r * 0.15, -0.6, 0, Math.PI * 2);
      ctx.fillStyle = '#7EC97F';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.28, -r * 1.2, r * 0.3, r * 0.15, 0.6, 0, Math.PI * 2);
      ctx.fillStyle = '#8FD48A';
      ctx.fill();
    }
    // colorblind glyph
    drawGlyph(ctx, 0, r * 0.05, r * 0.34, v.color, '#ffffff');
    ctx.restore();
  }

  private drawPreview(ctx: CanvasRenderingContext2D, cs: number, now: number): void {
    const cell = this.previewCell;
    const px = this.cx(cell), py = this.cy(cell);
    const w = this.level!.w;
    const ex = cell % w, ey = Math.floor(cell / w);

    // sector rays
    ctx.save();
    ctx.strokeStyle = 'rgba(120,160,200,0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    for (let d = 0; d < 8; d++) {
      const ang = (d / 8) * Math.PI * 2;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      ctx.beginPath();
      ctx.moveTo(px + dx * cs * 0.3, py + dy * cs * 0.3);
      ctx.lineTo(px + dx * cs * 6, py + dy * cs * 6);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // epicenter pulse
    const pulse = 0.5 + 0.5 * Math.sin(now / 220);
    roundRect(ctx, this.originX + (cell % w) * cs + cs * 0.08, this.originY + Math.floor(cell / w) * cs + cs * 0.08,
      cs * 0.84, cs * 0.84, cs * 0.18);
    ctx.strokeStyle = `rgba(90,170,220,${0.5 + pulse * 0.4})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (!this.previewTargets) return;
    this.previewTargets.forEach((t, seedIdx) => {
      const s = this.state!.seeds[seedIdx];
      if (!s.alive) return;
      const sx = this.cx(s.pos), sy = this.cy(s.pos);
      // arrow from seed toward direction
      const dir = t.dirs[0];
      if (dir === undefined) return;
      const ang = Math.atan2(Math.sin(0), 1); // placeholder replaced below
      void ang;
      // compute direction vector from epicenter sector
      const dxx = Math.sign(sx - px) || 0;
      const dyy = Math.sign(sy - py) || 0;
      if (dxx === 0 && dyy === 0) return;
      const len = cs * 0.4;
      const arrX = sx + dxx * len, arrY = sy + dyy * len;
      ctx.save();
      ctx.strokeStyle = 'rgba(90,150,200,0.75)';
      ctx.fillStyle = 'rgba(90,150,200,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx + dxx * cs * 0.18, sy + dyy * cs * 0.18);
      ctx.lineTo(arrX, arrY);
      ctx.stroke();
      // arrowhead
      const a = Math.atan2(dyy, dxx);
      ctx.beginPath();
      ctx.moveTo(arrX + Math.cos(a) * 7, arrY + Math.sin(a) * 7);
      ctx.lineTo(arrX + Math.cos(a + 2.5) * 7, arrY + Math.sin(a + 2.5) * 7);
      ctx.lineTo(arrX + Math.cos(a - 2.5) * 7, arrY + Math.sin(a - 2.5) * 7);
      ctx.closePath();
      ctx.fill();
      // ghost target ring
      ctx.beginPath();
      ctx.arc(t.x, t.y, cs * 0.2, 0, Math.PI * 2);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(90,150,200,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    });
    void ex; void ey;
  }
}

// ------------------------------------------------------------- utilities
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: number, fill = 'rgba(90,70,50,0.75)'): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  ctx.lineWidth = Math.max(1.2, s * 0.4);
  switch (color) {
    case 0: // circle
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 1: // triangle
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.7);
      ctx.lineTo(s * 0.65, s * 0.5);
      ctx.lineTo(-s * 0.65, s * 0.5);
      ctx.closePath();
      ctx.stroke();
      break;
    case 2: // diamond
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.8);
      ctx.lineTo(s * 0.6, 0);
      ctx.lineTo(0, s * 0.8);
      ctx.lineTo(-s * 0.6, 0);
      ctx.closePath();
      ctx.stroke();
      break;
    default: // square
      ctx.strokeRect(-s * 0.55, -s * 0.55, s * 1.1, s * 1.1);
  }
  ctx.restore();
}

function blendHex(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - k) + ((pb >> 16) & 255) * k);
  const g = Math.round(((pa >> 8) & 255) * (1 - k) + ((pb >> 8) & 255) * k);
  const bl = Math.round((pa & 255) * (1 - k) + (pb & 255) * k);
  return `rgb(${r},${g},${bl})`;
}
