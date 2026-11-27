import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import Card from '@/src/components/core/card';
import { Pressable } from '@/src/components/core/interactive';
import ChartSkeleton from '@/src/components/charts/chart-skeleton';
import { useThemeColor } from '@/src/hooks/use-theme-color';
import { buildCashFlowForecast } from '@/src/helpers/CashFlowForecast';
import { useDataContext } from '@/src/state/DataProvider';

import {
  ForecastFocusPanel,
  forecastParts as parts,
  forecastDirections as directions,
  forecastDirectionLabels as directionsLabel,
  forecastOpacity as opacity,
  forecastCurrency as currency,
  forecastTotal as totalFor,
} from '@/src/components/charts/forecast-chart';

const monthLong = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });

type Props = { account: string; startDate: string; endDate: string };

export default function CashFlowForecastCard({ account, startDate, endDate }: Props) {
  const { movements, recurringMovements, isLoading, error } = useDataContext();
  const [expanded, setExpanded] = useState(false);
  const text = useThemeColor({}, 'text');
  const muted = useThemeColor({ light: '#617068', dark: '#AEB8B2' }, 'tabIconDefault');
  const control = useThemeColor({ light: '#EEF2EF', dark: '#2A302D' }, 'menuBackground');
  const income = useThemeColor({ light: '#298965', dark: '#7FCF9D' }, 'tint');
  const expense = useThemeColor({ light: '#B75E57', dark: '#F09292' }, 'tint');
  const colors = { income, expense };
  const forecast = useMemo(
    () => buildCashFlowForecast({ movements, recurringMovements, account, startDate, endDate }),
    [movements, recurringMovements, account, startDate, endDate],
  );

  if (!forecast || isLoading || error) {
    return (
      <Card label="Forecast" compact style={styles.card}>
        {isLoading ? (
          <ChartSkeleton variant="forecast" height={120} />
        ) : (
          <Text style={[styles.note, { color: muted }]}>
            {error
              ? 'Forecast data could not be loaded.'
              : 'Select the current month or year to see a forecast.'}
          </Text>
        )}
      </Card>
    );
  }

  const { totals, periodType, end, hasEstimate } = forecast;
  const projected = totals.date.getTime() === forecast.currentPeriod.getTime();
  const periodMax = Math.max(1, ...directions.map((key) => totalFor(totals, key)));

  return (
    <>
      <Card
        label="Forecast"
        compact
        style={styles.card}
        headerAction={
          <Pressable
            onPress={() => setExpanded(true)}
            accessibilityRole="button"
            accessibilityLabel="Expand forecast"
            style={styles.expand}
          >
            <MaterialIcons name="open-in-full" size={15} color={muted} />
          </Pressable>
        }
      >
        <View style={styles.summary}>
          <Text style={[styles.subtitle, { color: muted }]}>
            {periodType === 'month' ? monthLong.format(end) : end.getFullYear()}
            {projected ? ' · projected totals' : ' · recorded totals'}
          </Text>
          {directions.map((key) => (
            <View key={key} style={styles.metric}>
              <View style={styles.metricRow}>
                <Text style={[styles.note, { color: text }]}>{directionsLabel[key]}</Text>
                <Text style={[styles.amount, { color: colors[key] }]}>
                  {currency.format(totalFor(totals, key))}
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: control }]}>
                {parts.map((part) => (
                  <View
                    key={part}
                    style={{
                      width: `${(totals[part][key] / periodMax) * 100}%`,
                      backgroundColor: colors[key],
                      opacity: opacity[part],
                    }}
                  />
                ))}
              </View>
            </View>
          ))}
          {projected && !hasEstimate && (
            <Text style={[styles.note, { color: muted }]}>
              Showing recorded and scheduled amounts. More data is needed to estimate the rest.
            </Text>
          )}
        </View>
      </Card>

      {expanded && (
        <ForecastFocusPanel
          account={account}
          kind="cashflow"
          forecast={forecast}
          onClose={() => setExpanded(false)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1 },
  expand: {
    width: 27,
    height: 27,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summary: { gap: 9, minWidth: 0, paddingHorizontal: 2 },
  subtitle: { fontSize: 12, fontWeight: '700' },
  note: { fontSize: 11, lineHeight: 15 },
  metric: { gap: 4 },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  amount: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
});
