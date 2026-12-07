import * as api from '../api.js';
import { formatMoney } from '../ui.js';

const ticketsList = document.querySelector('#tickets-list');
const pageMessage = document.querySelector('#page-message');

async function loadTickets() {
  ticketsList.textContent = 'Loading your tickets...';
  pageMessage.textContent = '';

  try {
    const result = await api.listMyBookings();
    ticketsList.replaceChildren();

    if (!result.bookings || result.bookings.length === 0) {
      ticketsList.textContent = 'You have no bookings yet.';
    } else {
      for (const booking of result.bookings) {
        const card = document.createElement('article');
        card.className = 'card';

        const title = document.createElement('h2');
        title.textContent = booking.event?.title || 'Event';

        const details = document.createElement('p');
        details.textContent =
          `Ticket: ${booking.tierName || 'Standard'} | ` +
          `Quantity: ${booking.quantity} | ` +
          `Amount: ${formatMoney(booking.amountCents)}`;

        const reference = document.createElement('p');
        reference.textContent = `Reference: ${booking.reference}`;

        const status = document.createElement('p');
        status.textContent = `Payment status: ${booking.status}`;
        card.append(title, details, reference, status);

        if (booking.status === 'paid') {
          const qrButton = document.createElement('button');
          qrButton.textContent = 'Show QR code';
          qrButton.addEventListener('click', async () => {
            try {
              const { code } = await api.getBookingQr(booking.reference);
              const qr = document.createElement('pre');
              qr.textContent = code;
              qrButton.replaceWith(qr);
            } catch (error) {
              pageMessage.textContent = error.message;
            }
          });
          card.append(qrButton);
        }

        if (booking.status === 'paid' || booking.status === 'pending') {
          const cancel = document.createElement('button');
          cancel.textContent = 'Cancel booking';
          cancel.addEventListener('click', async () => {
            try {
              const preview = await api.getRefundPreview(booking.reference);
              if (!window.confirm(`Refund ${formatMoney(preview.refundCents)}. Confirm cancellation?`)) return;
              await api.cancelBooking(booking.reference);
              await loadTickets();
            } catch (error) {
              pageMessage.textContent = error.message;
            }
          });
          card.append(cancel);
        }

        ticketsList.append(card);
      }
    }

    const waitlist = await api.listWaitlist();
    for (const offer of waitlist.offers ?? []) {
      if (offer.status !== 'offered') continue;

      const card = document.createElement('article');
      card.className = 'card';
      const heading = document.createElement('h2');
      heading.textContent = 'Waitlist offer';
      const countdown = document.createElement('p');
      countdown.setAttribute('role', 'timer');
      const accept = document.createElement('button');
      accept.textContent = 'Accept';

      function tick() {
        const remaining = Math.max(0, Math.ceil((new Date(offer.expiresAt).getTime() - Date.now()) / 1000));
        countdown.textContent = remaining > 0
          ? `Offer expires in ${remaining} second${remaining === 1 ? '' : 's'}`
          : 'Offer has expired';
        accept.disabled = remaining === 0;
      }

      tick();
      const timer = window.setInterval(tick, 1000);
      accept.addEventListener('click', async () => {
        try {
          await api.acceptWaitlistOffer(offer.id);
          window.clearInterval(timer);
          await loadTickets();
        } catch (error) {
          window.clearInterval(timer);
          pageMessage.textContent = error.message;
          await loadTickets();
        }
      });

      card.append(heading, countdown, accept);
      ticketsList.append(card);
    }
  } catch (error) {
    ticketsList.textContent = 'Could not load your tickets.';
    pageMessage.textContent = error.message;
  }
}

loadTickets();
