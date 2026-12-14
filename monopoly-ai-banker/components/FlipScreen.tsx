
import React, { useState } from 'react';
import { Settings, X, Scan, ChevronLeft, ChevronRight, Check, Undo2, Trophy, RotateCcw, Layers, Target , Gamepad2 } from 'lucide-react';
import { FlipGame, FlipHand, FlipScanResult } from '../types';
import Scanner from './Scanner';
import {
  FLIP_NUMBERS,
  FLIP_MODIFIERS,
  FLIP_MAX_NUMBERS,
  FLIP_SEVEN_BONUS,
  emptyHand,
  scoreHand,
  playerTotal,
  findWinner,
} from '../utils/flipScoring';

interface FlipScreenProps {
  game: FlipGame;
  updateGame: (game: FlipGame) => void;
  onExit: () => void;
  onSwitch: () => void;
}

interface RoundDraft {
  index: number; // which player is being entered
  hands: Record<string, FlipHand>;
}

// Turn whatever the AI read into a valid hand the player can check and fix.
const handFromScan = (scan: FlipScanResult): FlipHand => {
  const rawNumbers = (scan.numbers || []).filter(n => Number.isInteger(n) && n >= 0 && n <= 12);
  const unique = Array.from(new Set(rawNumbers));
  return {
    numbers: unique.slice(0, FLIP_MAX_NUMBERS).sort((a, b) => a - b),
    modifiers: Array.from(new Set((scan.modifiers || []).filter(m => FLIP_MODIFIERS.includes(m)))).sort((a, b) => a - b),
    x2: !!scan.hasX2,
    bust: !!scan.duplicate || unique.length < rawNumbers.length,
  };
};

const chipBase = 'border-2 border-black font-black transition-all active:translate-x-0.5 active:translate-y-0.5';

const FlipScreen: React.FC<FlipScreenProps> = ({ game, updateGame, onExit, onSwitch }) => {
  const [draft, setDraft] = useState<RoundDraft | null>(null);
  const [scanning, setScanning] = useState(false);
  const [showWinner, setShowWinner] = useState(false);
  const [editingTarget, setEditingTarget] = useState(false);

  const { players, rounds, target } = game;
  const winner = findWinner(game);
  const gameOver = winner !== null && winner !== 'tie';
  const ranked = [...players]
    .map(p => ({ player: p, total: playerTotal(game, p.id) }))
    .sort((a, b) => b.total - a.total);
  const lastRound = rounds[rounds.length - 1];

  const startRound = () => {
    const hands: Record<string, FlipHand> = {};
    players.forEach(p => { hands[p.id] = emptyHand(); });
    setDraft({ index: 0, hands });
  };

  const currentPlayer = draft ? players[draft.index] : null;
  const currentHand = draft && currentPlayer ? draft.hands[currentPlayer.id] : null;

  // Functional updates so quick successive taps never overwrite each other.
  const updateHand = (fn: (hand: FlipHand) => FlipHand) => {
    setDraft(d => {
      if (!d) return d;
      const id = players[d.index].id;
      return { ...d, hands: { ...d.hands, [id]: fn(d.hands[id]) } };
    });
  };

  const setHand = (hand: FlipHand) => updateHand(() => hand);

  const toggleNumber = (n: number) => updateHand(h => {
    if (h.numbers.includes(n)) return { ...h, numbers: h.numbers.filter(x => x !== n) };
    if (h.numbers.length >= FLIP_MAX_NUMBERS) return h;
    return { ...h, numbers: [...h.numbers, n].sort((a, b) => a - b) };
  });

  const toggleModifier = (m: number) => updateHand(h => ({
    ...h,
    modifiers: h.modifiers.includes(m)
      ? h.modifiers.filter(x => x !== m)
      : [...h.modifiers, m].sort((a, b) => a - b),
  }));

  const saveRound = () => {
    if (!draft) return;
    const round: Record<string, number> = {};
    players.forEach(p => { round[p.id] = scoreHand(draft.hands[p.id]); });
    const next = { ...game, rounds: [...rounds, round] };
    updateGame(next);
    setDraft(null);
    const w = findWinner(next);
    if (w && w !== 'tie') setShowWinner(true);
  };

  const undoLastRound = () => {
    if (rounds.length === 0) return;
    if (!window.confirm(`Remove round ${rounds.length} scores?`)) return;
    updateGame({ ...game, rounds: rounds.slice(0, -1) });
    setShowWinner(false);
  };

  const newGameSamePlayers = () => {
    updateGame({ ...game, rounds: [] });
    setShowWinner(false);
  };

  const handleScan = (scan: FlipScanResult) => {
    setScanning(false);
    setHand(handFromScan(scan));
  };

  const numberSum = currentHand ? currentHand.numbers.reduce((s, n) => s + n, 0) : 0;
  const modifierSum = currentHand ? currentHand.modifiers.reduce((s, m) => s + m, 0) : 0;
  const hasBonus = !!currentHand && currentHand.numbers.length >= FLIP_MAX_NUMBERS;

  return (
    <div className="min-h-screen flex flex-col pb-32">
      {/* Header */}
      <header className="bg-white border-b-4 border-black px-6 py-6 sticky top-0 z-30 shadow-[0px_4px_0px_0px_rgba(0,0,0,0.1)] safe-pt">
        <div className="flex items-center justify-between max-w-lg mx-auto w-full">
          <div>
            <h1 className="text-2xl font-black text-black tracking-tight italic">CARD FLIP SCORER</h1>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
              <p className="text-[10px] text-black font-black uppercase tracking-widest">
                ROUND {rounds.length + (gameOver ? 0 : 1)} · FIRST TO {target}
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setEditingTarget(true)}
              className="p-2 border-2 border-black bg-slate-50 hover:bg-slate-100 transition-colors shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
            >
              <Target className="w-6 h-6" />
            </button>
            <button onClick={onSwitch} aria-label="Switch game" className="px-2 py-1 border-2 border-black bg-[#FFD84D] hover:bg-yellow-300 transition-colors shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none flex flex-col items-center leading-none">
              <Gamepad2 className="w-5 h-5" />
              <span className="text-[8px] font-black uppercase tracking-wider mt-0.5">Switch</span>
            </button>
            <button onClick={onExit} className="p-2 border-2 border-black bg-slate-50 hover:bg-slate-100 transition-colors shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none">
              <Settings className="w-6 h-6" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 p-6 space-y-6 max-w-lg mx-auto w-full">
        {winner === 'tie' && (
          <div className="p-4 bg-[#FFD84D] border-4 border-black font-black uppercase text-center shadow-[5px_5px_0px_0px_rgba(0,0,0,1)]">
            Tie at the top! Play another round.
          </div>
        )}
        {gameOver && (
          <button
            onClick={() => setShowWinner(true)}
            className="w-full p-4 bg-[#1FB25A] text-white border-4 border-black font-black uppercase flex items-center justify-center gap-3 shadow-[5px_5px_0px_0px_rgba(0,0,0,1)]"
          >
            <Trophy className="w-6 h-6" /> {(winner as { name: string }).name} wins!
          </button>
        )}

        {/* Scoreboard */}
        {ranked.map(({ player, total }, rank) => {
          const pct = Math.min(100, Math.round((total / target) * 100));
          const last = lastRound ? lastRound[player.id] : undefined;
          return (
            <div key={player.id} className="bg-white border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,0.15)] overflow-hidden">
              <div className="p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className={`w-14 h-14 shrink-0 border-4 border-black ${player.color} flex items-center justify-center text-white font-black text-2xl shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
                    {player.name[0].toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-black text-xl uppercase tracking-tighter leading-none truncate">
                      {rank === 0 && total > 0 && <Trophy className="w-4 h-4 inline mr-1 text-[#F7941D] -mt-1" />}
                      {player.name}
                    </h3>
                    <p className="text-xs text-slate-500 font-black uppercase tracking-widest mt-2">
                      {last === undefined ? 'No rounds yet' : last === 0 ? 'Last round: 0' : `Last round: +${last}`}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] font-black text-slate-400 block tracking-widest mb-1">POINTS</span>
                  <span className="text-3xl font-black text-black tracking-tighter">{total}</span>
                </div>
              </div>
              <div className="h-4 bg-slate-100 border-t-4 border-black">
                <div className={`h-full ${player.color} border-r-4 border-black transition-all`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}

        {/* Round history */}
        {rounds.length > 0 && (
          <div className="bg-white border-4 border-black">
            <div className="px-4 py-3 border-b-4 border-black bg-slate-50 flex items-center justify-between">
              <span className="font-black uppercase tracking-tight">Rounds</span>
              <button onClick={undoLastRound} className="flex items-center gap-1 text-xs font-black uppercase text-red-600">
                <Undo2 className="w-4 h-4" /> Undo last
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm font-black">
                <thead>
                  <tr className="border-b-2 border-black">
                    <th className="px-3 py-2 text-left text-[10px] text-slate-400 tracking-widest">#</th>
                    {players.map(p => (
                      <th key={p.id} className="px-2 py-2 text-center uppercase text-xs truncate max-w-[4rem]">{p.name.slice(0, 5)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rounds.map((r, i) => (
                    <tr key={i} className="border-b border-slate-200 last:border-0">
                      <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                      {players.map(p => (
                        <td key={p.id} className={`px-2 py-2 text-center ${r[p.id] === 0 ? 'text-red-500' : ''}`}>
                          {r[p.id] ?? 0}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Bottom action */}
      <div className="fixed bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-[#FFF6E5] via-[#FFF6E5]/95 to-transparent pointer-events-none safe-pb">
        <div className="max-w-md mx-auto pointer-events-auto">
          <button
            onClick={gameOver ? newGameSamePlayers : startRound}
            className="w-full bg-[#FFEC00] text-black py-5 border-4 border-black rounded-none font-black text-2xl flex items-center justify-center gap-4 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] hover:bg-yellow-400 transition-all active:translate-x-1 active:translate-y-1 active:shadow-none"
          >
            {gameOver ? <RotateCcw className="w-8 h-8 stroke-[3]" /> : <Layers className="w-8 h-8 stroke-[3]" />}
            {gameOver ? 'NEW GAME' : 'SCORE ROUND'}
          </button>
        </div>
      </div>

      {/* Round entry sheet */}
      {draft && currentPlayer && currentHand && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="bg-white border-4 border-black shadow-[12px_12px_0px_0px_rgba(0,0,0,0.5)] w-full max-w-sm overflow-hidden flex flex-col max-h-[92vh]">
            <div className={`p-4 border-b-4 border-black ${currentPlayer.color} flex items-center justify-between shrink-0`}>
              <div>
                <p className="text-[10px] font-black text-white/80 uppercase tracking-widest">
                  Round {rounds.length + 1} · Player {draft.index + 1} of {players.length}
                </p>
                <h2 className="text-2xl font-black text-white tracking-tighter italic uppercase">{currentPlayer.name}</h2>
              </div>
              <button onClick={() => setDraft(null)} className="text-white p-1">
                <X className="w-8 h-8 stroke-[3]" />
              </button>
            </div>

            <div className="p-4 space-y-5 overflow-y-auto">
              <button
                onClick={() => setScanning(true)}
                className="w-full flex items-center justify-center gap-2 py-3 bg-[#6B3FA0] text-white btn-monopoly font-black uppercase tracking-tighter"
              >
                <Scan className="w-5 h-5 stroke-[3]" /> AI scan cards
              </button>

              <div className={currentHand.bust ? 'opacity-30 pointer-events-none' : ''}>
                <label className="text-[10px] font-black text-black uppercase mb-2 block tracking-widest">
                  Number cards ({currentHand.numbers.length}/{FLIP_MAX_NUMBERS})
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {FLIP_NUMBERS.map(n => {
                    const on = currentHand.numbers.includes(n);
                    const full = !on && currentHand.numbers.length >= FLIP_MAX_NUMBERS;
                    return (
                      <button
                        key={n}
                        onClick={() => toggleNumber(n)}
                        disabled={full}
                        className={`${chipBase} py-3 text-xl ${on ? 'bg-black text-[#FFD84D]' : full ? 'bg-slate-100 text-slate-300' : 'bg-white text-black'}`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>

                <label className="text-[10px] font-black text-black uppercase mt-5 mb-2 block tracking-widest">Modifiers</label>
                <div className="grid grid-cols-6 gap-2">
                  {FLIP_MODIFIERS.map(m => {
                    const on = currentHand.modifiers.includes(m);
                    return (
                      <button
                        key={m}
                        onClick={() => toggleModifier(m)}
                        className={`${chipBase} py-3 text-sm ${on ? 'bg-[#1FB25A] text-white' : 'bg-white text-black'}`}
                      >
                        +{m}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => updateHand(h => ({ ...h, x2: !h.x2 }))}
                    className={`${chipBase} py-3 text-sm ${currentHand.x2 ? 'bg-[#F7941D] text-white' : 'bg-white text-black'}`}
                  >
                    x2
                  </button>
                </div>
              </div>

              <button
                onClick={() => updateHand(h => ({ ...h, bust: !h.bust }))}
                className={`w-full py-3 border-4 border-black font-black uppercase tracking-tight ${currentHand.bust ? 'bg-[#E21B22] text-white' : 'bg-white text-[#E21B22]'}`}
              >
                {currentHand.bust ? 'Busted! (tap to undo)' : 'Bust (duplicate number)'}
              </button>

              <div className="bg-[#FFF6E5] border-4 border-black p-4">
                <div className="flex items-center justify-between">
                  <span className="font-black uppercase tracking-tight">Round score</span>
                  <span className="font-black text-4xl tracking-tighter">{scoreHand(currentHand)}</span>
                </div>
                {!currentHand.bust && (
                  <p className="text-[11px] font-black text-slate-500 uppercase tracking-wide mt-1">
                    Numbers {numberSum}
                    {currentHand.x2 && ` x2 = ${numberSum * 2}`}
                    {modifierSum > 0 && ` · +${modifierSum} mods`}
                    {hasBonus && ` · +${FLIP_SEVEN_BONUS} seven-card bonus`}
                  </p>
                )}
              </div>
            </div>

            <div className="p-4 bg-[#FFF6E5] border-t-4 border-black grid grid-cols-2 gap-3 shrink-0">
              <button
                onClick={() => setDraft(d => d && { ...d, index: Math.max(0, d.index - 1) })}
                disabled={draft.index === 0}
                className={`py-4 border-4 border-black font-black uppercase flex items-center justify-center gap-1 ${draft.index === 0 ? 'bg-slate-100 text-slate-300' : 'bg-white text-black'}`}
              >
                <ChevronLeft className="w-5 h-5 stroke-[3]" /> Back
              </button>
              {draft.index < players.length - 1 ? (
                <button
                  onClick={() => setDraft(d => d && { ...d, index: Math.min(players.length - 1, d.index + 1) })}
                  className="py-4 bg-[#1FB25A] text-white border-4 border-black font-black uppercase flex items-center justify-center gap-1 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
                >
                  Next <ChevronRight className="w-5 h-5 stroke-[3]" />
                </button>
              ) : (
                <button
                  onClick={saveRound}
                  className="py-4 bg-[#1FB25A] text-white border-4 border-black font-black uppercase flex items-center justify-center gap-1 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
                >
                  <Check className="w-5 h-5 stroke-[3]" /> Save round
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {scanning && (
        <Scanner kind="flip" onScanComplete={handleScan} onClose={() => setScanning(false)} />
      )}

      {/* Target editor */}
      {editingTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm">
          <div className="bg-white border-4 border-black w-full max-w-sm p-6 shadow-[12px_12px_0px_0px_rgba(0,0,0,0.5)]">
            <h2 className="text-2xl font-black tracking-tighter italic mb-4">POINTS TO WIN</h2>
            <input
              type="number"
              inputMode="numeric"
              className="w-full bg-white border-4 border-black p-4 font-black text-3xl text-black outline-none mb-4"
              value={target || ''}
              placeholder="200"
              onChange={(e) => updateGame({ ...game, target: Math.max(0, parseInt(e.target.value) || 0) })}
            />
            <button
              onClick={() => { if (!target) updateGame({ ...game, target: 200 }); setEditingTarget(false); }}
              className="w-full bg-[#1FB25A] text-white py-4 border-4 border-black font-black text-xl shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]"
            >
              DONE
            </button>
          </div>
        </div>
      )}

      {/* Winner */}
      {showWinner && gameOver && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-6 backdrop-blur-md">
          <div className="bg-white border-4 border-black w-full max-w-sm p-8 text-center shadow-[15px_15px_0px_0px_rgba(0,0,0,1)]">
            <div className="w-24 h-24 bg-[#FFD84D] border-4 border-black flex items-center justify-center mx-auto mb-6 shadow-[5px_5px_0px_0px_rgba(0,0,0,1)]">
              <Trophy className="w-12 h-12 stroke-[3]" />
            </div>
            <h3 className="text-3xl font-black mb-2 tracking-tighter uppercase">{(winner as { name: string }).name} wins!</h3>
            <p className="text-slate-500 font-black uppercase text-xs tracking-widest mb-6">
              {playerTotal(game, (winner as { id: string }).id)} points in {rounds.length} rounds
            </p>
            <div className="flex flex-col gap-4">
              <button
                onClick={newGameSamePlayers}
                className="w-full bg-[#1FB25A] text-white py-5 border-4 border-black font-black text-xl shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] active:translate-x-1 active:translate-y-1 active:shadow-none"
              >
                NEW GAME, SAME PLAYERS
              </button>
              <button
                onClick={() => setShowWinner(false)}
                className="w-full bg-white text-black py-4 border-2 border-black font-black uppercase text-sm"
              >
                VIEW SCORES
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FlipScreen;
