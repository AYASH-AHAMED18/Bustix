'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { api, apiErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';
import { Alert } from '@/components/ui/feedback';
import { formatLKR } from '@/lib/utils';

export function CancelBookingDialog({
  bookingId,
  reference,
  refundAmount,
  mode = 'customer',
  open,
  onOpenChange,
  onDone,
}: {
  bookingId: string;
  reference: string;
  refundAmount?: number;
  mode?: 'customer' | 'admin';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      const path = mode === 'admin' ? `/admin/bookings/${bookingId}/cancel` : `/bookings/${bookingId}/cancel`;
      await api(path, { method: 'POST', body: { reason: reason.trim() || undefined } });
      toast.success(mode === 'admin' ? 'Booking cancelled' : 'Booking cancelled — any paid amount will be refunded');
      await queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
      await queryClient.invalidateQueries({ queryKey: ['bookings'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      await queryClient.invalidateQueries({ queryKey: ['seat-map'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      onOpenChange(false);
      setReason('');
      onDone?.();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
            Cancel booking {reference}?
          </DialogTitle>
          <DialogDescription>
            Your seats will be released immediately and offered to other travellers. This action cannot be undone.
            {typeof refundAmount === 'number' && refundAmount > 0 ? (
              <>
                {' '}
                A refund of <span className="font-bold text-ink">{formatLKR(refundAmount)}</span> will be initiated to your original payment method.
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Field label="Reason for cancelling" htmlFor="cancel-reason" hint="Optional · helps us improve">
          <Textarea
            id="cancel-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={300}
            placeholder="e.g. Plans changed, found another departure…"
          />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Keep booking
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={loading}>
            Yes, cancel booking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
