import React from 'react';
import { Modal, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { FloatingPanel, menuLayout } from './floating-panel';
let mockReducedMotion = false;
const mockCompletions: Array<(finished: boolean) => void> = [];
jest.mock('../theme', () => ({
  useTheme: () => ({ tokens: jest.requireActual('../theme').lightTokens, reducedMotion: mockReducedMotion }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  runOnJS: (fn: Function) => fn,
  withTiming: (value: number, _config: unknown, complete?: (finished: boolean) => void) => {
    if (complete) mockCompletions.push(complete);
    return value;
  },
}));
beforeEach(() => {
  mockReducedMotion = false;
  mockCompletions.length = 0;
});
const content = <Text>外观选项</Text>;
it('retains the modal until exit completes and ignores an outdated exit after reopening', () => {
  const close = jest.fn();
  const screen = render(
    <FloatingPanel visible onClose={close}>
      {content}
    </FloatingPanel>,
  );
  expect(screen.UNSAFE_getByType(Modal).props.animationType).toBe('none');
  fireEvent(screen.UNSAFE_getByType(Modal), 'show');
  fireEvent.press(screen.getByLabelText('关闭面板'));
  expect(close).toHaveBeenCalledTimes(1);
  screen.rerender(
    <FloatingPanel visible={false} onClose={close}>
      {content}
    </FloatingPanel>,
  );
  expect(screen.UNSAFE_getByType(Modal).props.visible).toBe(true);
  const oldExit = mockCompletions[0]!;
  screen.rerender(
    <FloatingPanel visible onClose={close}>
      {content}
    </FloatingPanel>,
  );
  act(() => oldExit(true));
  expect(screen.UNSAFE_getByType(Modal).props.visible).toBe(true);
  screen.rerender(
    <FloatingPanel visible={false} onClose={close}>
      {content}
    </FloatingPanel>,
  );
  act(() => mockCompletions[mockCompletions.length - 1]!(true));
  expect(screen.UNSAFE_queryByType(Modal)).toBeNull();
});
it('closes immediately with reduced motion and preserves native back handling', () => {
  mockReducedMotion = true;
  const close = jest.fn();
  const screen = render(
    <FloatingPanel visible onClose={close}>
      {content}
    </FloatingPanel>,
  );
  fireEvent(screen.UNSAFE_getByType(Modal), 'requestClose');
  expect(close).toHaveBeenCalledTimes(1);
  screen.rerender(
    <FloatingPanel visible={false} onClose={close}>
      {content}
    </FloatingPanel>,
  );
  expect(screen.UNSAFE_queryByType(Modal)).toBeNull();
  expect(mockCompletions).toHaveLength(0);
});

it('keeps a right-edge menu inside the window and flips it above low triggers', () => {
  const below = menuLayout({ x: 350, y: 60, width: 48, height: 48 }, 390, 820, 40, 24, 1);
  expect(below.left + below.width).toBeLessThanOrEqual(374);
  expect(below.top).toBe(114);
  const above = menuLayout({ x: 0, y: 660, width: 320, height: 54 }, 320, 760, 30, 16, 2);
  expect(above.left).toBe(16);
  expect(above.up).toBe(true);
  expect(above.bottom).toBe(106);
  expect(above.maxHeight).toBeLessThan(630);
});
