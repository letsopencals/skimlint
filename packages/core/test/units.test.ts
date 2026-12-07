import { describe, expect, it } from 'vitest';
import { isFunctionLike } from '../src/study/units.js';

describe('isFunctionLike', () => {
  it('keeps functions and methods across languages', () => {
    expect(isFunctionLike('func (c *Chunk) last() int {\n\treturn c.n\n}')).toBe(true);
    expect(isFunctionLike('def handle(self, request):\n    return None')).toBe(true);
    expect(isFunctionLike('public function toString(): string\n{\n    return "";\n}')).toBe(true);
    expect(isFunctionLike('export const pick = (\n  items: Item[],\n) => items[0];')).toBe(true);
    expect(isFunctionLike('@Override\npublic byte[] read() throws IOException {\n  return buf;\n}')).toBe(true);
  });

  it('drops imports, types, preprocessor fragments and macro blocks', () => {
    expect(isFunctionLike('import (\n\t"iter"\n\t"sync"\n\n\tradix "github.com/gohugoio/go-radix"\n)')).toBe(false);
    expect(isFunctionLike('from pandas._libs import (\n    lib,\n    missing,\n)')).toBe(false);
    expect(isFunctionLike('if TYPE_CHECKING:\n    from typing import Any\n    from x import y')).toBe(false);
    expect(isFunctionLike('export type Options = {\n  a: string;\n  b: number;\n};')).toBe(false);
    expect(isFunctionLike('#endif\n        public void Flush()\n        {\n        }')).toBe(false);
    expect(isFunctionLike('cfg_not_io_driver! {\n    pub fn x() {}\n}')).toBe(false);
  });
});
