
import React, { useState, useEffect } from 'react';
import SetupScreen from './components/SetupScreen';
import GameScreen from './components/GameScreen';
import FlipScreen from './components/FlipScreen';
import { Player, AppScreen, FlipGame, GameMode } from './types';
import { FLIP_DEFAULT_TARGET } from './utils/flipScoring';

const BANKER_STORAGE_KEY = 'monopoly_ai_state';
const FLIP_STORAGE_KEY = 'card_flip_state';
const LAST_MODE_STORAGE_KEY = 'game_night_last_mode';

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

  // Restore whichever game was open last (banker and card-flip games are saved separately).
  useEffect(() => {
    const banker = loadJson(BANKER_STORAGE_KEY);
    const flip = loadJson(FLIP_STORAGE_KEY) as FlipGame | null;
    const hasBanker = banker?.players?.length > 0;
    const hasFlip = flip?.players?.length > 0 && Array.isArray(flip.rounds);
    if (hasBanker) setPlayers(banker.players);
    if (hasFlip) setFlipGame(flip);

    const lastMode = localStorage.getItem(LAST_MODE_STORAGE_KEY) as GameMode | null;
    if (hasFlip && (lastMode === 'flip' || !hasBanker)) setScreen('flip');
    else if (hasBanker) setScreen('game');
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
    if (screen === 'game') localStorage.setItem(LAST_MODE_STORAGE_KEY, 'banker');
    if (screen === 'flip') localStorage.setItem(LAST_MODE_STORAGE_KEY, 'flip');
  }, [screen]);

  const startGame = (initialPlayers: Player[], mode: GameMode) => {
    if (mode === 'flip') {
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

  return (
    <div className="min-h-screen bg-slate-50 font-sans antialiased">
      {screen === 'setup' && (
        <SetupScreen onStartGame={startGame} />
      )}

      {screen === 'game' && (
        <GameScreen
          players={players}
          updatePlayers={updatePlayers}
          onExit={exitGame}
        />
      )}

      {screen === 'flip' && flipGame && (
        <FlipScreen
          game={flipGame}
          updateGame={setFlipGame}
          onExit={exitFlipGame}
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
