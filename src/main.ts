/**
 * Petalunda bootstrap — wires the garden together and lets it grow.
 */
import { UI } from './ui/screens.ts';
import { Game, type GameUI } from './game.ts';
import { state } from './state.ts';
import { audio } from './audio/audio.ts';
import { setLang, detectLang, t } from './i18n/strings.ts';
import { ZONE_THEMES } from './render/theme.ts';
import { monetization } from './monetization/adapters.ts';
import { VERSION } from './version.ts';

function boot(): void {
  // language
  const saved = state.settings.lang;
  setLang(saved === 'auto' ? detectLang() : saved);

  // audio preferences
  audio.sfxOn = state.settings.sfx;
  audio.musicOn = state.settings.music;
  audio.hapticsOn = state.settings.haptics;

  const root = document.getElementById('app')!;

  let game: Game;

  const gameUI: GameUI = {
    showWin(stars, petalsEarned, isLast, endlessStreak) {
      ui.showWin(stars, petalsEarned, isLast, endlessStreak);
      ui.updatePetalChips();
    },
    showFail(canAddDrops) { ui.showFail(canAddDrops); },
    showEndlessOver(streak, best) { ui.showEndlessOver(streak, best); },
    updateHud(info) {
      ui.hudLevel.textContent = info.levelLabel;
      ui.hudZone.textContent = info.zoneLabel;
      ui.hudPar.textContent = `${t('par')} ${info.par}`;
      // drop pips
      ui.hudPips.innerHTML = '';
      for (let i = 0; i < info.budget; i++) {
        const pip = document.createElement('span');
        pip.className = 'pip' + (i < info.dropsLeft ? ' full' : '');
        ui.hudPips.appendChild(pip);
      }
      if (info.dropsLeft <= 1) ui.hudPips.classList.add('low');
      else ui.hudPips.classList.remove('low');
      ui.updatePetalChips();
      ui.btnUndo.disabled = !info.canUndo;
    },
    setTutorial(text) { ui.setTutorial(text); },
    setZoneTheme(zone) {
      const th = ZONE_THEMES[Math.max(0, Math.min(9, zone))];
      document.documentElement.style.setProperty('--accent', th.accent);
      document.documentElement.style.setProperty('--bg-top', th.bgTop);
      document.documentElement.style.setProperty('--bg-bottom', th.bgBottom);
    },
    lockActions(locked) { ui.lockActions(locked); },
  };

  const ui = new UI(root, {
    onPlay() {
      ui.showScreen('game');
      game.startCampaign(state.unlocked);
    },
    onLevels() { ui.showScreen('levels'); },
    onEndless() {
      ui.showScreen('game');
      game.startEndless(0);
    },
    onBack() {
      ui.showScreen('home');
    },
    onUndo() { game.undo(); },
    onRestart() { game.restart(); },
    onHint() { void game.hint(); },
    onNext() { game.nextLevel(); },
    onRetry() { game.restart(); },
    onAddDrops() { void game.addDrops(); },
    onEndlessNext() {
      game.startEndless(game.endlessStreak);
    },
    onSelectLevel(n) {
      ui.showScreen('game');
      game.startCampaign(n);
    },
  });

  game = new Game(ui.gameCanvas, gameUI);

  // unlock audio + start music on first gesture (iOS requirement)
  const unlock = () => {
    audio.unlock();
    if (state.settings.music) audio.startMusic();
    document.removeEventListener('pointerdown', unlock);
    document.removeEventListener('keydown', unlock);
  };
  document.addEventListener('pointerdown', unlock, { once: false });
  document.addEventListener('keydown', unlock, { once: false });

  // page visibility: pause music when hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.stopMusic();
    else if (state.settings.music) audio.startMusic();
  });

  // theme for home screen (zone of next uncompleted level)
  gameUI.setZoneTheme(Math.min(9, Math.floor((state.unlocked - 1) / 100)));
  ui.showScreen('home');

  // service worker (offline play)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* offline mode optional */ });
    });
  }

  // remove the boot splash
  const splash = document.getElementById('splash');
  if (splash) {
    splash.classList.add('hide');
    setTimeout(() => splash.remove(), 450);
  }

  // debugging handle (harmless in production, handy for QA)
  (window as unknown as { __petalunda: unknown }).__petalunda = { game, ui, state };

  void monetization; // adapters ready for the native shell
  void VERSION;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
