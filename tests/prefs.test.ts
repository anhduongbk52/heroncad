import { afterEach, expect, it, vi } from 'vitest';
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
const boot = async (saved: object) => { vi.resetModules(); vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved), setItem() {} }); return (await import('../src/ui/prefs')).prefs; };
it('does not reopen the command history while the command line is hidden', async () => {
  expect(await boot({ hist: true, cmd: false })).toMatchObject({ hist: false, cmd: false, histH: 168 });
  expect(await boot({ hist: true, cmd: true, histH: 300 })).toMatchObject({ hist: true, cmd: true, histH: 300 });
});
