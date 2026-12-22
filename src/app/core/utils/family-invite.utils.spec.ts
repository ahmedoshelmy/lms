import { describe, expect, it } from 'vitest';
import { inviteLink, inviteMessage, whatsAppLink, whatsAppNumber } from './family-invite.utils';

describe('family invites', () => {
  it('puts the token after the #, on the site the app is open at', () => {
    expect(inviteLink('https://mv-next.inite.tech/', 'abc')).toBe(
      'https://mv-next.inite.tech/activate#abc'
    );
  });

  it('reads Egyptian numbers however they were typed', () => {
    expect(whatsAppNumber('010 1234 5678')).toBe('201012345678');
    expect(whatsAppNumber('+20 101 234 5678')).toBe('201012345678');
    expect(whatsAppNumber('00201012345678')).toBe('201012345678');
    expect(whatsAppNumber('12')).toBeNull();
    expect(whatsAppNumber(null)).toBeNull();
  });

  it('opens a chat with the family when there is a number, and a blank one when not', () => {
    expect(whatsAppLink('01012345678', 'hi there')).toBe(
      'https://wa.me/201012345678?text=hi%20there'
    );
    expect(whatsAppLink(undefined, 'hi')).toBe('https://wa.me/?text=hi');
  });

  it('writes the message for the family, with the link and the code', () => {
    const message = inviteMessage({
      studentName: 'Mariam Adel',
      studentCode: 'MV-48213',
      link: 'https://mv.inite.tech/activate#abc',
      origin: 'https://mv.inite.tech',
    });
    expect(message).toContain("Mariam's account is ready");
    expect(message).toContain('https://mv.inite.tech/activate#abc');
    expect(message).toContain('MV-48213');
    expect(message).toContain('https://mv.inite.tech/login');
  });
});
