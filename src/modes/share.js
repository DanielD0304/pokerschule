// Teilen-Code für eine Entscheidung in Flop, River und Duell (Format in src/core/share.js).
import { encodeShare } from '../core/share.js';
import { isSpotKey } from '../core/spots.js';

/** Code oder '' (kein Knopf), wenn die Situation nicht teilbar ist. */
export const shareCode = (key, board, hero, choice) => isSpotKey(key) ? encodeShare({ key, board, hero, choice }) : '';
