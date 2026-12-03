import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { vi } from 'vitest';

if (!globalThis.crypto?.randomUUID) {
  Object.defineProperty(globalThis, 'crypto', {
    value: {
      randomUUID: () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    },
    configurable: true,
  });
}

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

if (!('Notification' in window)) {
  Object.defineProperty(window, 'Notification', {
    value: class NotificationMock {
      static permission: NotificationPermission = 'default';
      static requestPermission = vi.fn(async () => 'default');
      constructor() {}
    },
    configurable: true,
  });
}
