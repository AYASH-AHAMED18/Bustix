import { test, expect, type Locator, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { generateSeatLayout } from '@bustix/seat-layout';
import type {
  PassengerGender,
  ScheduleSeatDto,
  SeatMapDto,
  SeatStatus,
} from '@bustix/shared-types';

const SCHEDULE_ID = 'e2e-gender-schedule';

const GENDERED_SEATS: Record<string, { status: SeatStatus; passengerGender: PassengerGender | null }> = {
  A02: { status: 'BOOKED', passengerGender: 'FEMALE' },
  B02: { status: 'BOOKED', passengerGender: 'MALE' },
  C02: { status: 'BOOKED', passengerGender: null },
};

function buildMockSeatMap(): SeatMapDto {
  const generated = generateSeatLayout({ totalSeats: 8, template: 'STANDARD_2_2' });
  const seats: ScheduleSeatDto[] = generated.seats.map((seat) => {
    const override = GENDERED_SEATS[seat.seatNumber];
    return {
      scheduleSeatId: `ss-${seat.seatNumber}`,
      seatId: `seat-${seat.seatNumber}`,
      seatNumber: seat.seatNumber,
      seatLetter: seat.seatLetter,
      row: seat.row,
      column: seat.column,
      side: seat.side,
      category: seat.category,
      x: seat.x,
      z: seat.z,
      status: override?.status ?? 'AVAILABLE',
      price: 1640,
      heldUntil: null,
      heldByMe: false,
      isActive: true,
      passengerGender: override?.passengerGender ?? null,
    };
  });
  const departAt = new Date(Date.now() + 7 * 86_400_000);
  const arriveAt = new Date(departAt.getTime() + 4 * 3_600_000);

  return {
    schedule: {
      id: SCHEDULE_ID,
      busId: 'bus-e2e',
      routeId: 'route-e2e',
      departAt: departAt.toISOString(),
      arriveAt: arriveAt.toISOString(),
      status: 'SCHEDULED',
      notes: null,
      recurringGroupId: null,
      createdAt: new Date().toISOString(),
      durationMinutes: 240,
      basePrice: 1640,
      availableSeats: 5,
      totalSeats: 8,
      bookedSeats: 3,
      bus: {
        id: 'bus-e2e',
        name: 'Bustix E2E Coach',
        registrationNumber: 'WP-E2E-1234',
        busType: 'NORMAL',
        operatorName: 'Bustix Travels',
        totalSeats: 8,
        seatingTemplate: 'STANDARD_2_2',
        amenities: [],
      },
      route: {
        id: 'route-e2e',
        name: 'E2E Colombo → Kandy',
        origin: 'Colombo',
        destination: 'Kandy',
        distanceKm: 115,
        estimatedMinutes: 240,
        description: null,
        status: 'ACTIVE',
        stops: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    },
    layout: {
      id: 'layout-e2e',
      busId: 'bus-e2e',
      template: 'STANDARD_2_2',
      totalSeats: generated.totalSeats,
      rows: generated.rows,
      leftSeats: generated.leftSeats,
      aisleSeats: generated.aisleSeats,
      rightSeats: generated.rightSeats,
      lengthM: generated.lengthM,
      widthM: generated.widthM,
      aisleWidthM: generated.aisleWidthM,
      rowPitchM: generated.rowPitchM,
      version: 1,
      generatedAt: new Date().toISOString(),
    },
    seats,
    currency: 'LKR',
    holdMinutes: 10,
    maxSeatsPerBooking: 6,
  };
}

async function openMockedSeatSelection(page: Page): Promise<SeatMapDto> {
  const map = buildMockSeatMap();
  await page.route(`**/api/schedules/${SCHEDULE_ID}/seats`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: map }),
    });
  });
  await page.goto(`/seat-selection/${SCHEDULE_ID}`);
  await expect(page.getByRole('button', { name: '2D Plan' })).toBeVisible({ timeout: 30_000 });
  return map;
}

function seatButton(page: Page, seatNumber: string): Locator {
  return page.locator(`button[data-seat-number="${seatNumber}"]`);
}

function tooltip(page: Page): Locator {
  return page.getByRole('tooltip');
}

async function mouseLeaveSeat(page: Page): Promise<void> {
  await page.mouse.move(5, 5);
  await expect(tooltip(page)).toHaveCount(0, { timeout: 5_000 });
}

type CameraSpec = { position: [number, number, number]; target: [number, number, number] };

function overviewCamera(map: SeatMapDto): CameraSpec {
  return {
    position: [0, 5.6, map.layout.lengthM / 2 + 2.6],
    target: [0, 0.35, 0.2],
  };
}

function topCamera(map: SeatMapDto): CameraSpec {
  return {
    position: [0, Math.max(map.layout.lengthM * 0.92 + 2.5, 9), 0.8],
    target: [0, 0, 0.2],
  };
}

function projectSeat(
  box: { x: number; y: number; width: number; height: number },
  seat: ScheduleSeatDto,
  cameraSpec: CameraSpec,
): { x: number; y: number } {
  const camera = new PerspectiveCamera(42, box.width / box.height, 0.1, 80);
  camera.position.set(...cameraSpec.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(...cameraSpec.target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const projected = new Vector3(seat.x, 1, seat.z).project(camera);
  return {
    x: box.x + ((projected.x + 1) / 2) * box.width,
    y: box.y + ((1 - (projected.y + 1) / 2)) * box.height,
  };
}

async function expect3DTooltip(
  page: Page,
  map: SeatMapDto,
  seatNumber: string,
  cameraSpec: CameraSpec,
  expectedText: RegExp,
): Promise<void> {
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const seat = map.seats.find((s) => s.seatNumber === seatNumber);
  expect(seat).toBeTruthy();
  const point = projectSeat(box!, seat!, cameraSpec);
  const offsets: [number, number][] = [
    [0, -8],
    [0, 0],
    [0, 8],
    [-8, -8],
    [8, -8],
    [0, -16],
    [0, 16],
  ];
  for (const [dx, dy] of offsets) {
    await page.mouse.move(point.x + dx, point.y + dy);
    try {
      await expect(tooltip(page)).toContainText(expectedText, { timeout: 1_000 });
      if (await tooltip(page).isVisible()) return;
    } catch {
      // Try a nearby projection offset while the software WebGL canvas settles.
    }
  }
  throw new Error(`3D tooltip for seat ${seatNumber} did not show ${expectedText}`);
}

test.describe('passenger gender tooltips on desktop', () => {
  test.use({ viewport: { width: 600, height: 820 } });

  test('2D tooltips show male, female, and historical fallback without exposing available seats', async ({ page }) => {
    await openMockedSeatSelection(page);
    await page.getByRole('button', { name: '2D Plan' }).click();

    await seatButton(page, 'A02').hover();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toContainText(/Seat A02/i);
    await expect(tooltip(page)).toContainText(/Female passenger/i);
    await mouseLeaveSeat(page);

    await seatButton(page, 'B02').hover();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toContainText(/Male passenger/i);
    await mouseLeaveSeat(page);

    await seatButton(page, 'C02').hover();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toContainText(/Gender information unavailable/i);
    await mouseLeaveSeat(page);

    const available = seatButton(page, 'D02');
    await available.hover();
    await expect(tooltip(page)).toHaveCount(0);
    await expect(available).toHaveAttribute('aria-label', /available/i);
    await expect(available).not.toHaveAttribute('aria-label', /male|female|gender/i);

    await seatButton(page, 'A02').focus();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toContainText(/Female passenger/i);
  });

  test('3D tooltips match 2D data, close on leave, and camera changes preserve selection', async ({ page }) => {
    test.setTimeout(240_000);
    const map = await openMockedSeatSelection(page);

    await expect3DTooltip(page, map, 'A02', overviewCamera(map), /Female passenger/i);
    await expect3DTooltip(page, map, 'B02', overviewCamera(map), /Male passenger/i);
    await expect(tooltip(page)).toContainText(/Male passenger/i);
    await mouseLeaveSeat(page);

    await page.getByRole('button', { name: '2D Plan' }).click();
    const available = seatButton(page, 'D02');
    await available.click();
    await expect(available).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: '3D Cabin' }).click();
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(800);
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 120, cy + 10, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByRole('button', { name: 'Remove seat D02' })).toBeVisible();

    await page.getByRole('button', { name: 'Top', exact: true }).click();
    await page.waitForTimeout(2_000);
    await expect3DTooltip(page, map, 'A02', topCamera(map), /Female passenger/i);
    await expect(page.getByRole('button', { name: 'Remove seat D02' })).toBeVisible();

    await page.getByRole('button', { name: '2D Plan' }).click();
    await expect(seatButton(page, 'D02')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('passenger gender tooltips on mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('tap opens tooltip, outside tap closes it, and tapping an available seat selects it', async ({ page }) => {
    await openMockedSeatSelection(page);
    await page.getByRole('button', { name: '2D Plan' }).tap();

    const booked = seatButton(page, 'A02');
    await expect(booked).toBeVisible();
    await booked.tap();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toContainText(/Female passenger/i);
    const box = await tooltip(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);

    await page.touchscreen.tap(4, 400);
    await expect(tooltip(page)).toHaveCount(0, { timeout: 5_000 });

    await booked.tap();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toContainText(/Female passenger/i);

    const available = seatButton(page, 'D02');
    await available.tap();
    await expect(tooltip(page)).toHaveCount(0, { timeout: 5_000 });
    await expect(available).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Remove seat D02' })).toBeVisible();
  });
});
