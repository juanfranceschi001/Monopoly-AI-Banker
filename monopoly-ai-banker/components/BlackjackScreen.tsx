
import React, { useState } from 'react';
import { Settings, X, Scan, ChevronLeft, ChevronRight, Check, Undo2, Trophy, Spade, Delete, RotateCcw , Gamepad2 } from 'lucide-react';
import { BlackjackGame, BlackjackScanResult, BJHand, BJOutcome, CardRank } from '../types';
import Scanner from './Scanner';
import { CARD_RANKS, handValue, describeHand, decideOutcome, payout, normalizeRank } from '../utils/blackjack';

interface BlackjackScreenProps {
  game: BlackjackGame;
  updateGame: (game: BlackjackGame) => void;
  onExit: () => void;
  onSwitch: () => void;
}

type Step = 'bets' | 'hand' | 'dealer' | 'results';

interface RoundDraft {
  step: Step;
  index: number; // position in the betting players list while entering hands
  bets: Record<string, number>;
  hands: Record<string, BJHand>;
  dealer: CardRank[];
  overrides: Record<string, BJOutcome>;
}

const BET_STEPS = [5, 25, 100];
const OUTCOMES: { id: BJOutcome; label: string; on: string }[] = [
  { id: 'win', label: 'Win', on: 'bg-[#1FB25A] text-white' },
  { id: 'blackjack', label: 'BJ 3:2', on: 'bg-[#FFD84D] text-black' },
  { id: 'push', label: 'Push', on: 'bg-slate-500 text-white' },
  { id: 'lose', label: 'Lose', on: 'bg-[#E21B22] text-white' },
];

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : '0');
const chipBtn = 'border-2 border-black font-black transition-all active:translate-x-0.5 active:translate-y-0.5';

/** Card tiles for a hand plus the A–K picker. Tapping a tile removes that card. */
const CardPicker: React.FC<{
  cards: CardRank[];
  onAdd: (r: CardRank) => void;
  onRemoveAt: (i: number) => void;
  onClear: () => void;
}> = ({ cards, onAdd, onRemoveAt, onClear }) => {
  const v = handValue(cards);
  return (
    <div className="space-y-4">
      <div className="min-h-[84px] bg-[#0F5132] border-4 border-black p-3 flex flex-wrap gap-2 items-center">
        {cards.length === 0 && (
          <span className="text-white/60 font-black uppercase text-xs tracking-widest">Tap cards below</span>
        )}
        {cards.map((c, i) => (
          <button
            key={i}
            onClick={() => onRemoveAt(i)}
            className="w-11 h-14 bg-white border-2 border-black rounded-md font-black text-lg flex items-center justify-center shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
          >
            {c}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className={`font-black text-2xl tracking-tighter uppercase ${v.bust ? 'text-[#E21B22]' : v.blackjack ? 'text-[#1FB25A]' : 'text-black'}`}>
          {describeHand(cards)}
        </span>
        {cards.length > 0 && (
          <button onClick={onClear} className="flex items-center gap-1 text-xs font-black uppercase text-slate-500">
            <Delete className="w-4 h-4" /> Clear
          </button>
        )}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {CARD_RANKS.map(r => (
          <button key={r} onClick={() => onAdd(r)} className={`${chipBtn} py-3 text-base bg-white text-black rounded-md`}>
            {r}
          </button>
        ))}
      </div>
    </div>
  );
};

const BlackjackScreen: React.FC<BlackjackScreenProps> = ({ game, updateGame, onExit, onSwitch }) => {
  const [draft, setDraft] = useState<RoundDraft | null>(null);
  const [scanning, setScanning] = useState(false);

  const { players, chips, rounds } = game;
  const lastRound = rounds[rounds.length - 1];
  const ranked = [...players].sort((a, b) => (chips[b.id] || 0) - (chips[a.id] || 0));
  const leaderId = ranked.length && rounds.length ? ranked[0].id : null;

  const bettors = draft ? players.filter(p => (draft.bets[p.id] || 0) > 0) : [];
  const currentBettor = draft && draft.step === 'hand' ? bettors[draft.index] : null;

  // ---- draft updates (functional so quick taps never overwrite each other) ----
  const editDraft = (fn: (d: RoundDraft) => RoundDraft) => setDraft(d => (d ? fn(d) : d));

  const startRound = () => {
    const bets: Record<string, number> = {};
    const hands: Record<string, BJHand> = {};
    players.forEach(p => {
      bets[p.id] = Math.min(game.lastBets[p.id] || 0, chips[p.id] || 0);
      hands[p.id] = { cards: [], doubled: false };
    });
    setDraft({ step: 'bets', index: 0, bets, hands, dealer: [], overrides: {} });
  };

  const changeBet = (id: string, delta: number | null) =>
    editDraft(d => {
      const current = d.bets[id] || 0;
      const next = delta === null ? 0 : Math.max(0, Math.min(chips[id] || 0, current + delta));
      return { ...d, bets: { ...d.bets, [id]: next } };
    });

  // Edits the hand on screen: the current bettor's, or the dealer's.
  const editCards = (fn: (cards: CardRank[]) => CardRank[]) =>
    editDraft(d => {
      // Changing cards drops any manual result override, so results get re-worked from the cards.
      if (d.step === 'dealer') return { ...d, dealer: fn(d.dealer), overrides: {} };
      if (d.step !== 'hand') return d;
      const id = players.filter(p => (d.bets[p.id] || 0) > 0)[d.index]?.id;
      if (!id) return d;
      const hand = d.hands[id];
      const { [id]: _dropped, ...overrides } = d.overrides;
      return { ...d, overrides, hands: { ...d.hands, [id]: { ...hand, cards: fn(hand.cards) } } };
    });

  const toggleDouble = () =>
    editDraft(d => {
      const id = players.filter(p => (d.bets[p.id] || 0) > 0)[d.index]?.id;
      if (!id) return d;
      const hand = d.hands[id];
      return { ...d, hands: { ...d.hands, [id]: { ...hand, doubled: !hand.doubled } } };
    });

  const goBack = () =>
    editDraft(d => {
      if (d.step === 'hand') return d.index > 0 ? { ...d, index: d.index - 1 } : { ...d, step: 'bets' };
      if (d.step === 'dealer') {
        const n = players.filter(p => (d.bets[p.id] || 0) > 0).length;
        return { ...d, step: 'hand', index: Math.max(0, n - 1) };
      }
      if (d.step === 'results') return { ...d, step: 'dealer' };
      return d;
    });

  const goNext = () =>
    editDraft(d => {
      const n = players.filter(p => (d.bets[p.id] || 0) > 0).length;
      if (d.step === 'bets') return n > 0 ? { ...d, step: 'hand', index: 0 } : d;
      if (d.step === 'hand') return d.index < n - 1 ? { ...d, index: d.index + 1 } : { ...d, step: 'dealer' };
      if (d.step === 'dealer') return { ...d, step: 'results' };
      return d;
    });

  const outcomeFor = (d: RoundDraft, id: string): BJOutcome | null =>
    d.overrides[id] || decideOutcome(d.hands[id], d.dealer);

  const settleRound = () => {
    if (!draft) return;
    const round: Record<string, number> = {};
    const nextChips = { ...chips };
    for (const p of players) {
      const bet = draft.bets[p.id] || 0;
      const outcome = bet > 0 ? outcomeFor(draft, p.id) : null;
      if (bet > 0 && !outcome) return; // every hand needs a result first
      const delta = outcome ? payout(bet, outcome, draft.hands[p.id].doubled) : 0;
      round[p.id] = delta;
      nextChips[p.id] = (nextChips[p.id] || 0) + delta;
    }
    updateGame({ ...game, chips: nextChips, rounds: [...rounds, round], lastBets: { ...draft.bets } });
    setDraft(null);
  };

  const undoLastRound = () => {
    if (!lastRound) return;
    if (!window.confirm(`Undo round ${rounds.length} payouts?`)) return;
    const nextChips = { ...chips };
    players.forEach(p => { nextChips[p.id] = (nextChips[p.id] || 0) - (lastRound[p.id] || 0); });
    updateGame({ ...game, chips: nextChips, rounds: rounds.slice(0, -1) });
  };

  const rebuy = (id: string) =>
    updateGame({ ...game, chips: { ...chips, [id]: (chips[id] || 0) + game.startingChips } });

  const handleScan = (scan: BlackjackScanResult) => {
    setScanning(false);
    const cards = (scan.cards || []).map(normalizeRank).filter((r): r is CardRank => r !== null);
    editCards(() => cards);
  };

  const totalBet = draft ? players.reduce((s, p) => s + (draft.bets[p.id] || 0), 0) : 0;
  const allDecided = !!draft && bettors.every(p => outcomeFor(draft, p.id) !== null);

  return (
    <div className="min-h-screen flex flex-col pb-32">
      <header className="bg-white border-b-4 border-black px-6 py-6 sticky top-0 z-30 shadow-[0px_4px_0px_0px_rgba(0,0,0,0.1)] safe-pt">
        <div className="flex items-center justify-between max-w-lg mx-auto w-full">
          <div>
            <h1 className="text-2xl font-black text-black tracking-tight italic">BLACKJACK 21</h1>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
              <p className="text-[10px] text-black font-black uppercase tracking-widest">
                ROUND {rounds.length + 1} · BLACKJACK PAYS 3:2
              </p>
            </div>
          </div>
          <div className="flex gap-2 items-center">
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
        {ranked.map(player => {
          const stack = chips[player.id] || 0;
          const last = lastRound ? lastRound[player.id] : undefined;
          return (
            <div key={player.id} className="bg-white border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,0.15)] p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className={`w-14 h-14 shrink-0 border-4 border-black ${player.color} flex items-center justify-center text-white font-black text-2xl shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
                  {player.name[0].toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="font-black text-black text-xl uppercase tracking-tighter leading-none truncate">
                    {player.id === leaderId && <Trophy className="w-4 h-4 inline mr-1 text-[#F7941D] -mt-1" />}
                    {player.name}
                  </h3>
                  <p className={`text-xs font-black uppercase tracking-widest mt-2 ${last && last > 0 ? 'text-[#1FB25A]' : last && last < 0 ? 'text-[#E21B22]' : 'text-slate-500'}`}>
                    {last === undefined ? 'No rounds yet' : `Last round: ${signed(last)}`}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] font-black text-slate-400 block tracking-widest mb-1">CHIPS</span>
                <span className="text-3xl font-black text-black tracking-tighter">{fmt(stack)}</span>
                {stack <= 0 && (
                  <button onClick={() => rebuy(player.id)} className="mt-1 flex items-center gap-1 ml-auto text-[10px] font-black uppercase text-[#6B3FA0]">
                    <RotateCcw className="w-3 h-3" /> Rebuy {fmt(game.startingChips)}
                  </button>
                )}
              </div>
            </div>
          );
        })}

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
                      <th key={p.id} className="px-2 py-2 text-center uppercase text-xs">{p.name.slice(0, 5)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rounds.map((r, i) => (
                    <tr key={i} className="border-b border-slate-200 last:border-0">
                      <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                      {players.map(p => {
                        const v = r[p.id] ?? 0;
                        return (
                          <td key={p.id} className={`px-2 py-2 text-center ${v > 0 ? 'text-[#1FB25A]' : v < 0 ? 'text-[#E21B22]' : 'text-slate-400'}`}>
                            {signed(v)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <div className="fixed bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-[#FFF6E5] via-[#FFF6E5]/95 to-transparent pointer-events-none safe-pb">
        <div className="max-w-md mx-auto pointer-events-auto">
          <button
            onClick={startRound}
            className="w-full bg-[#FFEC00] text-black py-5 border-4 border-black rounded-none font-black text-2xl flex items-center justify-center gap-4 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] hover:bg-yellow-400 transition-all active:translate-x-1 active:translate-y-1 active:shadow-none"
          >
            <Spade className="w-8 h-8 stroke-[3]" />
            DEAL ROUND
          </button>
        </div>
      </div>

      {/* Round sheet */}
      {draft && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="bg-white border-4 border-black shadow-[12px_12px_0px_0px_rgba(0,0,0,0.5)] w-full max-w-sm overflow-hidden flex flex-col max-h-[92vh]">
            <div className={`p-4 border-b-4 border-black flex items-center justify-between shrink-0 ${
              draft.step === 'hand' && currentBettor ? currentBettor.color : draft.step === 'dealer' ? 'bg-black' : 'bg-[#6B3FA0]'
            }`}>
              <div>
                <p className="text-[10px] font-black text-white/80 uppercase tracking-widest">
                  Round {rounds.length + 1} ·{' '}
                  {draft.step === 'bets' && 'Place bets'}
                  {draft.step === 'hand' && `Hand ${draft.index + 1} of ${bettors.length} · Bet ${fmt(currentBettor ? draft.bets[currentBettor.id] : 0)}`}
                  {draft.step === 'dealer' && 'Dealer'}
                  {draft.step === 'results' && 'Results'}
                </p>
                <h2 className="text-2xl font-black text-white tracking-tighter italic uppercase">
                  {draft.step === 'bets' && 'Bets'}
                  {draft.step === 'hand' && currentBettor?.name}
                  {draft.step === 'dealer' && "Dealer's hand"}
                  {draft.step === 'results' && 'Payouts'}
                </h2>
              </div>
              <button onClick={() => setDraft(null)} className="text-white p-1">
                <X className="w-8 h-8 stroke-[3]" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              {draft.step === 'bets' && (
                <>
                  {players.map(p => {
                    const bet = draft.bets[p.id] || 0;
                    const stack = chips[p.id] || 0;
                    return (
                      <div key={p.id} className="border-2 border-black p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-black uppercase tracking-tight">{p.name}</span>
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{fmt(stack)} chips</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`flex-1 font-black text-2xl tracking-tighter ${bet ? 'text-black' : 'text-slate-300'}`}>
                            {bet ? fmt(bet) : 'Sit out'}
                          </span>
                          {BET_STEPS.map(s => (
                            <button
                              key={s}
                              onClick={() => changeBet(p.id, s)}
                              disabled={bet >= stack}
                              className={`${chipBtn} w-11 h-11 rounded-full text-xs ${bet >= stack ? 'bg-slate-100 text-slate-300' : 'bg-[#FFD84D] text-black'}`}
                            >
                              +{s}
                            </button>
                          ))}
                          <button onClick={() => changeBet(p.id, null)} className={`${chipBtn} px-2 h-11 text-[10px] uppercase bg-white`}>
                            0
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">
                    Total on the table: {fmt(totalBet)}
                  </p>
                </>
              )}

              {(draft.step === 'hand' || draft.step === 'dealer') && (
                <>
                  <button
                    onClick={() => setScanning(true)}
                    className="w-full flex items-center justify-center gap-2 py-3 bg-[#6B3FA0] text-white btn-monopoly font-black uppercase tracking-tighter"
                  >
                    <Scan className="w-5 h-5 stroke-[3]" /> AI scan cards
                  </button>
                  <CardPicker
                    cards={draft.step === 'dealer' ? draft.dealer : currentBettor ? draft.hands[currentBettor.id].cards : []}
                    onAdd={r => editCards(c => [...c, r])}
                    onRemoveAt={i => editCards(c => c.filter((_, j) => j !== i))}
                    onClear={() => editCards(() => [])}
                  />
                  {draft.step === 'hand' && currentBettor && (
                    <button
                      onClick={toggleDouble}
                      className={`w-full py-3 border-4 border-black font-black uppercase tracking-tight ${
                        draft.hands[currentBettor.id].doubled ? 'bg-[#F7941D] text-white' : 'bg-white text-black'
                      }`}
                    >
                      {draft.hands[currentBettor.id].doubled
                        ? `Doubled down (bet ${fmt(draft.bets[currentBettor.id] * 2)})`
                        : 'Double down'}
                    </button>
                  )}
                </>
              )}

              {draft.step === 'results' && (
                <>
                  <div className="bg-black text-white p-3 flex items-center justify-between font-black uppercase">
                    <span className="text-xs tracking-widest">Dealer</span>
                    <span>{draft.dealer.length ? `${draft.dealer.join(' ')} · ${describeHand(draft.dealer)}` : 'No cards entered'}</span>
                  </div>
                  {bettors.map(p => {
                    const hand = draft.hands[p.id];
                    const outcome = outcomeFor(draft, p.id);
                    const bet = draft.bets[p.id];
                    const delta = outcome ? payout(bet, outcome, hand.doubled) : null;
                    return (
                      <div key={p.id} className="border-2 border-black p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-black uppercase tracking-tight">{p.name}</span>
                          <span className={`font-black text-xl ${delta && delta > 0 ? 'text-[#1FB25A]' : delta && delta < 0 ? 'text-[#E21B22]' : 'text-slate-500'}`}>
                            {delta === null ? 'Pick a result' : signed(delta)}
                          </span>
                        </div>
                        <p className="text-[11px] font-black text-slate-500 uppercase tracking-wide">
                          {hand.cards.length ? `${hand.cards.join(' ')} · ${describeHand(hand.cards)}` : 'No cards entered'}
                          {' · '}Bet {fmt(hand.doubled ? bet * 2 : bet)}{hand.doubled ? ' (doubled)' : ''}
                        </p>
                        <div className="grid grid-cols-4 gap-1.5">
                          {OUTCOMES.map(o => (
                            <button
                              key={o.id}
                              onClick={() => editDraft(d => ({ ...d, overrides: { ...d.overrides, [p.id]: o.id } }))}
                              className={`${chipBtn} py-2 text-[11px] uppercase ${outcome === o.id ? o.on : 'bg-white text-black'}`}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">
                    Results are worked out from the cards. Tap another to override (splits, insurance, house rules).
                  </p>
                </>
              )}
            </div>

            <div className="p-4 bg-[#FFF6E5] border-t-4 border-black grid grid-cols-2 gap-3 shrink-0">
              <button
                onClick={goBack}
                disabled={draft.step === 'bets'}
                className={`py-4 border-4 border-black font-black uppercase flex items-center justify-center gap-1 ${draft.step === 'bets' ? 'bg-slate-100 text-slate-300' : 'bg-white text-black'}`}
              >
                <ChevronLeft className="w-5 h-5 stroke-[3]" /> Back
              </button>
              {draft.step === 'results' ? (
                <button
                  onClick={settleRound}
                  disabled={!allDecided}
                  className={`py-4 border-4 border-black font-black uppercase flex items-center justify-center gap-1 ${allDecided ? 'bg-[#1FB25A] text-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]' : 'bg-slate-100 text-slate-300'}`}
                >
                  <Check className="w-5 h-5 stroke-[3]" /> Pay out
                </button>
              ) : (
                <button
                  onClick={goNext}
                  disabled={draft.step === 'bets' && totalBet === 0}
                  className={`py-4 border-4 border-black font-black uppercase flex items-center justify-center gap-1 ${
                    draft.step === 'bets' && totalBet === 0 ? 'bg-slate-100 text-slate-300' : 'bg-[#1FB25A] text-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
                  }`}
                >
                  {draft.step === 'bets' ? 'Deal' : 'Next'} <ChevronRight className="w-5 h-5 stroke-[3]" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {scanning && (
        <Scanner kind="blackjack" onScanComplete={handleScan} onClose={() => setScanning(false)} />
      )}
    </div>
  );
};

export default BlackjackScreen;
