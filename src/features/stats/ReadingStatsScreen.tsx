import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View, useWindowDimensions } from 'react-native';
import { statsRepository } from '../../data/stats-repository';
import type { ReadingStatsRange, ReadingStatsSummary } from '../../domain/models';
import { Button } from '../../ui/components/button';
import { ProgressBar } from '../../ui/components/progress-bar';
import { Screen } from '../../ui/components/screen';
import { ScreenHeader } from '../../ui/components/screen-header';
import { SegmentedControl } from '../../ui/components/segmented-control';
import { useScreenStyles } from '../../ui/screen-styles';
import { useTheme } from '../../ui/theme';
import { formatReadingDuration } from '../shared/library-ui';
import { DailyBars } from './daily-bars';

const duration = formatReadingDuration;

function BarList({
  rows,
  formatValue = duration,
}: {
  rows: Array<{ id?: number; name: string; subtitle?: string; value: number; detail: string }>;
  formatValue?: (value: number) => string;
}) {
  const { styles } = useScreenStyles();
  const { tokens } = useTheme();
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <View style={{ gap: 13 }}>
      {rows.length ? (
        rows.map((row, idx) => (
          <View key={row.id ?? row.name} style={{ flexDirection: 'row', gap: 14, paddingVertical: 6 }}>
            <Text
              style={[
                tokens.typography.caption,
                { color: tokens.colors.mutedText, marginTop: 2, minWidth: 18 },
              ]}
            >
              {String(idx + 1).padStart(2, '0')}
            </Text>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Text numberOfLines={2} style={[styles.rowTitle, { flex: 1 }]}>
                  {row.name}
                </Text>
                <Text style={styles.meta}>{formatValue(row.value)}</Text>
              </View>
              {!!row.subtitle && (
                <Text numberOfLines={2} style={styles.meta}>
                  {row.subtitle}
                </Text>
              )}
              <ProgressBar value={row.value / max} height={4} />
              <Text style={[styles.meta]}>{row.detail}</Text>
            </View>
          </View>
        ))
      ) : (
        <Text style={styles.meta}>暂无数据</Text>
      )}
    </View>
  );
}

export function ReadingStatsScreen({ back }: { back: () => void }) {
  const { styles, uiStyles } = useScreenStyles();
  const { tokens } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const [range, setRange] = useState<ReadingStatsRange>('7d');
  const [summary, setSummary] = useState<ReadingStatsSummary>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void statsRepository
      .getSummary(range)
      .then((value) => {
        if (active) setSummary(value);
      })
      .catch((reason) => {
        if (active) setError(String(reason));
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [range, attempt]);

  return (
    <Screen scroll>
      <ScreenHeader title="阅读统计" back={back} />
      <SegmentedControl
        label="统计范围"
        value={range}
        onChange={setRange}
        options={[
          { value: '7d', label: '7天' },
          { value: '30d', label: '30天' },
          { value: 'all', label: '全部' },
        ]}
      />
      {error ? (
        <View>
          <Text style={{ color: tokens.colors.danger }}>{error}</Text>
          <Button label="重新加载统计" onPress={() => setAttempt((n) => n + 1)} />
        </View>
      ) : loading || !summary ? (
        <View style={uiStyles.loadingState}>
          <ActivityIndicator color={tokens.colors.primary} />
          <Text style={styles.meta}>正在计算阅读数据…</Text>
        </View>
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              marginTop: 4,
              backgroundColor: tokens.colors.surface,
              borderRadius: tokens.radius.group,
              paddingVertical: 10,
            }}
          >
            {[
              [
                '时长',
                summary.totalDurationMs < 3600000
                  ? String(Math.round(summary.totalDurationMs / 60000))
                  : (summary.totalDurationMs / 3600000).toFixed(1),
                summary.totalDurationMs < 3600000 ? '分钟' : '小时',
              ],
              ['页数', String(summary.totalPages)],
              ['作品', String(summary.bookCount)],
              ['完成章节', String(summary.completedChapterCount)],
            ].map(([label, value, unit]) => (
              <View
                key={label}
                style={{
                  width: fontScale > 1.15 || width < 380 ? '50%' : '25%',
                  paddingVertical: 8,
                  alignItems: 'center',
                }}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[
                    tokens.typography.figure,
                    { color: label === '时长' ? tokens.colors.primary : tokens.colors.text },
                  ]}
                >
                  {value}
                </Text>
                <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText, marginTop: 4 }]}>
                  {unit ? label + ' · ' + unit : label}
                </Text>
              </View>
            ))}
          </View>
          <View style={styles.statsPanel}>
            <Text style={styles.sectionTitle}>每日阅读时长</Text>
            <DailyBars summary={summary} />
          </View>
          <View style={styles.statsPanel}>
            <Text style={styles.sectionTitle}>按作品</Text>
            <BarList
              rows={summary.byBook.map((row) => ({
                id: row.id,
                name: row.title,
                subtitle: row.chapterTitle,
                value: row.durationMs,
                detail: `${row.pages} 页 · ${Math.round(row.progress * 100)}%`,
              }))}
            />
          </View>
          <View style={styles.statsPanel}>
            <Text style={styles.sectionTitle}>按标签</Text>
            <BarList
              rows={summary.byTag.map((row) => ({
                name: row.name,
                value: row.durationMs,
                detail: `${row.pages} 页`,
              }))}
            />
          </View>
          <View style={styles.statsPanel}>
            <Text style={styles.sectionTitle}>按作者</Text>
            <BarList
              rows={summary.byAuthor.map((row) => ({
                name: row.name,
                value: row.durationMs,
                detail: `${row.pages} 页`,
              }))}
            />
          </View>
        </>
      )}
    </Screen>
  );
}
