/**
 * Petalunda UI — DOM screens over the canvas garden.
 * Everything is built here in code; index.html stays a minimal shell.
 */
import { t, setLang, getLang, LANGUAGES, isRtl } from '../i18n/strings.ts';
import { state, totalStars } from '../state.ts';
import { audio } from '../audio/audio.ts';
import { monetization } from '../monetization/adapters.ts';
import { VERSION } from '../version.ts';
import { ZONE_THEMES } from '../render/theme.ts';

export interface UiHandlers {
  onPlay(): void;
  onLevels(): void;
  onEndless(): void;
  onBack(): void;
  onUndo(): void;
  onRestart(): void;
  onHint(): void;
  onNext(): void;
  onRetry(): void;
  onAddDrops(): void;
  onEndlessNext(): void;
  onSelectLevel(n: number): void;
}

export class UI {
  private root: HTMLElement;
  private handlers: UiHandlers;
  private els: Record<string, any> = {};

  // game hud
  hudLevel!: HTMLElement;
  hudZone!: HTMLElement;
  hudPips!: HTMLElement;
  hudPar!: HTMLElement;
  hudPetals!: HTMLElement;
  btnUndo!: HTMLButtonElement;
  btnHint!: HTMLButtonElement;
  btnRestart!: HTMLButtonElement;
  tutorialBar!: HTMLElement;
  gameCanvas!: HTMLCanvasElement;

  constructor(root: HTMLElement, handlers: UiHandlers) {
    this.root = root;
    this.handlers = handlers;
    this.build();
    this.applyRtl();
  }

  private el(tag: string, cls?: string, parent?: HTMLElement): HTMLElement {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    (parent ?? this.root).appendChild(e);
    return e;
  }

  // ================================================================ build
  private build(): void {
    this.root.innerHTML = '';
    this.root.classList.add('app');

    // ---------------- home
    const home = this.el('div', 'screen screen-home active');
    this.els.home = home;
    const logoWrap = this.el('div', 'logo-wrap', home);
    logoWrap.innerHTML = `
      <svg class="logo" viewBox="0 0 140 140" aria-hidden="true">
        <defs>
          <linearGradient id="lgDrop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#8ED8F8"/><stop offset="1" stop-color="#4FA8DC"/>
          </linearGradient>
          <linearGradient id="lgPetal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#FF9DB5"/><stop offset="1" stop-color="#FF6B8A"/>
          </linearGradient>
        </defs>
        <!-- falling droplet with motion trail (clearly above the bloom) -->
        <circle cx="104" cy="16" r="2.6" fill="#9BD4E8" opacity="0.5"/>
        <circle cx="99" cy="27" r="3.8" fill="#8ED0EA" opacity="0.7"/>
        <g transform="translate(92 46) rotate(18)">
          <path d="M0 -14 C9 1 14 6 14 13 A14 14 0 0 1 -14 13 C-14 6 -9 1 0 -14 Z" fill="url(#lgDrop)"/>
          <ellipse cx="-4.5" cy="8" rx="3.5" ry="5" fill="rgba(255,255,255,0.6)" transform="rotate(-14 -4.5 8)"/>
        </g>
        <!-- splash arcs where the drop is heading -->
        <path d="M78 66 a 9 4 0 0 0 16 0" fill="none" stroke="#9BD4E8" stroke-width="2.4" stroke-linecap="round" opacity="0.75"/>
        <path d="M72 71 a 15 6 0 0 0 28 0" fill="none" stroke="#8EC9E8" stroke-width="2" stroke-linecap="round" opacity="0.45"/>
        <!-- the bloom, fed by the drop -->
        <g transform="translate(58 96)">
          <ellipse cx="0" cy="26" rx="30" ry="6" fill="rgba(70,120,160,0.16)"/>
          <g fill="url(#lgPetal)">
            <ellipse cx="0" cy="-13" rx="9" ry="14"/>
            <ellipse cx="12.5" cy="-4" rx="9" ry="14" transform="rotate(72)"/>
            <ellipse cx="7.8" cy="10.8" rx="9" ry="14" transform="rotate(144)"/>
            <ellipse cx="-7.8" cy="10.8" rx="9" ry="14" transform="rotate(216)"/>
            <ellipse cx="-12.5" cy="-4" rx="9" ry="14" transform="rotate(288)"/>
          </g>
          <circle r="8" fill="#FFD98A"/>
          <circle r="3.6" fill="#F0A81C"/>
        </g>
        <!-- ripple kiss under the bloom -->
        <path d="M32 124 a 30 9 0 0 0 60 0" fill="none" stroke="#7FB6D8" stroke-width="3" stroke-linecap="round" opacity="0.8"/>
      </svg>`;
    const title = this.el('h1', 'title', home);
    title.textContent = 'Petalunda';
    const tagline = this.el('p', 'tagline', home);
    tagline.dataset.i18n = 'tagline';
    const petalChip = this.el('div', 'petal-chip', home);
    petalChip.innerHTML = `<svg viewBox="0 0 24 24" class="ico"><path d="M12 3c2.5 3 5 5 5 8.5A5 5 0 0 0 12 17a5 5 0 0 0-5-5.5C7 8 9.5 6 12 3z" fill="#FF9DB5"/><circle cx="12" cy="13.5" r="2.2" fill="#FFD98A"/></svg><span></span>`;
    this.els.petalChip = petalChip;
    const decor = this.el('div', 'home-decor', home);
    decor.innerHTML = `
      <svg class="leaf leaf-a" viewBox="0 0 60 30"><path d="M2 28 Q 18 2 58 6 Q 40 26 2 28 Z" fill="rgba(60,140,90,0.3)"/></svg>
      <svg class="leaf leaf-b" viewBox="0 0 60 30"><path d="M2 28 Q 18 2 58 6 Q 40 26 2 28 Z" fill="rgba(60,140,90,0.24)"/></svg>
      <svg class="leaf leaf-c" viewBox="0 0 60 30"><path d="M2 28 Q 18 2 58 6 Q 40 26 2 28 Z" fill="rgba(255,154,181,0.32)"/></svg>
      <svg class="leaf leaf-d" viewBox="0 0 60 30"><path d="M2 28 Q 18 2 58 6 Q 40 26 2 28 Z" fill="rgba(60,140,90,0.2)"/></svg>
      <svg class="grass grass-a" viewBox="0 0 80 40"><g stroke="rgba(70,150,100,0.35)" stroke-width="3" stroke-linecap="round" fill="none"><path d="M8 38 Q 10 20 4 8"/><path d="M22 38 Q 24 18 20 4"/><path d="M36 38 Q 40 22 46 10"/><path d="M52 38 Q 54 20 62 12"/><path d="M68 38 Q 68 24 76 14"/></g></svg>
      <svg class="grass grass-b" viewBox="0 0 80 40"><g stroke="rgba(70,150,100,0.28)" stroke-width="3" stroke-linecap="round" fill="none"><path d="M8 38 Q 10 20 4 8"/><path d="M22 38 Q 24 18 20 4"/><path d="M36 38 Q 40 22 46 10"/><path d="M52 38 Q 54 20 62 12"/><path d="M68 38 Q 68 24 76 14"/></g></svg>
      <svg class="dot-float dot-a" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#FF9DB5" opacity="0.55"/></svg>
      <svg class="dot-float dot-b" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3" fill="#FFD98A" opacity="0.65"/></svg>
      <svg class="dot-float dot-c" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3.4" fill="#9BD4E8" opacity="0.6"/></svg>`;
    const menu = this.el('div', 'menu', home);
    const mkBtn = (cls: string, label: string, cb: () => void, primary = false) => {
      const b = this.el('button', `btn ${primary ? 'btn-primary' : ''} ${cls}`, menu) as HTMLButtonElement;
      b.dataset.i18n = label;
      b.addEventListener('click', () => { audio.unlock(); audio.ui(); cb(); });
      return b;
    };
    this.els.playBtn = mkBtn('play', 'play', this.handlers.onPlay, true);
    mkBtn('levels', 'levels', this.handlers.onLevels);
    mkBtn('endless', 'endless', this.handlers.onEndless);
    const homeFoot = this.el('div', 'home-foot', home);
    const settingsBtn = this.el('button', 'btn-icon', homeFoot) as HTMLButtonElement;
    settingsBtn.setAttribute('aria-label', 'settings');
    settingsBtn.innerHTML = gearSvg();
    settingsBtn.addEventListener('click', () => { audio.unlock(); this.showSettings(); });
    const aboutBtn = this.el('button', 'btn-icon', homeFoot) as HTMLButtonElement;
    aboutBtn.setAttribute('aria-label', 'about');
    aboutBtn.innerHTML = infoSvg();
    aboutBtn.addEventListener('click', () => { audio.unlock(); this.showAbout(); });
    const ver = this.el('span', 'version-label', homeFoot);
    ver.textContent = `v${VERSION}`;

    // ---------------- levels
    const levels = this.el('div', 'screen screen-levels');
    this.els.levels = levels;
    const lvHead = this.el('div', 'screen-head', levels);
    const backBtn = this.el('button', 'btn-icon', lvHead) as HTMLButtonElement;
    backBtn.innerHTML = backSvg();
    backBtn.addEventListener('click', () => { audio.ui(); this.showScreen('home'); });
    const lvTitle = this.el('h2', '', lvHead);
    lvTitle.dataset.i18n = 'levels';
    const starsLabel = this.el('span', 'stars-label', lvHead);
    this.els.starsLabel = starsLabel;
    const zoneTabs = this.el('div', 'zone-tabs', levels);
    this.els.zoneTabs = zoneTabs;
    const zoneName = this.el('div', 'zone-name', levels);
    this.els.zoneName = zoneName;
    const grid = this.el('div', 'level-grid', levels);
    this.els.levelGrid = grid;

    // ---------------- game
    const game = this.el('div', 'screen screen-game');
    this.els.game = game;
    const hud = this.el('div', 'hud', game);
    const gBack = this.el('button', 'btn-icon hud-back', hud) as HTMLButtonElement;
    gBack.innerHTML = backSvg();
    gBack.addEventListener('click', () => { audio.ui(); this.handlers.onBack(); });
    const hudMid = this.el('div', 'hud-mid', hud);
    this.hudLevel = this.el('div', 'hud-level', hudMid);
    this.hudZone = this.el('div', 'hud-zone', hudMid);
    const hudRight = this.el('div', 'hud-right', hud);
    this.hudPar = this.el('span', 'hud-par', hudRight);
    this.hudPips = this.el('div', 'hud-pips', hudRight);
    const gamePetals = this.el('div', 'petal-chip game-petals', hudRight);
    gamePetals.innerHTML = `<svg viewBox="0 0 24 24" class="ico"><path d="M12 3c2.5 3 5 5 5 8.5A5 5 0 0 0 12 17a5 5 0 0 0-5-5.5C7 8 9.5 6 12 3z" fill="#FF9DB5"/><circle cx="12" cy="13.5" r="2.2" fill="#FFD98A"/></svg><span></span>`;
    this.els.gamePetals = gamePetals;
    const canvasWrap = this.el('div', 'board-wrap', game);
    this.gameCanvas = this.el('canvas', 'board-canvas', canvasWrap) as HTMLCanvasElement;
    this.tutorialBar = this.el('div', 'tutorial-bar', game);
    this.tutorialBar.style.display = 'none';
    const actions = this.el('div', 'actions', game);
    this.btnUndo = this.el('button', 'btn-action', actions) as HTMLButtonElement;
    this.btnUndo.innerHTML = undoSvg();
    this.btnUndo.setAttribute('aria-label', 'undo');
    this.btnUndo.addEventListener('click', () => this.handlers.onUndo());
    this.btnHint = this.el('button', 'btn-action btn-hint', actions) as HTMLButtonElement;
    this.btnHint.innerHTML = hintSvg();
    this.btnHint.setAttribute('aria-label', 'hint');
    this.btnHint.addEventListener('click', () => void this.handlers.onHint());
    this.btnRestart = this.el('button', 'btn-action', actions) as HTMLButtonElement;
    this.btnRestart.innerHTML = restartSvg();
    this.btnRestart.setAttribute('aria-label', 'restart');
    this.btnRestart.addEventListener('click', () => this.handlers.onRestart());

    // ---------------- overlays
    this.buildOverlays();
    this.refreshTexts();
  }

  private buildOverlays(): void {
    // win
    const win = this.el('div', 'overlay', this.root);
    win.id = 'ov-win';
    const winCard = this.el('div', 'card', win);
    const winTitle = this.el('h2', 'card-title', winCard);
    winTitle.dataset.i18nDynamic = 'win';
    this.els.winTitle = winTitle;
    const starsRow = this.el('div', 'stars-row', winCard);
    starsRow.innerHTML = `<span class="star"></span><span class="star"></span><span class="star"></span>`;
    const winPetals = this.el('p', 'win-petals', winCard);
    this.els.winPetals = winPetals;
    const winBtns = this.el('div', 'card-btns', winCard);
    const btnRetry = this.el('button', 'btn', winBtns) as HTMLButtonElement;
    btnRetry.dataset.i18n = 'retry';
    btnRetry.addEventListener('click', () => { this.hideOverlay(win); this.handlers.onRetry(); });
    const btnNext = this.el('button', 'btn btn-primary', winBtns) as HTMLButtonElement;
    btnNext.dataset.i18n = 'nextLevel';
    btnNext.addEventListener('click', () => { this.hideOverlay(win); this.handlers.onNext(); });
    this.els.winNext = btnNext;
    this.els.win = win;

    // fail
    const fail = this.el('div', 'overlay', this.root);
    fail.id = 'ov-fail';
    const failCard = this.el('div', 'card', fail);
    const failTitle = this.el('h2', 'card-title', failCard);
    failTitle.dataset.i18n = 'outOfMoves';
    const failBtns = this.el('div', 'card-btns', failCard);
    const btnAdd = this.el('button', 'btn btn-primary', failBtns) as HTMLButtonElement;
    this.els.failAdd = btnAdd;
    btnAdd.addEventListener('click', () => { this.hideOverlay(fail); void this.handlers.onAddDrops(); });
    const btnRetry2 = this.el('button', 'btn', failBtns) as HTMLButtonElement;
    btnRetry2.dataset.i18n = 'retry';
    btnRetry2.addEventListener('click', () => { this.hideOverlay(fail); this.handlers.onRetry(); });
    this.els.fail = fail;

    // endless over
    const eover = this.el('div', 'overlay', this.root);
    eover.id = 'ov-endless';
    const eoCard = this.el('div', 'card', eover);
    const eoTitle = this.el('h2', 'card-title', eoCard);
    eoTitle.dataset.i18n = 'endlessOver';
    const eoStats = this.el('p', 'win-petals', eoCard);
    this.els.eoStats = eoStats;
    const eoBtns = this.el('div', 'card-btns', eoCard);
    const eoNew = this.el('button', 'btn btn-primary', eoBtns) as HTMLButtonElement;
    eoNew.dataset.i18n = 'endlessGo';
    eoNew.addEventListener('click', () => { this.hideOverlay(eover); this.handlers.onEndlessNext(); });
    const eoHome = this.el('button', 'btn', eoBtns) as HTMLButtonElement;
    eoHome.dataset.i18n = 'close';
    eoHome.addEventListener('click', () => { this.hideOverlay(eover); this.showScreen('home'); });
    this.els.endless = eover;

    // settings
    const set = this.el('div', 'overlay', this.root);
    set.id = 'ov-settings';
    this.els.settings = set;
    this.buildSettings(set);

    // about
    const about = this.el('div', 'overlay', this.root);
    about.id = 'ov-about';
    this.els.about = about;
    const abCard = this.el('div', 'card card-about', about);
    const abTitle = this.el('h2', 'card-title', abCard);
    abTitle.textContent = 'Petalunda';
    const abTag = this.el('p', 'about-tag', abCard);
    abTag.dataset.i18n = 'tagline';
    const abBody = this.el('div', 'about-body', abCard);
    const howT = this.el('h3', '', abBody);
    howT.dataset.i18n = 'howTo';
    for (const k of ['how1', 'how2', 'how3', 'how4', 'how5']) {
      const p = this.el('p', '', abBody);
      p.dataset.i18n = k;
    }
    const abVer = this.el('p', 'about-ver', abCard);
    abVer.dataset.i18nDynamic = 'version';
    const abClose = this.el('button', 'btn btn-primary', abCard) as HTMLButtonElement;
    abClose.dataset.i18n = 'close';
    abClose.addEventListener('click', () => this.hideOverlay(about));
    this.els.aboutVer = abVer;
  }

  private buildSettings(parent: HTMLElement): void {
    const card = this.el('div', 'card card-settings', parent);
    const title = this.el('h2', 'card-title', card);
    title.dataset.i18n = 'settings';

    const mkToggle = (labelKey: string, get: () => boolean, set: (v: boolean) => void) => {
      const row = this.el('div', 'set-row', card);
      const lab = this.el('span', '', row);
      lab.dataset.i18n = labelKey;
      const tg = this.el('button', 'toggle', row) as HTMLButtonElement;
      tg.setAttribute('role', 'switch');
      const sync = () => {
        tg.classList.toggle('on', get());
        tg.setAttribute('aria-checked', String(get()));
      };
      tg.addEventListener('click', () => { set(!get()); sync(); audio.ui(); });
      sync();
      return sync;
    };

    this.els.syncSfx = mkToggle('sound', () => state.settings.sfx, (v) => {
      state.updateSettings({ sfx: v }); audio.sfxOn = v;
    });
    this.els.syncMusic = mkToggle('music', () => state.settings.music, (v) => {
      state.updateSettings({ music: v }); audio.setMusicEnabled(v && !!audio.hapticsOn);
    });
    mkToggle('haptics', () => state.settings.haptics, (v) => {
      state.updateSettings({ haptics: v }); audio.hapticsOn = v;
    });

    // language
    const langRow = this.el('div', 'set-row set-col', card);
    const langLab = this.el('span', '', langRow);
    langLab.dataset.i18n = 'language';
    const langSel = this.el('select', 'lang-select', langRow) as HTMLSelectElement;
    for (const l of LANGUAGES) {
      const o = document.createElement('option');
      o.value = l.code;
      o.textContent = l.label;
      langSel.appendChild(o);
    }
    langSel.value = state.settings.lang === 'auto' ? getLang() : state.settings.lang;
    langSel.addEventListener('change', () => {
      state.updateSettings({ lang: langSel.value as typeof state.settings.lang });
      setLang(langSel.value as never);
      this.refreshTexts();
      this.applyRtl();
      audio.ui();
    });

    // skins
    const skinTitle = this.el('h3', 'set-subtitle', card);
    skinTitle.dataset.i18n = 'skins';
    const skinRow = this.el('div', 'skin-row', card);
    const SKINS = [
      { key: 'skin0', cost: 0, draw: skin0Svg },
      { key: 'skin1', cost: 150, draw: skin1Svg },
      { key: 'skin2', cost: 150, draw: skin2Svg },
    ];
    this.els.skinBtns = [];
    for (let i = 0; i < SKINS.length; i++) {
      const s = SKINS[i];
      const b = this.el('button', 'skin-btn', skinRow) as HTMLButtonElement;
      b.innerHTML = `${s.draw()}<span class="skin-name" data-i18n="${s.key}"></span><span class="skin-cost"></span>`;
      b.addEventListener('click', () => {
        if (state.skins.includes(i)) {
          state.equipSkin(i);
          audio.ui();
        } else if (state.buySkin(i, s.cost)) {
          audio.coin();
        }
        this.refreshSkins();
        this.refreshTexts();
      });
      this.els.skinBtns.push(b);
    }
    this.refreshSkins();

    // reset
    const resetBtn = this.el('button', 'btn btn-danger', card) as HTMLButtonElement;
    resetBtn.dataset.i18n = 'resetProgress';
    resetBtn.addEventListener('click', () => this.confirmReset());
    const closeBtn = this.el('button', 'btn btn-primary', card) as HTMLButtonElement;
    closeBtn.dataset.i18n = 'close';
    closeBtn.addEventListener('click', () => this.hideOverlay(parent));
  }

  private refreshSkins(): void {
    const costs = [0, 150, 150];
    this.els.skinBtns.forEach((b: HTMLButtonElement, i: number) => {
      const owned = state.skins.includes(i);
      const equipped = state.skin === i;
      b.classList.toggle('equipped', equipped);
      const costEl = b.querySelector('.skin-cost') as HTMLElement;
      costEl.textContent = owned
        ? (equipped ? t('equipped') : '')
        : `${costs[i]} ${t('petals')}`;
    });
  }

  private confirmReset(): void {
    const modal = this.el('div', 'overlay', this.root);
    const card = this.el('div', 'card', modal);
    const p = this.el('p', '', card);
    p.dataset.i18n = 'resetConfirm';
    const btns = this.el('div', 'card-btns', btnsParent(card));
    const no = this.el('button', 'btn', btns) as HTMLButtonElement;
    no.dataset.i18n = 'cancel';
    no.addEventListener('click', () => modal.remove());
    const yes = this.el('button', 'btn btn-danger', btns) as HTMLButtonElement;
    yes.dataset.i18n = 'ok';
    yes.addEventListener('click', () => {
      state.reset();
      modal.remove();
      this.showScreen('home');
      this.refreshHome();
    });
    function btnsParent(c: HTMLElement) { return c; }
  }

  // ================================================================ api
  showScreen(name: 'home' | 'levels' | 'game'): void {
    for (const key of ['home', 'levels', 'game']) {
      this.els[key].classList.toggle('active', key === name);
    }
    if (name === 'levels') this.buildLevelGrid();
    if (name === 'home') this.refreshHome();
  }

  refreshHome(): void {
    const cont = this.els.playBtn.querySelector('span') ?? this.els.playBtn;
    void cont;
    this.els.playBtn.textContent = state.unlocked > 1
      ? t('continueLevel', { n: state.unlocked })
      : t('play');
    const span = this.els.petalChip.querySelector('span')!;
    span.textContent = String(state.petals);
  }

  private zoneSel = 0;
  buildLevelGrid(): void {
    const tabs = this.els.zoneTabs;
    tabs.innerHTML = '';
    const unlockedZone = Math.floor((state.unlocked - 1) / 100);
    if (this.zoneSel > unlockedZone) this.zoneSel = unlockedZone;
    for (let z = 0; z < 10; z++) {
      const b = this.el('button', 'zone-tab', tabs) as HTMLButtonElement;
      b.textContent = String(z + 1);
      b.classList.toggle('active', z === this.zoneSel);
      b.disabled = z > unlockedZone;
      b.addEventListener('click', () => {
        audio.ui();
        this.zoneSel = z;
        this.buildLevelGrid();
      });
    }
    this.els.zoneName.textContent = t(`zone${this.zoneSel}`);
    this.els.zoneName.style.color = ZONE_THEMES[this.zoneSel].accent;
    this.els.starsLabel.textContent = t('starsTotal', { n: totalStars(), m: 3000 });

    const grid = this.els.levelGrid;
    grid.innerHTML = '';
    const start = this.zoneSel * 100 + 1;
    for (let n = start; n < start + 100; n++) {
      const locked = n > state.unlocked;
      const b = this.el('button', 'level-btn', grid) as HTMLButtonElement;
      b.textContent = String(n);
      b.disabled = locked;
      if (locked) {
        b.title = t('locked', { n: n - 1 });
      }
      const stars = state.stars[n] ?? 0;
      if (stars > 0) {
        const st = this.el('span', 'level-stars', b);
        st.textContent = '★'.repeat(stars);
      }
      b.addEventListener('click', () => {
        audio.ui();
        this.handlers.onSelectLevel(n);
      });
    }
  }

  showOverlay(which: 'win' | 'fail' | 'endless' | 'settings' | 'about'): void {
    const el = this.els[which];
    el.classList.add('show');
  }

  hideOverlay(el: HTMLElement): void {
    el.classList.remove('show');
  }

  showWin(stars: number, petalsEarned: number, isLast: boolean, endlessStreak: number): void {
    this.els.winTitle.textContent = stars === 3 ? t('perfect') : t('win');
    const starEls = this.els.win.querySelectorAll('.star');
    starEls.forEach((s: Element, i: number) => {
      const el = s as HTMLElement;
      el.classList.toggle('lit', i < stars);
      el.style.animationDelay = `${i * 160}ms`;
      el.classList.remove('pop');
      if (i < stars) {
        void el.offsetWidth; // restart animation
        el.classList.add('pop');
        if (i === stars - 1) audio.star();
      }
    });
    this.els.winPetals.textContent = petalsEarned > 0
      ? `+${petalsEarned} ${t('petals')}`
      : (endlessStreak > 0 ? t('endlessStreak', { n: endlessStreak }) : '');
    this.els.winNext.style.display = isLast ? 'none' : '';
    this.showOverlay('win');
  }

  showFail(canAddDrops: boolean): void {
    this.els.failAdd.style.display = canAddDrops ? '' : 'none';
    this.els.failAdd.textContent = `${t('addMoves')} · ${45} ${t('petals')}`;
    this.showOverlay('fail');
  }

  showEndlessOver(streak: number, best: number): void {
    this.els.eoStats.textContent = `${t('endlessStreak', { n: streak })} · ${t('endlessBest', { n: best })}`;
    this.showOverlay('endless');
  }

  showSettings(): void { this.showOverlay('settings'); }
  showAbout(): void {
    this.els.aboutVer.textContent = t('version', { v: VERSION });
    this.showOverlay('about');
  }

  setTutorial(text: string | null): void {
    if (!text) {
      this.tutorialBar.style.display = 'none';
      return;
    }
    this.tutorialBar.textContent = text;
    this.tutorialBar.style.display = '';
  }

  updatePetalChips(): void {
    const home = this.els.petalChip.querySelector('span')!;
    const game = this.els.gamePetals.querySelector('span')!;
    home.textContent = String(state.petals);
    game.textContent = String(state.petals);
  }

  lockActions(locked: boolean): void {
    this.btnUndo.disabled = locked || !this.handlers;
    this.btnHint.disabled = locked;
    this.btnRestart.disabled = locked;
    this.gameCanvas.style.pointerEvents = locked ? 'none' : '';
  }

  applyRtl(): void {
    document.documentElement.dir = isRtl() ? 'rtl' : 'ltr';
  }

  refreshTexts(): void {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = (el as HTMLElement).dataset.i18n!;
      // only fill elements that hold plain text (no nested markup)
      if (key && !(el as HTMLElement).querySelector('*')) {
        (el as HTMLElement).textContent = t(key);
      }
    });
    this.refreshSkins();
    this.refreshHome();
    this.updatePetalChips();
  }
}

// ------------------------------------------------------------- svg icons
function gearSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm9 4a7 7 0 0 0-.1-1.2l2-1.5-2-3.5-2.4 1a7 7 0 0 0-2-1.2L16 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.5-1-2 3.5 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.5 2.4-1a7 7 0 0 0 2 1.2L8 21h4l.4-2.6a7 7 0 0 0 2-1.2l2.5 1 2-3.5-2-1.5c.06-.4.1-.8.1-1.2z"/></svg>`;
}
function infoSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 5h2v2h-2V7zm0 4h2v6h-2v-6z"/></svg>`;
}
function backSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M15 4l-8 8 8 8 1.5-1.5L10 12l6.5-6.5z"/></svg>`;
}
function undoSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M12 5V1L6 7l6 6V9a6 6 0 1 1-6 6H4a8 8 0 1 0 8-10z"/></svg>`;
}
function restartSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M12 5V1L6 7l6 6V9a5 5 0 1 1-5 5H4a8 8 0 1 0 8-9z" transform="scale(-1,1) translate(-24,0)"/></svg>`;
}
function hintSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2zM9 19h6v1a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-1z"/></svg>`;
}
function skin0Svg(): string {
  return `<svg viewBox="0 0 48 48" class="skin-ico"><circle cx="24" cy="24" r="13" fill="#FF8FAB"/><circle cx="20" cy="20" r="4" fill="rgba(255,255,255,.7)"/></svg>`;
}
function skin1Svg(): string {
  return `<svg viewBox="0 0 48 48" class="skin-ico"><path d="M24 34c-5-2-9-6-9-12 0-3 1-6 3-9 0 4 2 6 6 8 4-2 6-4 6-8 2 3 3 6 3 9 0 6-4 10-9 12z" fill="#FF8FAB"/></svg>`;
}
function skin2Svg(): string {
  return `<svg viewBox="0 0 48 48" class="skin-ico"><path d="M24 8l3.5 8.5L36 20l-8.5 3.5L24 32l-3.5-8.5L12 20l8.5-3.5z" fill="#FFC94D"/><circle cx="24" cy="38" r="2.5" fill="#FF8FAB"/></svg>`;
}
