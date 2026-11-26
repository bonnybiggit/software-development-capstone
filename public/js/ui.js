const naira = new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

const eventDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  hour12: true, timeZone: 'Africa/Lagos',
});

export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  for (const child of children) node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  return node;
}

export function formatMoney(cents) {
  return naira.format(cents / 100);
}

export function formatEventDate(value) {
  return `${eventDate.format(new Date(value))} WAT`;
}

export function showMessage(node, message = '') {
  node.textContent = message;
  node.hidden = !message;
}
