
import React, { useState, useEffect } from 'react';
import SetupScreen from './components/SetupScreen';
import GameScreen from './components/GameScreen';
import FlipScreen from './components/FlipScreen';
import BlackjackScreen from './components/BlackjackScreen';
import { Player, AppScreen, FlipGame, GameMode, BlackjackGame } from './types';
import { FLIP_DEFAULT_TARGET } from './utils/flipScoring';
import { BJ_STARTING_CHIPS } from './utils/blackjack';

const BANKER_STORAGE_KEY = 'monopoly_ai_state';
const FLIP_STORAGE_KEY = 'card_flip_state';
const BLACKJACK_STORAGE_KEY = 'blackjack_state';
const LAST_MODE_STORAGE_KEY = 'game_night_last_mode';
const SESSION_STARTED_KEY = 'game_night_session_started';

const loadJson = (key: string): any => {
  const saved = localStorage.getItem(key);
  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch (e) {
    console.error(`Failed to restore ${key}`);
    return null;
  }
};

const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreen>('setup');
  const [players, setPlayers] = useState<Player[]>([]);
  const [flipGame, setFlipGame] = useState<FlipGame | null>(null);
  const [bjGame, setBjGame] = useState<BlackjackGame | null>(null);

  // Restore whichever game was open last (banker and card-flip games are saved separately).
  useEffect(() => {
    const banker = loadJson(BANKER_STORAGE_KEY);
    const flip = loadJson(FLIP_STORAGE_KEY) as FlipGame | null;
    const hasBanker = banker?.players?.length > 0;
    const hasFlip = flip?.players?.length > 0 && Array.isArray(flip.rounds);
    const bj = loadJson(BLACKJACK_STORAGE_KEY) as BlackjackGame | null;
    const hasBj = bj?.players?.length > 0 && !!bj.chips && Array.isArray(bj.rounds);
    if (hasBanker) setPlayers(banker.players);
    if (hasFlip) setFlipGame(flip);
    if (hasBj) setBjGame(bj);

    // A fresh app launch opens the lobby (saved games show a Resume button
    // there). sessionStorage survives the shell's reload when the user comes
    // back from another app but not a new launch, so only those reloads
    // reopen the game that was on screen.
    const freshLaunch = !sessionStorage.getItem(SESSION_STARTED_KEY);
    sessionStorage.setItem(SESSION_STARTED_KEY, '1');
    if (freshLaunch) return;

    // Reopen the game that was on screen last; otherwise any saved one.
    const lastMode = localStorage.getItem(LAST_MODE_STORAGE_KEY) as GameMode | null;
    if (lastMode === 'blackjack' && hasBj) setScreen('blackjack');
    else if (lastMode === 'flip' && hasFlip) setScreen('flip');
    else if (hasBanker) setScreen('game');
    else if (hasFlip) setScreen('flip');
    else if (hasBj) setScreen('blackjack');
  }, []);

  // Persist players to local storage whenever they change
  useEffect(() => {
    if (players.length > 0) {
      localStorage.setItem(BANKER_STORAGE_KEY, JSON.stringify({ players }));
    } else {
      localStorage.removeItem(BANKER_STORAGE_KEY);
    }
  }, [players]);

  useEffect(() => {
    if (flipGame) {
      localStorage.setItem(FLIP_STORAGE_KEY, JSON.stringify(flipGame));
    } else {
      localStorage.removeItem(FLIP_STORAGE_KEY);
    }
  }, [flipGame]);

  useEffect(() => {
    if (bjGame) {
      localStorage.setItem(BLACKJACK_STORAGE_KEY, JSON.stringify(bjGame));
    } else {
      localStorage.removeItem(BLACKJACK_STORAGE_KEY);
    }
  }, [bjGame]);

  useEffect(() => {
    if (screen === 'blackjack') localStorage.setItem(LAST_MODE_STORAGE_KEY, 'blackjack');
    if (screen === 'game') localStorage.setItem(LAST_MODE_STORAGE_KEY, 'banker');
    if (screen === 'flip') localStorage.setItem(LAST_MODE_STORAGE_KEY, 'flip');
  }, [screen]);

  const startGame = (initialPlayers: Player[], mode: GameMode) => {
    if (mode === 'blackjack') {
      const chips: Record<string, number> = {};
      initialPlayers.forEach(p => { chips[p.id] = BJ_STARTING_CHIPS; });
      setBjGame({ players: initialPlayers, chips, startingChips: BJ_STARTING_CHIPS, rounds: [], lastBets: {} });
      setScreen('blackjack');
    } else if (mode === 'flip') {
      setFlipGame({ players: initialPlayers, rounds: [], target: FLIP_DEFAULT_TARGET });
      setScreen('flip');
    } else {
      setPlayers(initialPlayers);
      setScreen('game');
    }
  };

  const updatePlayers = (updatedPlayers: Player[]) => {
    setPlayers(updatedPlayers);
  };

  // Back to the mode picker without ending anything: every mode keeps its saved game.
  const switchGame = () => setScreen('setup');

  const resumeGame = (mode: GameMode) => {
    if (mode === 'blackjack' && bjGame) setScreen('blackjack');
    else if (mode === 'flip' && flipGame) setScreen('flip');
    else if (mode === 'banker' && players.length > 0) setScreen('game');
  };

  const exitGame = () => {
    if (window.confirm("Are you sure you want to end the current session?")) {
      setPlayers([]);
      setScreen('setup');
    }
  };

  const exitFlipGame = () => {
    if (window.confirm("Are you sure you want to end this scoring game?")) {
      setFlipGame(null);
      setScreen('setup');
    }
  };

  const exitBlackjackGame = () => {
    if (window.confirm("Are you sure you want to end this blackjack game?")) {
      setBjGame(null);
      setScreen('setup');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans antialiased">
      {screen === 'setup' && (
        <SetupScreen
          onStartGame={startGame}
          onResume={resumeGame}
          savedPlayers={{
            banker: players,
            flip: flipGame?.players ?? [],
            blackjack: bjGame?.players ?? [],
          }}
          initialMode={(localStorage.getItem(LAST_MODE_STORAGE_KEY) as GameMode | null) ?? 'banker'}
        />
      )}

      {screen === 'game' && (
        <GameScreen
          players={players}
          updatePlayers={updatePlayers}
          onExit={exitGame}
          onSwitch={switchGame}
        />
      )}

      {screen === 'flip' && flipGame && (
        <FlipScreen
          game={flipGame}
          updateGame={setFlipGame}
          onExit={exitFlipGame}
          onSwitch={switchGame}
        />
      )}

      {screen === 'blackjack' && bjGame && (
        <BlackjackScreen
          game={bjGame}
          updateGame={setBjGame}
          onExit={exitBlackjackGame}
          onSwitch={switchGame}
        />
      )}

      {/* Footer Branding */}
      <footer className="fixed bottom-0 w-full text-center py-4 pointer-events-none opacity-20 hidden md:block">
        <p className="text-[10px] font-black tracking-tighter text-slate-900">AI-POWERED GAME NIGHT BANKER</p>
      </footer>
    </div>
  );
};

export default App;
