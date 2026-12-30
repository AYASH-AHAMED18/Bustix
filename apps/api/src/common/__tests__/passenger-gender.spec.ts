import { normalizePassengerGender } from '../passenger-gender';

describe('normalizePassengerGender', () => {
  it('accepts only the supported passenger genders', () => {
    expect(normalizePassengerGender('MALE')).toBe('MALE');
    expect(normalizePassengerGender('FEMALE')).toBe('FEMALE');
  });

  it('returns null for missing, legacy, or unexpected values', () => {
    expect(normalizePassengerGender(null)).toBeNull();
    expect(normalizePassengerGender(undefined)).toBeNull();
    expect(normalizePassengerGender('')).toBeNull();
    expect(normalizePassengerGender('male')).toBeNull();
    expect(normalizePassengerGender('OTHER')).toBeNull();
    expect(normalizePassengerGender({ gender: 'MALE' })).toBeNull();
  });
});
