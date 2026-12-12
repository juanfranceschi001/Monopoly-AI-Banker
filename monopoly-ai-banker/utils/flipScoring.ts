import type { FlipGame, FlipHand, Player } from '../types';

export const FLIP_NUMBERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const FLIP_MODIFIERS = [2, 4, 6, 8, 10];
export const FLIP_SEVEN_BONUS = 15;
export const FLIP_DEFAULT_TARGET = 200;
export const FLIP_MAX_NUMBERS = 7;

export const emptyHand = (): FlipHand => ({ numbers: [], modifiers: [], x2: false, bust: false });

/**
 * Round score: bust scores 0. Otherwise sum the number cards, double that sum
 * if an x2 was kept (modifier cards are NOT doubled), add the +N modifiers,
 * then add the bonus for seven different number cards.
 */
export const scoreHand = (hand: FlipHand): number => {
  if (hand.bust) return 0;
  const numberSum = hand.numbers.reduce((s, n) => s + n, 0);
  const modifierSum = hand.modifiers.reduce((s, m) => s + m, 0);
  const distinct = new Set(hand.numbers).size;
  const bonus = distinct >= FLIP_MAX_NUMBERS ? FLIP_SEVEN_BONUS : 0;
  return (hand.x2 ? numberSum * 2 : numberSum) + modifierSum + bonus;
};

export const playerTotal = (game: FlipGame, playerId: string): number =>
  game.rounds.reduce((s, r) => s + (r[playerId] || 0), 0);

/**
 * Checked after a round is saved. Nobody at the target yet -> null.
 * Highest total at/over the target wins; a tie for highest -> 'tie' (play on).
 */
export const findWinner = (game: FlipGame): Player | 'tie' | null => {
  if (game.rounds.length === 0) return null;
  const totals = game.players.map(p => ({ p, t: playerTotal(game, p.id) }));
  const best = Math.max(...totals.map(x => x.t));
  if (best < game.target) return null;
  const leaders = totals.filter(x => x.t === best);
  return leaders.length === 1 ? leaders[0].p : 'tie';
};
