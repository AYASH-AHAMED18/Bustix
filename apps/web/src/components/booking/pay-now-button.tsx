'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { BookingDto } from '@bustix/shared-types';
import { apiErrorMessage } from '@/lib/api';
import { startPayment, submitPayHereForm } from '@/lib/payment';
import { Button, type ButtonProps } from '@/components/ui/button';

export function PayNowButton({
  booking,
  label = 'Pay now',
  variant = 'default',
  size = 'default',
  className,
  disabled,
}: {
  booking: Pick<BookingDto, 'id' | 'expiresAt' | 'status'>;
  label?: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const expired = booking.expiresAt ? new Date(booking.expiresAt).getTime() <= Date.now() : false;

  const pay = async () => {
    setLoading(true);
    try {
      const outcome = await startPayment(booking.id);
      if (outcome.kind === 'sandbox') {
        router.push(`/checkout/sandbox/${outcome.paymentId}`);
      } else {
        submitPayHereForm(outcome.url, outcome.fields);
      }
    } catch (e) {
      toast.error(apiErrorMessage(e));
      setLoading(false);
    }
  };

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      onClick={() => void pay()}
      disabled={disabled || loading || expired || booking.status !== 'PENDING'}
      title={expired ? 'The seat hold for this booking has expired' : undefined}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
      {expired ? 'Hold expired' : label}
    </Button>
  );
}
