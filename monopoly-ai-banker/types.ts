
export interface Property {
  name: string;
  colorGroup?: string;
  cost: number;
  hotels?: number;
}

export interface Player {
  id: string;
  name: string;
  balance: number;
  properties: Property[];
  color: string;
}

export type AppScreen = 'setup' | 'game' | 'flip' | 'blackjack' | 'player-detail';

export interface ScanResult {
  detectedMoney: {
    denomination: number;
    count: number;
  }[];
  detectedProperties: string[];
  totalValue: number;
}

export type GameMode = 'banker' | 'flip' | 'blackjack';

/** One player's kept cards for a single round of the card-flip scorer. */
export interface FlipHand {
  numbers: number[];   // distinct number cards 0-12
  modifiers: number[]; // +2/+4/+6/+8/+10 cards
  x2: boolean;
  bust: boolean;
}

export interface FlipGame {
  players: Player[];
  rounds: Record<string, number>[]; // playerId -> points scored that round
  target: number;
}

export interface FlipScanResult {
  numbers: number[];
  modifiers: number[];
  hasX2: boolean;
  duplicate: boolean;
}

export type CardRank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';
export type BJOutcome = 'win' | 'lose' | 'push' | 'blackjack';

export interface BJHand {
  cards: CardRank[];
  doubled: boolean;
}

export interface BlackjackGame {
  players: Player[];
  chips: Record<string, number>;      // playerId -> current stack
  startingChips: number;
  rounds: Record<string, number>[];   // playerId -> chip change that round
  lastBets: Record<string, number>;   // pre-fills the next round's bets
}

export interface BlackjackScanResult {
  cards: string[];
}
