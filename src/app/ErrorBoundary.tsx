import React from 'react';
import { Text, View } from 'react-native';
import { Button } from '../ui/components/button';
import { useTheme } from '../ui/theme';

type Props = { children: React.ReactNode; onReturnToLibrary?: () => void };

function Recovery({ reload, back }: { reload: () => void; back: () => void }) {
  const { tokens } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: tokens.colors.background }}>
      <Text accessibilityRole="alert" style={[tokens.typography.body, { color: tokens.colors.text, textAlign: 'center' }]}>
        页面显示出错，请重新加载或返回书架。
      </Text>
      <Button label="重新加载" onPress={reload} />
      <Button label="返回书架" variant="secondary" onPress={back} />
    </View>
  );
}

export class ErrorBoundary extends React.Component<Props> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(error, info.componentStack);
  }

  private reload = () => this.setState({ failed: false });

  render() {
    if (!this.state.failed) return this.props.children;
    // Remounting the root shell starts at the library. The reader can instead
    // return through the existing shell, preserving its library state.
    return <Recovery reload={this.reload} back={this.props.onReturnToLibrary ?? this.reload} />;
  }
}
