/**
 * L0 glyph classes: what someone who cannot read the symbols still tells apart.
 * `string` and `comment` come from universal conventions (quote pairs, common comment openers),
 * not from any language grammar.
 */
export const Cls = {
  Space: 0,
  Word: 1,
  Digit: 2,
  Symbol: 3,
  Bracket: 4,
  String: 5,
  Comment: 6,
} as const;

export type ClsId = (typeof Cls)[keyof typeof Cls];

export const CLS_NAMES = ['space', 'word', 'digit', 'symbol', 'bracket', 'string', 'comment'] as const;
