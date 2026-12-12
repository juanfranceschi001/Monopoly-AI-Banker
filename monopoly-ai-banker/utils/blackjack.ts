import type { BJHand, BJOutcome, CardRank } from '../types';

export const CARD_RANKS: CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const BJ_STARTING_CHIPS = 1000;

const rankValue = (r: CardRank): number =>
  r === 'A' ? 1 : r === 'J' || r === 'Q' || r === 'K' ? 10 : parseInt(r, 10);

export interface HandValue {
  total: number;
  soft: boolean;      // an ace is currently counted as 11
  bust: boolean;
  blackjack: boolean; // exactly two cards totalling 21
}

/** Aces count 11 when that doesn't bust the hand, otherwise 1. */
export const handValue = (cards: CardRank[]): HandValue => {
  const hard = cards.reduce((s, c) => s + rankValue(c), 0);
  const hasAce = cards.includes('A');
  const soft = hasAce && hard + 10 <= 21;
  const total = soft ? hard + 10 : hard;
  return { total, soft, bust: total > 21, blackjack: cards.length === 2 && total === 21 };
};

export const describeHand = (cards: CardRank[]): string => {
  if (cards.length === 0) return 'No cards';
  const v = handValue(cards);
  if (v.blackjack) return 'Blackjack!';
  if (v.bust) return `Bust (${v.total})`;
  return v.soft ? `Soft ${v.total}` : `${v.total}`;
};

/**
 * Player hand vs dealer hand. Returns null when there isn't enough to decide
 * (no player cards, or no dealer cards unless the player already busted).
 * Order matters: a player bust loses even if the dealer also busts.
 */
export const decideOutcome = (player: BJHand, dealer: CardRank[]): BJOutcome | null => {
  if (player.cards.length === 0) return null;
  const p = handValue(player.cards);
  if (p.bust) return 'lose';
  if (dealer.length === 0) return null;
  const d = handValue(dealer);
  if (p.blackjack && !player.doubled) return d.blackjack ? 'push' : 'blackjack';
  if (d.blackjack) return 'lose';
  if (d.bust) return 'win';
  if (p.total > d.total) return 'win';
  if (p.total < d.total) return 'lose';
  return 'push';
};

/** Chip change for one hand. Blackjack pays 3:2; a doubled hand risks twice the bet. */
export const payout = (bet: number, outcome: BJOutcome, doubled: boolean): number => {
  const stake = doubled ? bet * 2 : bet;
  switch (outcome) {
    case 'blackjack': return bet * 1.5;
    case 'win': return stake;
    case 'lose': return -stake;
    case 'push': return 0;
  }
};

/** Map whatever the AI read ("ace", "10", "king", "Q") to a card rank, or null. */
export const normalizeRank = (raw: string): CardRank | null => {
  const s = String(raw).trim().toUpperCase();
  const words: Record<string, CardRank> = { ACE: 'A', JACK: 'J', QUEEN: 'Q', KING: 'K', TEN: '10', T: '10', '1': 'A' };
  const r = (words[s] || s) as CardRank;
  return CARD_RANKS.includes(r) ? r : null;
};
