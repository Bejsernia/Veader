import React from 'react';
import { GestureResponderEvent, Text, View } from 'react-native';
import { spreadLayout } from '../../reader/spread-layout';
import { useTheme } from '../../ui/theme';

type Props = {
  layout: ReturnType<typeof spreadLayout>;
  page: number;
  count: number;
  double: boolean;
  color: string;
  dragging: React.MutableRefObject<boolean>;
  preview: (page?: number) => void;
  seek: (page: number) => void;
};

export function PageRuler({ layout, page, count, double, color, dragging, preview, seek }: Props) {
  const { tokens } = useTheme();
  const step = double ? 86 : 52;
  const [position, setPosition] = React.useState<number>();
  const cursor = React.useRef({ x: 0, time: 0, group: 0 });
  const origin = layout.toGroup(page);
  const center = position ?? origin;
  const nearest = Math.round(center);
  React.useEffect(() => () => { dragging.current = false; }, [dragging]);
  function move({ nativeEvent: { pageX, timestamp } }: GestureResponderEvent) {
    if (!dragging.current) return;
    const last = cursor.current;
    const dx = last.x - pageX;
    const dt = timestamp - last.time;
    const speed = dt > 0 ? Math.abs(dx) / dt : 0;
    const gain = Math.min(10, Math.max(1, speed * 3 - 1));
    const group = Math.min(layout.groupCount - 1, Math.max(0, last.group + dx * gain / step));
    cursor.current = { group, x: pageX, time: timestamp };
    setPosition(group);
    preview(layout.firstPage(Math.round(group)));
  }
  function finish(commit: boolean) {
    if (!dragging.current) return;
    dragging.current = false;
    setPosition(undefined);
    preview();
    const group = Math.round(cursor.current.group);
    if (commit && group !== origin) seek(layout.firstPage(group));
  }
  return <View accessible accessibilityRole="adjustable" accessibilityLabel="阅读进度"
    accessibilityValue={{ min: 1, max: count, now: (position == null ? page : layout.firstPage(nearest)) + 1 }}
    accessibilityActions={[{name:'increment'}, {name:'decrement'}]}
    onAccessibilityAction={({nativeEvent}) => {
      const sign = layout.firstPage(0) === 0 ? 1 : -1;
      const group = origin + (nativeEvent.actionName === 'increment' ? sign : -sign);
      if (group >= 0 && group < layout.groupCount) seek(layout.firstPage(group));
    }}
    style={{ height: 48, overflow: 'hidden', justifyContent: 'center' }}
    onStartShouldSetResponder={() => layout.groupCount > 1}
    onResponderGrant={({ nativeEvent }) => {
      dragging.current = true;
      cursor.current = { x: nativeEvent.pageX, time: nativeEvent.timestamp, group: origin };
    }}
    onResponderMove={move}
    onResponderRelease={event => { move(event); finish(true); }}
    onResponderTerminate={() => finish(false)}>
    {Array.from({length: 15}, (_, i) => nearest + i - 7).map(group => {
      if (group < 0 || group >= layout.groupCount) return null;
      const first = layout.firstPage(group) + 1;
      return <Text key={group} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}
        style={{ position: 'absolute', left: '50%', width: step, textAlign: 'center',
          transform: [{ translateX: (group - center - 0.5) * step }],
          fontVariant: ['tabular-nums'], fontWeight: '600', fontSize: 14,
          color: group === nearest ? tokens.colors.accentText : color }}>
        {layout.pages(group).length === 1 ? first : first + '–' + (first + 1)}
      </Text>;
    })}
    <View pointerEvents="none" style={{ position:'absolute', alignSelf:'center', bottom:1, height:7, width:3, borderRadius:2, backgroundColor: tokens.colors.accent }} />
  </View>;
}
