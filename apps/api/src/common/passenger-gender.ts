import type { PassengerGender } from '@bustix/shared-types';

export function normalizePassengerGender(value: unknown): PassengerGender | null {
  return value === 'MALE' || value === 'FEMALE' ? value : null;
}
