import { diffLayouts, generateSeatLayout } from '@bustix/seat-layout';

describe('seat layout generator', () => {
  it('generates exactly totalSeats with unique sequential seat numbers', () => {
    const layout = generateSeatLayout({ totalSeats: 10 });
    expect(layout.totalSeats).toBe(10);
    expect(layout.seats).toHaveLength(10);
    const numbers = layout.seats.map((s) => s.seatNumber);
    expect(new Set(numbers).size).toBe(10);
    expect(layout.rows).toBe(3); // ceil(10 / 4) for 2+2 template
  });

  it('supports odd capacity for 2+1 luxury template', () => {
    const layout = generateSeatLayout({ totalSeats: 7, busType: 'LUXURY' });
    expect(layout.totalSeats).toBe(7);
  });

  it('rejects zero or negative capacity', () => {
    expect(() => generateSeatLayout({ totalSeats: 0 })).toThrow();
    expect(() => generateSeatLayout({ totalSeats: -3 })).toThrow();
  });

  it('diffLayouts reports removed and added seat numbers', () => {
    const layout = generateSeatLayout({ totalSeats: 8 });
    const next = generateSeatLayout({ totalSeats: 10 });
    const diff = diffLayouts(layout.seats.map((s) => s.seatNumber), next);
    expect(diff.added).toHaveLength(2);
    expect(diff.keptSeatNumbers).toHaveLength(8);
  });
});
