import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { totalOf } from './engine/coup';
import { LIMITS } from './engine/rules';
import { sfx } from './game/audio';
import { DEBUG, controller } from './game/controller';
import { TableScene } from './scene/TableScene';
import { type AppDispatch, actions, selectGame, store } from './state/store';
import {
  Announcer,
  BetSpots,
  ChipTray,
  FpsBadge,
  InfoDialog,
  Notice,
  OutOfCredits,
  SessionInfo,
  Status,
  TopBar,
  Wallet,
} from './ui/components';
import { DEBUG_TOOLS, SPECTOR } from './debug/flags';
import { RoadsPanel } from './ui/roads';

/** The scoreboard sits beside the table on a wide screen and under it on a narrow one. */
const NARROW = '(max-width: 899px)';
const subscribeNarrow = (onChange: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const isNarrow = () => window.matchMedia(NARROW).matches;

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<TableScene | null>(null);
  const g = useSelector(selectGame);
  const dispatch = useDispatch<AppDispatch>();
  const [infoOpen, setInfoOpen] = useState(false);
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow);

  // Mount the Pixi scene once, then connect to the table.
  useEffect(() => {
    if (!host.current) return;
    const scene = new TableScene(host.current, {
      onSlowDevice: () => {
        store.dispatch(actions.setQuality('low'));
        store.dispatch(actions.notify('Switched to Lite graphics for a smoother game'));
      },
      onCue: (cue) => sfx.play(cue),
    });
    sceneRef.current = scene;
    let cancelled = false;
    // A function, not the flag itself: TypeScript narrows a flag across awaits and calls the later checks dead.
    const gone = () => cancelled;
    let detachDebug: (() => void) | undefined;
    // Spector has to wrap getContext before PixiJS asks for one.
    const spectorReady = SPECTOR ? import('./debug/spector').then((m) => m.startSpector()) : Promise.resolve();
    void spectorReady.then(async () => {
      await scene.init(store.getState().game.quality);
      if (gone()) return;
      if (import.meta.env.DEV || DEBUG) {
        (window as unknown as { __velvet: unknown }).__velvet = { scene, store, controller };
      }
      controller.attach(scene);
      controller.start();
      // the HTML splash in index.html has done its job
      const splash = document.getElementById('splash');
      splash?.classList.add('done');
      setTimeout(() => splash?.remove(), 500);
      if (DEBUG_TOOLS) {
        const { attachDebug } = await import('./debug');
        if (gone()) return;
        detachDebug = attachDebug(scene.app, {
          title: 'Velvet Baccarat',
          extra: (folder) => {
            const game = { quality: store.getState().game.quality };
            folder
              .add(game, 'quality', ['high', 'low'])
              .name('Quality')
              .onChange((q: 'high' | 'low') => store.dispatch(actions.setQuality(q)));
            // eslint-disable-next-line no-console -- a debug-panel button
            folder.add({ log: () => console.log(store.getState().game) }, 'log').name('Log game state');
          },
        });
      }
    });
    return () => {
      cancelled = true;
      detachDebug?.();
      controller.stop();
      scene.destroy();
      sceneRef.current = null;
    };
  }, []);

  // P, B and T put the selected chip on a spot; U undoes; R repeats. Not while typing or in the dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      if (key === 'p') controller.placeChip('player');
      else if (key === 'b') controller.placeChip('banker');
      else if (key === 't') controller.placeChip('tie');
      else if (key === 'u') controller.undo();
      else if (key === 'r') controller.repeat();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    sfx.enabled = g.sound;
  }, [g.sound]);
  useEffect(() => {
    sceneRef.current?.applyQuality(g.quality);
  }, [g.quality]);

  const dismiss = useCallback(() => dispatch(actions.dismissNotice()), [dispatch]);
  const readFps = useCallback(() => sceneRef.current?.fps ?? 0, []);
  const place = useCallback((key: Parameters<typeof controller.placeChip>[0]) => controller.placeChip(key), []);
  const select = useCallback((value: Parameters<typeof controller.selectChip>[0]) => controller.selectChip(value), []);
  const undo = useCallback(() => controller.undo(), []);
  const clear = useCallback(() => controller.clear(), []);
  const double = useCallback(() => controller.double(), []);
  const repeat = useCallback(() => controller.repeat(), []);

  const betting = g.phase === 'betting';
  const staked = totalOf(g.bets);
  // While betting, the chips on the table are still in the wallet as far as the server knows: show what is left to bet with.
  const available = betting ? g.balance - staked : g.balance;
  const broke = (betting || g.phase === 'payout') && g.balance < LIMITS.minBet && staked === 0;

  return (
    <div className="app">
      <TopBar
        connection={g.connection}
        transport={g.transport}
        sound={g.sound}
        quality={g.quality}
        onToggleSound={() => {
          sfx.unlock();
          dispatch(actions.toggleSound());
        }}
        onToggleQuality={() => dispatch(actions.setQuality(g.quality === 'high' ? 'low' : 'high'))}
        onInfo={() => setInfoOpen(true)}
      />
      <main className="table">
        <div className="feed">
          <div ref={host} className="feed-canvas" />
          <Status
            phase={g.phase}
            closesAt={g.closesAt}
            bettingMs={g.bettingMs}
            squeezing={g.squeezing}
            outcome={g.outcome}
            lastWin={g.lastWin}
          />
          {DEBUG && <FpsBadge read={readFps} />}
          <Notice text={g.notice} onDismiss={dismiss} />
        </div>
        <BetSpots bets={g.bets} open={betting} outcome={g.outcome} onPlace={place} />
        <div className="desk">
          <Wallet balance={available} staked={staked} lastWin={g.lastWin} />
          <ChipTray
            selected={g.selectedChip}
            open={betting}
            staked={staked}
            lastStaked={totalOf(g.lastRoundBets)}
            onSelect={select}
            onUndo={undo}
            onClear={clear}
            onDouble={double}
            onRepeat={repeat}
          />
        </div>
        {g.rules.showSessionInfo && <SessionInfo startedAt={g.sessionStartedAt} net={g.balance - g.sessionStartBalance} />}
        {broke && <OutOfCredits onNewSession={() => controller.newSession()} />}
      </main>
      <RoadsPanel results={g.results} shoe={g.shoe} compact={narrow} />
      <Announcer phase={g.phase} outcome={g.outcome} shown={g.shown} lastWin={g.lastWin} />
      <InfoDialog open={infoOpen} onClose={() => setInfoOpen(false)} rules={g.rules} />
    </div>
  );
}
