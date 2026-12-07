import {
  calculateEventCapacity,
} from './event-capacity';

describe('calculateEventCapacity', () => {
  it('calculates remaining attendee seats', () => {
    expect(
      calculateEventCapacity(50, 30),
    ).toEqual({
      capacity: 50,
      confirmedAttendeeCount: 30,
      remainingSeats: 20,
      isFull: false,
    });
  });

  it('returns full when all seats are occupied', () => {
    expect(
      calculateEventCapacity(50, 50),
    ).toEqual({
      capacity: 50,
      confirmedAttendeeCount: 50,
      remainingSeats: 0,
      isFull: true,
    });
  });

  it('returns all seats when no attendees are confirmed', () => {
    expect(
      calculateEventCapacity(50, 0),
    ).toEqual({
      capacity: 50,
      confirmedAttendeeCount: 0,
      remainingSeats: 50,
      isFull: false,
    });
  });

  it('supports unlimited capacity', () => {
    expect(
      calculateEventCapacity(null, 100),
    ).toEqual({
      capacity: null,
      confirmedAttendeeCount: 100,
      remainingSeats: null,
      isFull: false,
    });
  });

  it('never returns negative remaining seats', () => {
    expect(
      calculateEventCapacity(50, 51),
    ).toEqual({
      capacity: 50,
      confirmedAttendeeCount: 51,
      remainingSeats: 0,
      isFull: true,
    });
  });

  it('returns full for zero capacity', () => {
    expect(
      calculateEventCapacity(0, 0),
    ).toEqual({
      capacity: 0,
      confirmedAttendeeCount: 0,
      remainingSeats: 0,
      isFull: true,
    });
  });

  it('rejects negative attendee counts', () => {
    expect(
      () => calculateEventCapacity(50, -1),
    ).toThrow(RangeError);
  });

  it('rejects fractional attendee counts', () => {
    expect(
      () => calculateEventCapacity(50, 1.5),
    ).toThrow(RangeError);
  });

  it('rejects negative capacity', () => {
    expect(
      () => calculateEventCapacity(-1, 0),
    ).toThrow(RangeError);
  });

  it('rejects fractional capacity', () => {
    expect(
      () => calculateEventCapacity(10.5, 0),
    ).toThrow(RangeError);
  });

  it('rejects non-finite capacity', () => {
    expect(
      () => calculateEventCapacity(Infinity, 0),
    ).toThrow(RangeError);
  });

  it('rejects non-finite attendee counts', () => {
    expect(
      () => calculateEventCapacity(50, NaN),
    ).toThrow(RangeError);
  });
});