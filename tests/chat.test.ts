import { expect, it } from 'vitest';
import { doing, parts } from '../src/ui/chat';

it('chữ của AI chỉ nhận đậm và mã, thẻ HTML vẫn là chữ', () => {
  expect(parts('a **b** `c` <img src=x>')).toEqual([{ k: 'text', s: 'a ' }, { k: 'b', s: 'b' }, { k: 'text', s: ' ' }, { k: 'code', s: 'c' }, { k: 'text', s: ' <img src=x>' }]);
  expect(parts('x\n```js\nl()\n```y')).toEqual([{ k: 'text', s: 'x\n' }, { k: 'pre', s: 'l()\n' }, { k: 'text', s: 'y' }]); expect(parts('```\ndang viet')).toEqual([{ k: 'pre', s: 'dang viet' }]); expect(parts('2 ** 3')).toEqual([{ k: 'text', s: '2 ** 3' }]);
});
it('nói việc đang làm kể cả khi tham số lạ', () => { expect(doing('heroncad_draw', { entities: [1, 2] })).toBe('Vẽ 2 đối tượng'); expect(doing('heroncad_run', {})).toBe('Chạy lệnh '); expect(doing('la', { ids: 'x' })).toBe('Đọc bản vẽ'); });
