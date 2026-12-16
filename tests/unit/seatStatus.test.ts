import { describe, it, expect } from 'vitest';
import { seatStatus } from '../../src/utils/seats';

const real = (seatsAvailable: number) => ({ seatsAvailable });
const interestList = { seatsAvailable: 0, isInterestList: true };

describe('seatStatus', () => {
  it('is open when any real section has a seat', () => {
    expect(seatStatus([real(0), interestList, real(1)])).toBe('open');
  });

  it('is full when every real section is, over-enrolled ones included', () => {
    expect(seatStatus([real(0), real(-1), interestList])).toBe('full');
  });

  it('never calls an interest list full', () => {
    expect(seatStatus([interestList])).toBe('interest');
  });
});
