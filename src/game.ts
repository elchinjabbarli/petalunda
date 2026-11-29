/**
 * Game controller — the bridge between pure rules and the living screen.
 * Owns the current level, the undo stack, hints and the win/fail flow.
 */
import type { LevelDef, GameState } from './core/types.ts';
import { initialState, cloneState } from './core/types.ts';
import { solve } from './core/solver.ts';
import { generateEndless } from './core/generator.ts';
import levelsData from './data/levels.json';
import { BoardRenderer } from './render/board.ts';
import { audio } from './audio/audio.ts';
import { state as save, totalStars } from './state.ts';
import { monetization } from './monetization/adapters.ts';
import { t } from './i18n/strings.ts';
import { zoneTheme } from './render/theme.ts';
import { VERSION, APP_NAME } from './version.ts';

export type Mode = 'campaign' | 'endless';

export interface GameUI {
  showWin(stars: number, petalsEarned: number, isLast: boolean, endlessStreak: number): void;
  showFail(canAddDrops: boolean): void;
  showEndlessOver(streak: number, best: number): void;
  updateHud(info: {
    levelLabel: string; zoneLabel: string; dropsLeft: number; budget: number;
    par: number; petals: number; canUndo: boolean;
  }): void;
  setTutorial(text: string | null): void;
  setZoneTheme(zone: number): void;
  lockActions(locked: boolean): void;
}

const TUTORIALS: Record<number, string> = {
  1: 'tut1',
  2: 'tut1',
  3: 'tut2',
  4: 'tut4',
  5: 'tut3',
  6: 'tut5',
};

export class Game {
  mode: Mode = 'campaign';
  levelNum = 1;
  level: LevelDef | null = null;
  /** pristine level def — restarts always return here (rescue drops don't persist) */
  private original: LevelDef | null = null;
  private logical: GameState | null = null;
  private undoStack: GameState[] = [];
  private board: BoardRenderer;
  private ui: GameUI;
  private extraDropsUsed = false;
  endlessStreak = 0;
  busy = false;

  constructor(canvas: HTMLCanvasElement, ui: GameUI) {
    this.board = new BoardRenderer(canvas, {
      onCommitStart: () => {
        this.busy = true;
        this.ui.lockActions(true);
      },
      onCommitEnd: (won, lost) => {
        this.busy = false;
        this.ui.lockActions(false);
        if (won) void this.handleWin();
        else if (lost) void this.handleFail();
        else this.updateHud();
      },
    });
    this.board.onCommit((cell) => void this.commit(cell));
    this.ui = ui;
  }

  get state(): GameState | null { return this.logical; }

  // ------------------------------------------------------------- loading
  startCampaign(levelNum: number): void {
    this.mode = 'campaign';
    this.levelNum = Math.max(1, Math.min(1000, levelNum));
    const lv = (levelsData as LevelDef[])[this.levelNum - 1];
    this.begin(lv, Math.floor((this.levelNum - 1) / 100));
  }

  startEndless(streak: number): void {
    this.mode = 'endless';
    this.endlessStreak = streak;
    const gen = generateEndless(streak, Date.now() & 0xffff);
    if (!gen) {
      // extremely unlikely; fall back to a mid-campaign board
      this.startCampaign(200 + (streak % 300));
      return;
    }
    this.levelNum = 0;
    this.begin(gen.level, Math.min(9, Math.floor((40 + streak * 7) / 100)));
  }

  private begin(level: LevelDef, zone: number): void {
    this.level = level;
    this.original = level;
    this.logical = initialState(level);
    this.undoStack = [];
    this.extraDropsUsed = false;
    this.board.load(level, this.logical, zone, save.skin);
    this.ui.setZoneTheme(zone);
    document.body.dataset.zone = String(zone);
    this.ui.setTutorial(
      this.mode === 'campaign' && TUTORIALS[this.levelNum] ? t(TUTORIALS[this.levelNum]) : null,
    );
    this.updateHud();
  }

  // ------------------------------------------------------------- play
  private async commit(cell: number): Promise<void> {
    if (!this.level || !this.logical || this.busy) return;
    if (this.logical.drops >= this.level.budget) return;
    this.undoStack.push(cloneState(this.logical));
    if (this.undoStack.length > 60) this.undoStack.shift();
    await this.board.commit(cell);
    this.logical = this.board.getState();
    save.bumpStats(0, 1);
  }

  canUndo(): boolean { return this.undoStack.length > 0 && !this.busy; }

  undo(): void {
    if (!this.canUndo()) return;
    const prev = this.undoStack.pop()!;
    this.logical = prev;
    this.board.restore(prev);
    audio.ui();
    this.updateHud();
  }

  restart(): void {
    if (!this.original || this.busy) return;
    this.undoStack = [];
    this.level = this.original;
    this.logical = initialState(this.original);
    this.board.restore(this.logical);
    audio.ui();
    this.updateHud();
  }

  // ------------------------------------------------------------- hint
  hintCost = 30;
  async hint(): Promise<void> {
    if (!this.level || !this.logical || this.busy) return;
    if (monetization.ads.available) {
      const res = await monetization.ads.showRewarded('hint');
      if (res.granted) { await this.revealHint(); return; }
    }
    if (!save.spendPetals(this.hintCost)) return;
    audio.coin();
    await this.revealHint();
  }

  private async revealHint(): Promise<void> {
    if (!this.level || !this.logical) return;
    const res = solve(this.level, this.logical, 90_000, 12);
    if (res.optimal === -1 || res.firstMove < 0) {
      this.ui.setTutorial(t('hintNone'));
      return;
    }
    this.busy = true;
    this.ui.lockActions(true);
    await this.board.hintPulse(res.firstMove);
    this.busy = false;
    this.ui.lockActions(false);
  }

  // ------------------------------------------------------------- outcomes
  private starsFor(drops: number, par: number): number {
    if (drops <= par) return 3;
    if (drops <= par + 2) return 2;
    return 1;
  }

  private async handleWin(): Promise<void> {
    if (!this.level || !this.logical) return;
    audio.win();
    this.board.celebrate();
    save.bumpStats(this.level.patches.length, 0);

    if (this.mode === 'endless') {
      this.endlessStreak++;
      save.setEndlessBest(this.endlessStreak);
      await wait(900);
      this.ui.showWin(3, 0, false, this.endlessStreak);
      return;
    }

    const drops = this.logical.drops;
    const stars = this.starsFor(drops, this.level.par);
    const firstClear = (save.stars[this.levelNum] ?? 0) === 0;
    const earned = save.recordResult(this.levelNum, stars, firstClear);
    const next = this.levelNum + 1;
    save.setUnlocked(Math.min(1001, next));
    await wait(900);
    const isLast = this.levelNum >= 1000;
    this.ui.showWin(stars, earned, isLast, 0);
    // interstitial hook (every 4th level when ads exist)
    if (monetization.ads.available && this.levelNum % 4 === 0) {
      await monetization.ads.showInterstitial();
    }
  }

  private async handleFail(): Promise<void> {
    if (!this.level || !this.logical) return;
    audio.lose();
    await wait(650);
    if (this.mode === 'endless') {
      save.setEndlessBest(this.endlessStreak);
      this.ui.showEndlessOver(this.endlessStreak, save.endlessBest);
      return;
    }
    this.ui.showFail(!this.extraDropsUsed);
  }

  /** +2 drops rescue (petals or rewarded ad). */
  addDropsCost = 45;
  async addDrops(): Promise<void> {
    if (!this.level || !this.logical) return;
    if (monetization.ads.available) {
      const res = await monetization.ads.showRewarded('extraDrops');
      if (res.granted) { this.grantExtraDrops(); return; }
    }
    if (!save.spendPetals(this.addDropsCost)) return;
    audio.coin();
    this.grantExtraDrops();
  }

  private grantExtraDrops(): void {
    if (!this.level) return;
    this.level = { ...this.level, budget: this.level.budget + 2 };
    this.extraDropsUsed = true;
    this.board.setInteractive(true);
    this.updateHud();
  }

  nextLevel(): void {
    if (this.mode === 'endless') {
      this.startEndless(this.endlessStreak);
    } else if (this.levelNum < 1000) {
      this.startCampaign(this.levelNum + 1);
    }
  }

  updateHud(): void {
    if (!this.level || !this.logical) return;
    const zone = this.mode === 'campaign'
      ? Math.floor((this.levelNum - 1) / 100)
      : Math.min(9, Math.floor((40 + this.endlessStreak * 7) / 100));
    this.ui.updateHud({
      levelLabel: this.mode === 'campaign'
        ? t('levelN', { n: this.levelNum })
        : t('endlessStreak', { n: this.endlessStreak }),
      zoneLabel: t(`zone${zone}`),
      dropsLeft: this.level.budget - this.logical.drops,
      budget: this.level.budget,
      par: this.level.par,
      petals: save.petals,
      canUndo: this.canUndo(),
    });
  }
}

export function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export { totalStars, VERSION, APP_NAME, zoneTheme };
