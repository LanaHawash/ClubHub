import { resolveBoardTermReminders } from './board-reminder-timing';
const day = 86400000;
const base = new Date('2030-06-01T00:00:00Z');
const at = (days: number) => new Date(base.getTime() + days * day);
const input = { startAt: base, endAt: at(30), endedAt: null, activationWatermark: at(-1) };
describe('Board reminder timing', () => {
  it.each([
    [-1, []], [0, ['STARTED']], [22, ['STARTED']],
    [23, ['STARTED', 'ENDING_7_DAYS']], [29, ['STARTED', 'ENDING_7_DAYS']],
    [30, ['ENDED']], [31, ['ENDED']],
  ] as Array<[number, string[]]>)('resolves day %s', (days, expected) => {
    expect(resolveBoardTermReminders({ ...input, now: at(days) }).map(r => r.milestone)).toEqual(expected);
  });
  it('suppresses historical start', () => {
    expect(resolveBoardTermReminders({ ...input, now: at(23), activationWatermark: at(1) }).map(r => r.milestone)).toEqual(['ENDING_7_DAYS']);
  });
  it('uses early termination', () => {
    expect(resolveBoardTermReminders({ ...input, now: at(5), endedAt: at(4) })).toEqual([{ milestone: 'ENDED', scheduledFor: at(4) }]);
  });
  it('supports indefinite terms', () => {
    expect(resolveBoardTermReminders({ ...input, now: at(50), endAt: null }).map(r => r.milestone)).toEqual(['STARTED']);
  });
  it('suppresses obsolete end after extension', () => {
    expect(resolveBoardTermReminders({ ...input, now: at(30), endAt: at(60) }).map(r => r.milestone)).toEqual(['STARTED']);
  });
});
