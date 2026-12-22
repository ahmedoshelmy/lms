/**
 * Turning an invite into something operations can send on WhatsApp.
 *
 * The link is built from the address the app is open at, so a link made on
 * the test site opens the test site. The token goes after `#`, which browsers
 * never send to a server.
 */
export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/activate#${token}`;
}

/** The first word of a name, for a friendly message. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name.trim();
}

/** The message for the family, ready to send as it is. */
export function inviteMessage(input: {
  studentName: string;
  studentCode: string;
  link: string;
  origin: string;
}): string {
  const child = firstName(input.studentName);
  return [
    `Hello from MindValley! ${child}'s account is ready.`,
    `Open this link to choose a password. It works once, within 7 days:`,
    input.link,
    `After that, sign in at ${input.origin.replace(/\/+$/, '')}/login with the student code ${input.studentCode} and your password.`,
  ].join('\n\n');
}

/**
 * A phone number as wa.me wants it: country code and digits, nothing else.
 * Numbers here are mostly Egyptian and often written locally (010…), so a
 * leading 0 on an 11-digit number becomes +20. Null when it cannot be read.
 */
export function whatsAppNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) digits = `20${digits.slice(1)}`;
  digits = digits.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** A WhatsApp link that opens a chat with the message typed in. */
export function whatsAppLink(phone: string | null | undefined, message: string): string {
  const number = whatsAppNumber(phone);
  const text = encodeURIComponent(message);
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}
