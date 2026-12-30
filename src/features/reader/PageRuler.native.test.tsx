import React from 'react';
import { Platform, UIManager } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { spreadLayout } from '../../reader/spread-layout';

jest.mock('../../ui/theme', () => ({
  ...jest.requireActual('../../ui/theme'),
  useTheme: () => ({
    isDark: true,
    reducedMotion: false,
    tokens: jest.requireActual('../../ui/theme').darkTokens,
  }),
}));

import { PageRuler } from './PageRuler';

const originalOS = Platform.OS;
const originalConfig = UIManager.getViewManagerConfig;

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  UIManager.getViewManagerConfig = originalConfig;
});

it('uses native VeaderRuler on Android and forwards drag, preview, and seek events', () => {
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  UIManager.getViewManagerConfig = jest.fn((name: string) =>
    name === 'VeaderRuler' ? ({} as any) : (null as any),
  );

  const layout = spreadLayout(419, 'rtl', false, true);
  const dragging = { current: false };
  const preview = jest.fn();
  const seek = jest.fn();

  const screen = render(
    <PageRuler
      layout={layout}
      page={3}
      count={419}
      double={false}
      showCounter
      color="#9A9AA3"
      surfaceColor="#16161B"
      dragging={dragging}
      preview={preview}
      seek={seek}
    />,
  );

  const nativeNode = screen.UNSAFE_getByType('VeaderRuler' as any);
  const props = nativeNode.props;
  expect(props.groupCount).toBe(419);
  expect(props.pageCount).toBe(419);
  expect(props.currentGroup).toBe(layout.toGroup(3));
  expect(props.isLtr).toBe(false);
  expect(props.showCounter).toBe(true);
  expect(props.style.height).toBe(82);

  props.onDragStateChange({ nativeEvent: { dragging: true } });
  expect(dragging.current).toBe(true);

  props.onPreviewGroup({ nativeEvent: { group: layout.toGroup(25) } });
  expect(preview).toHaveBeenCalledWith(25);

  props.onSeekGroup({ nativeEvent: { group: layout.toGroup(42) } });
  expect(dragging.current).toBe(false);
  expect(preview).toHaveBeenLastCalledWith();
  expect(seek).toHaveBeenCalledWith(42);

  fireEvent(screen.getByLabelText('阅读进度'), 'accessibilityAction', {
    nativeEvent: { actionName: 'increment' },
  });
  expect(seek).toHaveBeenLastCalledWith(4);
});
