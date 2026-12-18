import { describe, expect, it } from 'vitest';

import { createLoginThrottle } from './login-throttle';

describe('login throttle', () => {
  it('blocks a name after five failures for fifteen minutes', () => {
    const throttle = createLoginThrottle();
    for (let i = 0; i < 5; i += 1) {
      expect(throttle.blocked('Invite', 0)).toBe(false);
      throttle.failed('Invite', 0);
    }
    expect(throttle.blocked('invite', 1_000)).toBe(true);
    expect(throttle.blocked('autre', 1_000)).toBe(false);
    expect(throttle.blocked('invite', 15 * 60 * 1000)).toBe(false);
  });

  it('forgets failures after a success', () => {
    const throttle = createLoginThrottle();
    for (let i = 0; i < 5; i += 1) throttle.failed('invite', 0);
    throttle.succeeded('INVITE');
    expect(throttle.blocked('invite', 0)).toBe(false);
  });

  it('caps attempts for the whole site at sixty per minute', () => {
    const throttle = createLoginThrottle();
    for (let i = 0; i < 60; i += 1) expect(throttle.blocked(`nom${i}`, 0)).toBe(false);
    expect(throttle.blocked('nom-suivant', 0)).toBe(true);
    expect(throttle.blocked('nom-suivant', 60_000)).toBe(false);
  });
});
