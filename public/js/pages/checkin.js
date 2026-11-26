import { api } from '../api.js';
import { mountNavigation, signInUrl } from '../navigation.js';
import { readTicketImage } from '../qr.js';
import { el, formatEventDate, showMessage } from '../ui.js';

const form = document.querySelector('#checkin');
const status = document.querySelector('#status');
const error = document.querySelector('#error');
const result = document.querySelector('#result');
const button = form.querySelector('button');
mountNavigation();

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  button.disabled = true;
  showMessage(error);
  showMessage(result);
  try {
    const admission = await api.checkIn({ eventId: form.elements.eventId.value, token: form.elements.token.value.trim() });
    showMessage(result, `Admitted · ${admission.reference} · ${formatEventDate(admission.checkedInAt)}`);
  } catch (failure) {
    showMessage(error, failure.checkedInAt
      ? `${failure.message}. First scanned ${formatEventDate(failure.checkedInAt)}.`
      : failure.message);
  } finally {
    button.disabled = false;
    form.elements.token.focus();
    form.elements.token.select();
  }
});

async function enablePhotoScanner() {
  if (!globalThis.createImageBitmap) return;
  let detector;
  try {
    if ((await globalThis.BarcodeDetector?.getSupportedFormats())?.includes('qr_code')) {
      detector = new BarcodeDetector({ formats: ['qr_code'] });
    }
  } catch {
    // The local PNG reader remains available.
  }
  document.querySelector('#image-label').hidden = false;
  form.elements.image.addEventListener('change', async () => {
    const [file] = form.elements.image.files;
    if (!file) return;
    let bitmap;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Photo too large');
      bitmap = await createImageBitmap(file);
      let token;
      if (detector) token = (await detector.detect(bitmap))[0]?.rawValue;
      if (!token) {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d');
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        token = readTicketImage(context.getImageData(0, 0, canvas.width, canvas.height));
      }
      if (!token) throw new Error('No QR found');
      form.elements.token.value = token;
      form.requestSubmit();
    } catch {
      showMessage(error, 'No readable QR code found. Upload the downloaded ticket PNG or paste the signed ticket code.');
    } finally {
      bitmap?.close();
      form.elements.image.value = '';
    }
  });
}

try {
  const events = await api.staffEvents();
  status.textContent = events.length ? 'Paste a signed ticket code or scan a ticket image.' : 'No events have been assigned to you.';
  for (const event of events) form.elements.eventId.append(el('option', { value: event.id }, [event.title]));
  form.hidden = events.length === 0;
  if (events.length) await enablePhotoScanner();
} catch (failure) {
  status.textContent = '';
  showMessage(error, failure.message);
  if (failure.code === 'UNAUTHENTICATED') error.after(el('a', { href: signInUrl() }, ['Sign in']));
}
