import { api } from './api.js';

const form = document.querySelector('#checkin-form');
const code = document.querySelector('#code');
const result = document.querySelector('#result');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  result.textContent = 'Checking...';
  try {
    const data = await api('/api/checkin', { method: 'POST', body: { code: code.value.trim() } });
    result.textContent = `Checked in ${data.quantity} ticket(s): ${data.reference}`;
  } catch (error) {
    result.textContent = error.message || 'Check-in failed';
  }
});
