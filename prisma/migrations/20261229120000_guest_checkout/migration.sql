-- Allow guest bookings, payments and seat holds without a user account.
ALTER TABLE "Booking" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "Booking" ADD COLUMN "guestSessionId" TEXT;
ALTER TABLE "Booking" ADD COLUMN "guestTokenHash" TEXT;
ALTER TABLE "Payment" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "SeatHold" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "SeatHold" ADD COLUMN "guestSessionId" TEXT;

CREATE UNIQUE INDEX "Booking_guestTokenHash_key" ON "Booking"("guestTokenHash");
CREATE INDEX "Booking_guestSessionId_idx" ON "Booking"("guestSessionId");
CREATE INDEX "SeatHold_guestSessionId_idx" ON "SeatHold"("guestSessionId");
