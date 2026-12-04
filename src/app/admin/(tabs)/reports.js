import { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import Button from '../../../frontend/components/Button';
import Field from '../../../frontend/components/Field';
import { contentWidth, useLayout } from '../../../frontend/hooks/useLayout';
import { useServices } from '../../../frontend/state/ServicesStore';
import { colors, layout, radius, spacing, type } from '../../../frontend/theme';

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function monthStart() {
  return `${todayString().slice(0, 7)}-01`;
}

function csvCell(value) {
  const text = value == null ? '' : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function timestamp(value) {
  return value ? new Date(value).toISOString() : '';
}

function createCsv(report) {
  const columns = [
    'record_type', 'service', 'service_id', 'customer', 'email', 'date', 'outcome',
    'joined_at', 'called_at', 'left_at', 'expected_duration_minutes', 'priority',
    'capacity', 'currently_waiting', 'users_served', 'visits_served', 'no_shows',
    'cancelled', 'removed', 'average_wait_minutes',
  ];
  const rows = [columns];

  for (const service of report.services) {
    rows.push([
      'service_summary', service.name, service.serviceId, '', '', '', '', '', '', '',
      service.expectedDuration, service.priority, service.capacity, service.currentlyWaiting,
      service.usersServed, service.served, service.noShows, service.cancelled, service.removed,
      service.averageWaitMinutes,
    ]);
  }

  rows.push([
    'totals', '', '', '', '', '', '', '', '', '', '', '', '', report.totals.currentlyWaiting,
    report.totals.usersServed, report.totals.served, report.totals.noShows,
    report.totals.cancelled, report.totals.removed, report.totals.averageWaitMinutes,
  ]);

  for (const item of report.participation) {
    rows.push([
      'participation', item.serviceName, item.serviceId, item.customerName, item.email,
      item.date, item.outcome, timestamp(item.joinedAt), timestamp(item.calledAt),
      timestamp(item.leftAt), '', '', '', '', '', '', '', '', '', '',
    ]);
  }

  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

function downloadCsv(report) {
  const csv = createCsv(report);
  const filename = `queuesmart-report-${report.filters.from}-to-${report.filters.to}.csv`;

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }

  Share.share({ title: filename, message: csv });
}

function Metric({ label, value }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value ?? '—'}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function formatTime(value) {
  if (!value) return 'Not called';
  return new Date(value).toLocaleString();
}

export default function AdminReports() {
  const { services, getReport } = useServices();
  const { gutter } = useLayout();
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(todayString);
  const [serviceId, setServiceId] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const generate = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await getReport({ from, to, serviceId });
    if (result?.error) {
      setError(result.message || 'The report could not be generated.');
      setReport(null);
    } else {
      setReport(result);
    }
    setLoading(false);
  }, [from, getReport, serviceId, to]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[contentWidth(layout.readable, gutter), styles.content]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={type.label}>ADMIN / REPORTING</Text>
      <Text style={[type.title, styles.title]}>Queue reports</Text>
      <Text style={type.secondary}>Historical participation and service activity.</Text>

      <View style={styles.filters}>
        <View style={styles.dateFields}>
          <Field
            label="Start date"
            value={from}
            onChangeText={setFrom}
            placeholder="YYYY-MM-DD"
            maxLength={10}
            autoCapitalize="none"
          />
          <Field
            label="End date"
            value={to}
            onChangeText={setTo}
            placeholder="YYYY-MM-DD"
            maxLength={10}
            autoCapitalize="none"
          />
        </View>

        <Text style={[type.fieldLabel, styles.serviceLabel]}>Visit type</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.serviceOptions}>
          {[{ id: '', name: 'All visit types' }, ...services].map((service) => {
            const selected = serviceId === service.id;
            return (
              <Pressable
                key={service.id || 'all'}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setServiceId(service.id)}
                style={[styles.serviceOption, selected && styles.serviceOptionSelected]}
              >
                <Text style={[styles.serviceOptionText, selected && styles.serviceOptionTextSelected]}>
                  {service.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.actions}>
          <Button label={loading ? 'Generating…' : 'Run report'} onPress={generate} disabled={loading} size="sm" />
          {report ? (
            <Button
              label="Export CSV"
              variant="secondary"
              onPress={() => downloadCsv(report)}
              size="sm"
            />
          ) : null}
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      {report ? (
        <>
          <View style={styles.section}>
            <Text style={type.label}>QUEUE USAGE</Text>
            <View style={styles.metrics}>
              <Metric label="Users served" value={report.totals.usersServed} />
              <Metric label="Visits served" value={report.totals.served} />
              <Metric label="Avg wait · min" value={report.totals.averageWaitMinutes} />
              <Metric label="Waiting now" value={report.totals.currentlyWaiting} />
            </View>
          </View>

          <View style={styles.section}>
            <Text style={type.label}>SERVICE ACTIVITY</Text>
            {report.services.length ? report.services.map((service) => (
              <View key={service.serviceId} style={styles.serviceRow}>
                <View style={styles.serviceHeading}>
                  <Text style={type.heading}>{service.name}</Text>
                  <Text style={type.secondary}>{service.expectedDuration} min expected · {service.priority} priority · capacity {service.capacity}</Text>
                </View>
                <Text style={styles.serviceStats}>
                  {service.served} served · {service.noShows} no-shows · {service.currentlyWaiting} waiting · {service.averageWaitMinutes ?? '—'} min avg
                </Text>
              </View>
            )) : <Text style={styles.empty}>No visit types match this filter.</Text>}
          </View>

          <View style={styles.section}>
            <Text style={type.label}>CUSTOMER PARTICIPATION</Text>
            {report.participation.length ? report.participation.map((item) => (
              <View key={item.id} style={styles.participationRow}>
                <View style={styles.participationHeading}>
                  <Text style={styles.customerName}>{item.customerName}</Text>
                  <Text style={styles.outcome}>{item.outcome}</Text>
                </View>
                <Text style={type.secondary}>{item.email}</Text>
                <Text style={styles.participationMeta}>{item.serviceName} · {item.date}</Text>
                <Text style={styles.participationMeta}>Joined {formatTime(item.joinedAt)} · Left {formatTime(item.leftAt)}</Text>
              </View>
            )) : <Text style={styles.empty}>No customer participation in this date range.</Text>}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: spacing.xl, paddingBottom: spacing.xxxl },
  title: { marginTop: spacing.sm, marginBottom: spacing.xs },
  filters: { marginTop: spacing.xl, paddingTop: spacing.lg, borderTopWidth: 1, borderColor: colors.line },
  dateFields: { flexDirection: 'row', columnGap: spacing.md },
  serviceLabel: { marginBottom: spacing.sm },
  serviceOptions: { columnGap: spacing.sm, paddingBottom: spacing.sm },
  serviceOption: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.control,
    borderRadius: radius.sm,
  },
  serviceOptionSelected: { backgroundColor: colors.accentSoft, borderColor: colors.accentText },
  serviceOptionText: { ...type.secondary, color: colors.text },
  serviceOptionTextSelected: { color: colors.accentText, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  error: { color: colors.accentText, marginTop: spacing.md, fontSize: 14 },
  section: { marginTop: spacing.xxl },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  metric: { flexGrow: 1, flexBasis: 140, minHeight: 86, padding: spacing.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  metricValue: { ...type.metric, fontSize: 26 },
  metricLabel: { ...type.label, marginTop: spacing.xs },
  serviceRow: { paddingVertical: spacing.md, borderBottomWidth: 1, borderColor: colors.line },
  serviceHeading: { rowGap: spacing.xs },
  serviceStats: { ...type.mono, marginTop: spacing.sm, color: colors.muted },
  participationRow: { paddingVertical: spacing.md, borderBottomWidth: 1, borderColor: colors.line },
  participationHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', columnGap: spacing.md },
  customerName: { ...type.body, flex: 1, fontWeight: '700' },
  outcome: { ...type.label, color: colors.accentText },
  participationMeta: { ...type.secondary, marginTop: spacing.xs },
  empty: { ...type.secondary, marginTop: spacing.md },
});