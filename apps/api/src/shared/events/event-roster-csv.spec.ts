import {
  buildRosterCsv,
  escapeCsvCell,
} from './event-roster-csv';

describe('Event roster CSV', () => {
  it.each([
    '=1+1',

    '+123',

    '-123',

    '@SUM(A1:A2)',

    '  =1+1',

    '\t=1+1',

    '\r=1+1',

    '\n=1+1',

    '＝1+1',
  ])(
    'neutralizes spreadsheet formula input: %s',

    value => {
      expect(
        escapeCsvCell(value),
      ).toBe(`"'${value}"`);
    },
  );

  it('escapes embedded double quotes', () => {
    expect(
      escapeCsvCell('Student "Name"'),
    ).toBe('"Student ""Name"""');
  });

  it('preserves commas inside quoted cells', () => {
    expect(
      escapeCsvCell('Student, Name'),
    ).toBe('"Student, Name"');
  });

  it('preserves Arabic text', () => {
    expect(
      escapeCsvCell('طالب جامعي'),
    ).toBe('"طالب جامعي"');
  });

  it('serializes null and undefined safely', () => {
    expect(escapeCsvCell(null)).toBe('""');

    expect(escapeCsvCell(undefined)).toBe('""');
  });

  it('serializes decimal strings without rounding', () => {
    expect(
      escapeCsvCell('20.00'),
    ).toBe('"20.00"');
  });

  it('builds a correctly formatted CSV document', () => {
    expect(
      buildRosterCsv(
        ['Name', 'Amount'],

        [
          ['Student A', '10.00'],

          ['Student B', '20.00'],
        ],
      ),
    ).toBe(
      '"Name","Amount"\r\n' +
      '"Student A","10.00"\r\n' +
      '"Student B","20.00"',
    );
  });
});