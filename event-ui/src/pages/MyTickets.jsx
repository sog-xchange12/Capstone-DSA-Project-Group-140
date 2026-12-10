import { Link as RouterLink } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Alert, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { useMyBookings } from '../hooks/useMyBookings.js';
import { formatDate, formatMoney } from '../lib/format.js';
import { acceptWaitlistOffer, cancelBooking, getRefundPreview, listWaitlistOffers } from '../api/api.js';

const STATUS_COLOR = { paid: 'success', checked_in: 'success', pending: 'warning', cancelled: 'default', refunded: 'default' };

export default function MyTickets() {
  const { bookings, status, error } = useMyBookings();
  const [notice, setNotice] = useState('');
  const [offers, setOffers] = useState([]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    listWaitlistOffers()
      .then(({ offers: entries }) => setOffers(entries.filter((entry) => entry.status === 'offered')))
      .catch((err) => setNotice(err.message));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleAccept(entryId) {
    try {
      await acceptWaitlistOffer(entryId);
      setOffers((current) => current.filter((entry) => entry.id !== entryId));
      setNotice('Waitlist offer accepted.');
    } catch (err) {
      setNotice(err.message);
    }
  }
  async function handleCancel(reference) {
    try {
      const preview = await getRefundPreview(reference);
      if (!window.confirm(`Refund ${formatMoney(preview.refundCents)}. Confirm cancellation?`)) return;
      await cancelBooking(reference);
      setNotice('Booking cancelled.');
      window.location.reload();
    } catch (err) {
      setNotice(err.message);
    }
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4" component="h1">
        My tickets
      </Typography>
      {notice && <Alert severity={notice === 'Booking cancelled.' ? 'success' : 'error'}>{notice}</Alert>}
      {offers.map((offer) => {
        const remainingSeconds = Math.max(0, Math.ceil((new Date(offer.expiresAt).getTime() - now) / 1000));
        return (
          <Alert
            key={offer.id}
            severity="warning"
            action={
              <Button
                color="inherit"
                size="small"
                disabled={remainingSeconds === 0}
                onClick={() => handleAccept(offer.id)}
              >
                Accept
              </Button>
            }
          >
            Waitlist seat offer: {remainingSeconds > 0
              ? `expires in ${remainingSeconds} second${remainingSeconds === 1 ? '' : 's'}`
              : 'offer expired'}
          </Alert>
        );
      })}

      {status === 'loading' && <Typography role="status">Loading your tickets…</Typography>}
      {status === 'error' && <Alert severity="error">Could not load your tickets. {error}</Alert>}
      {status === 'empty' && (
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Typography role="status">You have no tickets yet.</Typography>
          <Button component={RouterLink} to="/" variant="contained">
            Find an event
          </Button>
        </Stack>
      )}

      {status === 'ready' && (
        <Stack component="ul" spacing={2} sx={{ listStyle: 'none', p: 0, m: 0 }}>
          {bookings.map((b) => (
            <Paper key={b.reference} component="li" variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <Typography variant="h6" component="h2">
                    {b.event.title}
                  </Typography>
                  <Typography color="text.secondary">
                    {b.event.venue}, {b.event.city} · {formatDate(b.event.startsAt)}
                  </Typography>
                  <Typography sx={{ mt: 1 }}>
                    {b.quantity} × {b.tierName} · {formatMoney(b.amountCents)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Reference <strong>{b.reference}</strong>
                  </Typography>
                </div>
                <Chip label={b.status} color={STATUS_COLOR[b.status] ?? 'default'} size="small" />
              </Stack>
              {(b.status === 'paid' || b.status === 'pending') && (
                <Button sx={{ mt: 2 }} color="error" variant="outlined" onClick={() => handleCancel(b.reference)}>
                  Cancel booking
                </Button>
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
