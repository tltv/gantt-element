import { describe, expect, test } from 'vitest';
import { matchesKey, parseKeyCombination } from '../src/util/keyBindings';

function matches(combination: string, init: KeyboardEventInit): boolean {
  return matchesKey(new KeyboardEvent('keydown', init), parseKeyCombination(combination)!);
}

describe('key combinations', () => {
  test.each<[string, KeyboardEventInit]>([
    ['Ctrl+Shift+Enter', { key: 'Enter', ctrlKey: true, shiftKey: true }],
    [' shift + control + ENTER ', { key: 'Enter', ctrlKey: true, shiftKey: true }],
    ['Cmd+Left', { key: 'ArrowLeft', metaKey: true }],
    ['Space', { key: ' ' }],
    [' ', { key: ' ' }],
    ['Esc', { key: 'Escape' }],
    ['Ctrl+Plus', { key: '+', ctrlKey: true }],
    ['a', { key: 'A' }], // Caps Lock
    ['?', { key: '?', shiftKey: true }],
    ['Shift+1', { key: '!', code: 'Digit1', shiftKey: true }],
    ['Alt+N', { key: '˜', code: 'KeyN', altKey: true }], // macOS
    ['Ctrl+K', { key: 'л', code: 'KeyK', ctrlKey: true }], // Cyrillic layout
    ['@', { key: '@', code: 'KeyQ', ctrlKey: true, altKey: true, modifierAltGraph: true }], // AltGr on Windows
  ])('%s matches %o', (combination, init) => {
    expect(matches(combination, init)).toBe(true);
  });

  test.each<[string, KeyboardEventInit]>([
    ['Enter', { key: 'Enter', shiftKey: true }],
    ['Ctrl+Enter', { key: 'Enter' }],
    ['Ctrl+Enter', { key: 'Enter', ctrlKey: true, altKey: true }],
    ['Space', { key: ' ', shiftKey: true }],
    ['a', { key: 'A', code: 'KeyA', shiftKey: true }],
    ['1', { key: '!', code: 'Digit1', shiftKey: true }],
    ['Ctrl+Q', { key: 'a', code: 'KeyQ', ctrlKey: true }], // French layout
  ])('%s does not match %o', (combination, init) => {
    expect(matches(combination, init)).toBe(false);
  });

  test.each(['', 'Ctrl', 'Ctrl+', 'Foo+Enter', 'Enter+Ctrl'])('"%s" is invalid', (value) => {
    expect(parseKeyCombination(value)).toBeNull();
  });
});
