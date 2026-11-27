import React, { useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable } from '@/src/components/core/interactive';
import { webPanelBackground } from '@/src/constants/theme';
import { useThemeColor } from '@/src/hooks/use-theme-color';
import type { CashFlowForecast, ForecastPoint } from '@/src/helpers/CashFlowForecast';
import type { MonthlyAccountBalance, MonthlyData } from '@/src/types/charts';
import ChartSkeleton from './chart-skeleton';
import TimeSeriesChart, { type ChartPeriod } from './time-series-chart';

export type ForecastChartKind = 'balance' | 'cashflow';

export const forecastParts = ['recorded', 'scheduled', 'estimated'] as const;
export const forecastDirections = ['income', 'expense'] as const;
export const forecastOpacity = { recorded: 1, scheduled: 0.65, estimated: 0.3 };
export const forecastDirectionLabels = { income: 'Income', expense: 'Expenses' };
export const forecastCurrency = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
});
const partLabels = { recorded: 'Recorded', scheduled: 'Scheduled', estimated: 'Estimated' };
const shortMonth = new Intl.DateTimeFormat('en', { month: 'short' });
const longMonth = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });

export const forecastTotal = (
  point: ForecastPoint,
  direction: (typeof forecastDirections)[number],
) => forecastParts.reduce((sum, part) => sum + point[part][direction], 0);

const titleFor = (kind: ForecastChartKind) =>
  kind === 'balance' ? 'Balance' : 'Income and expenses';

type ChartProps = {
  kind: ForecastChartKind;
  forecast: CashFlowForecast | null;
  balanceHistory?: MonthlyData[];
  isLoading?: boolean;
  error?: string | null;
};

type TimelinePeriod = ChartPeriod & {
  point: ForecastPoint;
  future: boolean;
  actual: boolean;
  accounts?: MonthlyAccountBalance[];
};

const periodKey = (forecast: CashFlowForecast, point: ForecastPoint) =>
  forecast.periodType + ':' + point.date.getTime();

function forecastTimeline(
  forecast: CashFlowForecast,
  todayKey: string,
  balanceHistory?: MonthlyData[],
): TimelinePeriod[] {
  const yearly = forecast.periodType === 'year';
  return forecast.points.flatMap((point) => {
    const current = point.date.getTime() === forecast.currentPeriod.getTime();
    const future = point.date >= forecast.currentPeriod;
    const name = yearly ? String(point.date.getFullYear()) : longMonth.format(point.date);
    const accounts = future
      ? undefined
      : balanceHistory?.find(
          (datum) =>
            datum.year === point.date.getFullYear() &&
            (yearly || datum.monthIndex === point.date.getMonth()),
        )?.accounts;
    const period: TimelinePeriod = {
      key: periodKey(forecast, point),
      label: yearly ? (current ? '' : name) : shortMonth.format(point.date),
      detail: name + (future ? ' · Forecast' : ''),
      partial: point.partialHistory,
      point,
      future,
      actual: false,
      accounts,
    };
    return current
      ? [
          {
            ...period,
            key: todayKey,
            label: yearly ? name : 'Today',
            detail: name + ' · Actual',
            future: false,
            actual: true,
          },
          period,
        ]
      : [period];
  });
}

export function ForecastChart({
  kind,
  forecast,
  balanceHistory,
  isLoading,
  error,
  expanded = false,
  showLegend = true,
  sideDetails = false,
  detailsNote,
  height,
}: ChartProps & {
  expanded?: boolean;
  showLegend?: boolean;
  sideDetails?: boolean;
  detailsNote?: React.ReactNode;
  height?: number;
}) {
  const [selected, setSelected] = useState<{ anchor: string; key: string } | null>(null);
  const { width } = useWindowDimensions();
  const text = useThemeColor({}, 'text');
  const muted = useThemeColor({ light: '#617068', dark: '#AEB8B2' }, 'tabIconDefault');
  const border = useThemeColor({ light: '#D8E1DC', dark: '#414C46' }, 'cardBorder');
  const income = useThemeColor({ light: '#298965', dark: '#7FCF9D' }, 'tint');
  const expense = useThemeColor({ light: '#B75E57', dark: '#F09292' }, 'tint');
  const colors = { income, expense };

  if (isLoading) return <ChartSkeleton variant="forecast" height={120} />;
  if (!forecast || error) {
    return (
      <View style={[styles.empty, height ? { height } : undefined]}>
        <Text style={[styles.note, { color: muted }]}>
          {error ? 'Forecast data could not be loaded.' : 'No data for this period.'}
        </Text>
      </View>
    );
  }

  const { periodType, totals, currentPeriod } = forecast;
  const yearly = periodType === 'year';
  const todayKey = periodType + ':actual:' + currentPeriod.getTime();
  const anchorKey =
    totals.date.getTime() === currentPeriod.getTime() ? todayKey : periodKey(forecast, totals);
  const timeline = forecastTimeline(forecast, todayKey, balanceHistory);
  const selectedKey = selected?.anchor === anchorKey ? selected.key : anchorKey;
  const active =
    timeline.find((period) => period.key === selectedKey) ??
    timeline.find((period) => period.key === anchorKey) ??
    timeline[0];

  const balance = kind === 'balance';
  const monthlyOverview = !yearly && forecast.points.length === 12;
  const chartHeight = height ?? (expanded ? (width >= 700 ? 238 : 170) : undefined);
  const amountFor = (
    period: (typeof timeline)[number],
    direction: (typeof forecastDirections)[number],
  ) => {
    if (!period.point.observed) return NaN;
    return period.future
      ? forecastTotal(period.point, direction)
      : period.point.recorded[direction];
  };
  const balanceFor = (period: (typeof timeline)[number]) => {
    if (!period.point.observed) return NaN;
    return period.future ? period.point.balance.closing : period.point.balance.beforeForecast;
  };
  const balanceParts = active.future
    ? [
        {
          label:
            active.point.date.getTime() === currentPeriod.getTime()
              ? 'Current balance'
              : 'Opening balance',
          value: active.point.balance.beforeForecast,
        },
        { label: 'Scheduled change', value: active.point.balance.scheduled },
        { label: 'Estimated change', value: active.point.balance.estimated },
        { label: 'Projected closing balance', value: balanceFor(active) },
      ]
    : [{ label: active.actual ? 'Current balance' : 'Closing balance', value: balanceFor(active) }];

  const plot = (
    <TimeSeriesChart
      key={periodType}
      periods={timeline}
      labelAllPeriods={yearly || (monthlyOverview && sideDetails)}
      series={
        balance
          ? [
              {
                id: 'balance',
                name: 'Balance',
                color: income,
                values: timeline.map(balanceFor),
              },
            ]
          : forecastDirections.map((key) => ({
              id: key,
              name: forecastDirectionLabels[key],
              color: colors[key],
              values: timeline.map((period) => amountFor(period, key)),
            }))
      }
      areaSeriesId={balance ? 'balance' : 'income'}
      projection={
        monthlyOverview && !timeline.some((period) => period.future)
          ? undefined
          : { anchorKey, forecastAnchorKey: todayKey, historyFraction: monthlyOverview ? 0.7 : 0.6 }
      }
      showLegend={showLegend && !balance && !sideDetails}
      legendMinSeries={2}
      height={sideDetails ? undefined : chartHeight}
      selectedKey={active.key}
      onSelectKey={(key) => setSelected({ anchor: anchorKey, key })}
      footerSummary={(index) => {
        const period = timeline[index];
        if (!period.point.observed) return { label: 'No data', value: NaN };
        return balance
          ? { label: period.future ? 'Projected balance' : 'Balance', value: balanceFor(period) }
          : {
              label: period.future ? 'Projected net' : 'Net',
              value: amountFor(period, 'income') - amountFor(period, 'expense'),
            };
      }}
    />
  );
  const details = expanded && active.point.observed && (
    <View style={sideDetails ? styles.section : [styles.breakdown, { borderColor: border }]}>
      <Text style={[styles.subtitle, { color: text }]}>{active.detail}</Text>
      {balance ? (
        balanceParts.map(({ label, value }) => (
          <View key={label} style={styles.breakdownRow}>
            <Text style={[styles.note, styles.name, { color: muted }]}>{label}</Text>
            <Text style={[styles.note, styles.value, { color: text }]}>
              {forecastCurrency.format(value)}
            </Text>
          </View>
        ))
      ) : (
        <>
          <View style={styles.breakdownRow}>
            <View style={styles.name} />
            {forecastDirections.map((key) => (
              <Text key={key} style={[styles.note, styles.value, { color: colors[key] }]}>
                {forecastDirectionLabels[key]}
              </Text>
            ))}
          </View>
          {(active.future ? forecastParts : (['recorded'] as const)).map((part) => (
            <View key={part} style={styles.breakdownRow}>
              <Text style={[styles.note, styles.name, { color: muted }]}>{partLabels[part]}</Text>
              {forecastDirections.map((key) => (
                <Text key={key} style={[styles.note, styles.value, { color: text }]}>
                  {forecastCurrency.format(active.point[part][key])}
                </Text>
              ))}
            </View>
          ))}
        </>
      )}
      {balance &&
        active.accounts &&
        active.accounts.length > 1 &&
        active.accounts.map((account) => (
          <View key={account.accountId} style={styles.breakdownRow}>
            <Text style={[styles.note, styles.name, { color: muted }]}>{account.accountName}</Text>
            <Text style={[styles.note, styles.value, { color: text }]}>
              {forecastCurrency.format(account.balance)}
            </Text>
          </View>
        ))}
    </View>
  );

  return (
    <View
      style={
        sideDetails
          ? [styles.sideLayout, { height: chartHeight }]
          : expanded
            ? styles.section
            : chartHeight
              ? { height: chartHeight }
              : styles.fill
      }
      accessibilityLabel={
        (yearly ? 'Annual ' : 'Monthly ') +
        (balance ? 'balance forecast chart' : 'income and expense chart')
      }
    >
      {sideDetails ? (
        <>
          <View style={styles.plot}>{plot}</View>
          <ScrollView
            style={[styles.sideDetails, { borderColor: border }]}
            contentContainerStyle={styles.section}
          >
            <View style={styles.legend}>
              {(balance ? (['income'] as const) : forecastDirections).map((key) => (
                <View key={key} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors[key] }]} />
                  <Text style={[styles.note, { color: text }]}>
                    {balance ? 'Balance' : forecastDirectionLabels[key]}
                  </Text>
                </View>
              ))}
            </View>
            {details}
            {detailsNote}
          </ScrollView>
        </>
      ) : (
        <>
          {plot}
          {details}
        </>
      )}
    </View>
  );
}

export function ForecastFocusPanel({
  account,
  onClose,
  ...chart
}: ChartProps & { account: string; onClose: () => void }) {
  const background = useThemeColor(webPanelBackground, 'cardBackground');
  const border = useThemeColor({ light: '#D8E1DC', dark: '#414C46' }, 'cardBorder');
  const text = useThemeColor({}, 'text');
  const muted = useThemeColor({}, 'tabIconDefault');
  const { width, height } = useWindowDimensions();
  const web = Platform.OS === 'web';
  const sideDetails = web && width >= 700;
  const plotHeight = sideDetails ? Math.max(150, Math.min(380, height - 175)) : undefined;
  const { forecast } = chart;
  const includesForecast =
    forecast && forecast.points.some((point) => point.date >= forecast.currentPeriod);
  const detailsNote = forecast && includesForecast && !chart.error && (
    <Text style={[styles.note, { color: muted }]}>
      {!forecast.hasEstimate
        ? 'Showing recorded and scheduled amounts. More data is needed to estimate the rest.'
        : chart.kind === 'balance'
          ? 'The dashed line shows the projected closing balance, including scheduled and estimated changes.'
          : 'The estimate combines up to 12 months of history, seasonal patterns from up to five prior years, this year’s trend and the pace so far this month.'}
      {forecast.hasEstimate && ' Isolated outliers are excluded from the estimate.'}
    </Text>
  );

  return (
    <Modal visible transparent onRequestClose={onClose} animationType="none">
      <View
        style={styles.overlay}
        onPointerUp={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <View
          style={[
            styles.panel,
            web && styles.webPanel,
            { backgroundColor: background, borderColor: border },
          ]}
        >
          <View style={styles.panelHeader}>
            <View style={styles.heading}>
              <Text style={[styles.title, { color: text }]}>{titleFor(chart.kind)}</Text>
              <Text style={[styles.note, { color: muted }]}>
                {account === 'All' ? 'All accounts' : account}
                {` · ${chart.forecast?.periodType === 'year' ? 'Annual' : 'Monthly'}`}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close chart"
              style={[styles.close, { borderColor: border }]}
            >
              <MaterialIcons name="close" size={19} color={text} />
            </Pressable>
          </View>
          <ScrollView
            style={web ? styles.fill : styles.panelScroll}
            contentContainerStyle={styles.section}
          >
            <ForecastChart
              {...chart}
              expanded
              sideDetails={sideDetails}
              height={plotHeight}
              detailsNote={sideDetails ? detailsNote : undefined}
            />
            {!sideDetails && detailsNote}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 11, lineHeight: 15 },
  subtitle: { fontSize: 12, fontWeight: '700' },
  fill: { flex: 1, minHeight: 0 },
  empty: { flex: 1, padding: 8, justifyContent: 'center', alignItems: 'center' },
  section: { gap: 8 },
  sideLayout: { flexDirection: 'row', gap: 22 },
  plot: { flex: 1, minWidth: 0, minHeight: 0 },
  sideDetails: { width: 260, flexGrow: 0, borderLeftWidth: 1, paddingLeft: 20 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  breakdown: { borderTopWidth: 1, paddingTop: 8, gap: 4 },
  breakdownRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  name: { flex: 1 },
  value: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'rgba(12, 22, 16, 0.58)',
  },
  panel: {
    width: '100%',
    maxWidth: 960,
    maxHeight: '100%',
    borderWidth: 1,
    borderRadius: 26,
    padding: 18,
    boxShadow: '0 24px 70px rgba(6, 20, 11, 0.27)',
  },
  webPanel: { width: '94%', height: 520, maxWidth: 1000, flexShrink: 0 },
  panelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 16,
  },
  heading: { flexShrink: 1 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  close: {
    width: 34,
    height: 34,
    borderWidth: 1,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  panelScroll: { flexGrow: 0, flexShrink: 1 },
});
