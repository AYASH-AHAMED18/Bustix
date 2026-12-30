import type {
  BusType,
  SeatCategory,
  SeatSide,
  SeatingTemplate,
} from '@bustix/shared-config';

export const MAX_SEATS_PER_BUS = 80;
export const MIN_SEATS_PER_BUS = 1;

/**
 * Physical interior dimensions (metres) used for both the procedural 3D bus
 * model and the automatic 2D/3D seat placement. Stored positions are relative
 * to the bus centre (origin), with +Z pointing toward the rear and +X to the
 * right-hand side of the bus when facing forward.
 */
export interface SeatingTemplateSpec {
  template: SeatingTemplate;
  label: string;
  leftSeats: number;
  rightSeats: number;
  seatLettersLeft: string[];
  seatLettersRight: string[];
  seatXLeft: number[];
  seatXRight: number[];
  seatWidthM: number;
  seatDepthM: number;
  rowPitchM: number;
  aisleWidthM: number;
  frontZoneM: number;
  rearZoneM: number;
  interiorWidthM: number;
  interiorHeightM: number;
  premiumSide: SeatSide | null;
}

export const TEMPLATE_SPECS: Record<SeatingTemplate, SeatingTemplateSpec> = {
  STANDARD_2_2: {
    template: 'STANDARD_2_2',
    label: '2 + 2 Standard',
    leftSeats: 2,
    rightSeats: 2,
    seatLettersLeft: ['A', 'B'],
    seatLettersRight: ['C', 'D'],
    seatXLeft: [-0.95, -0.45],
    seatXRight: [0.45, 0.95],
    seatWidthM: 0.46,
    seatDepthM: 0.46,
    rowPitchM: 0.84,
    aisleWidthM: 0.44,
    frontZoneM: 2.25,
    rearZoneM: 0.95,
    interiorWidthM: 2.4,
    interiorHeightM: 2.05,
    premiumSide: null,
  },
  LUXURY_2_1: {
    template: 'LUXURY_2_1',
    label: '2 + 1 Luxury',
    leftSeats: 2,
    rightSeats: 1,
    seatLettersLeft: ['A', 'B'],
    seatLettersRight: ['C'],
    seatXLeft: [-0.93, -0.41],
    seatXRight: [0.66],
    seatWidthM: 0.52,
    seatDepthM: 0.5,
    rowPitchM: 0.92,
    aisleWidthM: 0.55,
    frontZoneM: 2.35,
    rearZoneM: 1.0,
    interiorWidthM: 2.4,
    interiorHeightM: 2.1,
    premiumSide: 'RIGHT',
  },
};

export interface SeatLayoutInput {
  totalSeats: number;
  template?: SeatingTemplate;
  busType?: BusType;
}

export interface GeneratedSeat {
  seatNumber: string;
  seatLetter: string;
  row: number;
  column: number;
  positionIndex: number;
  side: SeatSide;
  category: SeatCategory;
  x: number;
  z: number;
}

export interface GeneratedSeatLayout {
  template: SeatingTemplate;
  totalSeats: number;
  rows: number;
  leftSeats: number;
  aisleSeats: number;
  rightSeats: number;
  seatsPerRow: number;
  lengthM: number;
  widthM: number;
  heightM: number;
  aisleWidthM: number;
  rowPitchM: number;
  frontZoneM: number;
  rearZoneM: number;
  seatWidthM: number;
  seatDepthM: number;
  seats: GeneratedSeat[];
}

export function defaultTemplateForBusType(busType: BusType): SeatingTemplate {
  return busType === 'LUXURY' || busType === 'AC_LUXURY' ? 'LUXURY_2_1' : 'STANDARD_2_2';
}

export function getTemplateSpec(template: SeatingTemplate): SeatingTemplateSpec {
  return TEMPLATE_SPECS[template];
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Deterministically generates a seat layout from a seat count and template.
 *
 * Rules:
 *  - Seats are filled row by row, left block first then right block.
 *  - Left seats are A (window), B (aisle); right seats are C (aisle), D (window)
 *    for 2+2, or a single C seat for 2+1 (marked as PREMIUM).
 *  - The last row may be partial when capacity does not divide evenly.
 *  - Seat numbers are unique, human readable and deterministic: A01, B01, ...
 *  - 3D coordinates are derived from the same template spec used by the 2D view.
 */
export function generateSeatLayout(input: SeatLayoutInput): GeneratedSeatLayout {
  const { totalSeats } = input;
  if (!Number.isInteger(totalSeats) || totalSeats < MIN_SEATS_PER_BUS || totalSeats > MAX_SEATS_PER_BUS) {
    throw new Error(`Total seats must be an integer between ${MIN_SEATS_PER_BUS} and ${MAX_SEATS_PER_BUS}`);
  }
  const template = input.template ?? (input.busType ? defaultTemplateForBusType(input.busType) : 'STANDARD_2_2');
  const spec = getTemplateSpec(template);
  const seatsPerRow = spec.leftSeats + spec.rightSeats;
  const rows = Math.ceil(totalSeats / seatsPerRow);
  const lengthM = round3(spec.frontZoneM + rows * spec.rowPitchM + spec.rearZoneM);
  const firstRowZ = round3(-lengthM / 2 + spec.frontZoneM + spec.rowPitchM / 2);

  const columnOrder: { letter: string; side: SeatSide; x: number; blockIndex: number; sideIndex: number }[] = [
    ...spec.seatLettersLeft.map((letter, i) => ({
      letter,
      side: 'LEFT' as SeatSide,
      x: spec.seatXLeft[i],
      blockIndex: 0,
      sideIndex: i,
    })),
    ...spec.seatLettersRight.map((letter, i) => ({
      letter,
      side: 'RIGHT' as SeatSide,
      x: spec.seatXRight[i],
      blockIndex: spec.leftSeats,
      sideIndex: i,
    })),
  ];

  const seats: GeneratedSeat[] = [];
  for (let row = 1; row <= rows; row += 1) {
    for (let col = 0; col < seatsPerRow; col += 1) {
      if (seats.length >= totalSeats) break;
      const column = columnOrder[col];
      const category: SeatCategory = spec.premiumSide === column.side ? 'PREMIUM' : 'STANDARD';
      seats.push({
        seatNumber: `${column.letter}${String(row).padStart(2, '0')}`,
        seatLetter: column.letter,
        row,
        column: col,
        positionIndex: seats.length,
        side: column.side,
        category,
        x: column.x,
        z: round3(firstRowZ + (row - 1) * spec.rowPitchM),
      });
    }
  }

  return {
    template,
    totalSeats,
    rows,
    leftSeats: spec.leftSeats,
    aisleSeats: 1,
    rightSeats: spec.rightSeats,
    seatsPerRow,
    lengthM,
    widthM: spec.interiorWidthM,
    heightM: spec.interiorHeightM,
    aisleWidthM: spec.aisleWidthM,
    rowPitchM: spec.rowPitchM,
    frontZoneM: spec.frontZoneM,
    rearZoneM: spec.rearZoneM,
    seatWidthM: spec.seatWidthM,
    seatDepthM: spec.seatDepthM,
    seats,
  };
}

export interface LayoutDiff {
  added: GeneratedSeat[];
  removedSeatNumbers: string[];
  keptSeatNumbers: string[];
}

/**
 * Compares existing seat numbers with a newly generated layout.
 */
export function diffLayouts(existingSeatNumbers: string[], next: GeneratedSeatLayout): LayoutDiff {
  const existing = new Set(existingSeatNumbers);
  const nextNumbers = new Set(next.seats.map((s) => s.seatNumber));
  return {
    added: next.seats.filter((s) => !existing.has(s.seatNumber)),
    removedSeatNumbers: existingSeatNumbers.filter((n) => !nextNumbers.has(n)),
    keptSeatNumbers: next.seats.filter((s) => existing.has(s.seatNumber)).map((s) => s.seatNumber),
  };
}
