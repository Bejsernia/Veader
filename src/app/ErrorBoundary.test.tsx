import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ErrorBoundary } from './ErrorBoundary';

jest.mock('../ui/theme', () => ({
  ...jest.requireActual('../ui/theme'),
  useTheme: () => ({ tokens: jest.requireActual('../ui/theme').lightTokens, reducedMotion: true }),
}));

it.each(['重新加载', '返回书架'])('logs a render failure and recovers via %s', action => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const error = new Error('render failure');
  let fail = true;
  function Child() {
    if (fail) throw error;
    return <Text>阅读器已恢复</Text>;
  }
  const tree = <ErrorBoundary><Child /></ErrorBoundary>;
  try {
    const screen = render(tree);
    expect(log).toHaveBeenCalledWith(error, expect.any(String));
    expect(screen.getByText('页面显示出错，请重新加载或返回书架。')).toBeTruthy();
    fail = false;
    fireEvent.press(screen.getByLabelText(action));
    expect(screen.getByText('阅读器已恢复')).toBeTruthy();
    screen.unmount();
  } finally {
    log.mockRestore();
  }
});
