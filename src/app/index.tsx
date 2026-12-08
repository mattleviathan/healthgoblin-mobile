import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openHealthConnectSettings } from 'react-native-health-connect';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  getHealthStatus,
  requestHealthPermissions,
  syncHealthData,
  type HealthStatus,
} from '@/lib/health';

type Summary = {
  last_synced_at: string | null;
  days: Record<string, Record<string, number>>;
};

const TILES: { metric: string; label: string; format: (value: number) => string }[] = [
  { metric: 'steps', label: 'Steps', format: (v) => Math.round(v).toLocaleString() },
  { metric: 'sleep_minutes', label: 'Sleep', format: (v) => `${Math.floor(v / 60)}h ${Math.round(v % 60)}m` },
  { metric: 'resting_hr', label: 'Resting HR', format: (v) => `${Math.round(v)} bpm` },
  { metric: 'active_kcal', label: 'Active energy', format: (v) => `${Math.round(v)} kcal` },
  { metric: 'exercise_minutes', label: 'Exercise', format: (v) => `${Math.round(v)} min` },
  { metric: 'distance_m', label: 'Distance', format: (v) => `${(v / 1000).toFixed(1)} km` },
];

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

export default function TodayScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [briefing, setBriefing] = useState<string | null>(null);
  const [briefingBusy, setBriefingBusy] = useState(true);
  const [syncing, setSyncing] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // The run* functions assume their busy flag is already set, which is how state starts out.
  const runBriefing = useCallback(async (refresh: boolean) => {
    try {
      const result = await api<{ briefing: string }>(`/briefing${refresh ? '?refresh=1' : ''}`, {
        timeoutMs: 300_000,
      });
      setBriefing(result.briefing);
    } catch (error) {
      setBriefing(`Couldn't get your briefing: ${message(error)}`);
    } finally {
      setBriefingBusy(false);
    }
  }, []);

  const runSync = useCallback(async () => {
    try {
      const status = await getHealthStatus();
      setHealth(status);

      let before = await api<Summary>('/health/summary?days=7');
      if (status === 'ready') {
        const result = await syncHealthData(before.last_synced_at);
        setNotice(`Synced ${result.records} records and ${result.daily} daily values.`);
        before = await api<Summary>('/health/summary?days=7');
      }
      setSummary(before);
    } catch (error) {
      setNotice(message(error));
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    // Sync first so the briefing is written from fresh data. Every state update in
    // these happens after an await, which the lint rule can't see.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    runSync().then(() => runBriefing(false));
  }, [runSync, runBriefing]);

  const sync = () => {
    setSyncing(true);
    setNotice(null);
    return runSync();
  };

  const regenerateBriefing = () => {
    setBriefingBusy(true);
    return runBriefing(true);
  };

  const connect = async () => {
    try {
      setHealth(await requestHealthPermissions());
      await sync();
    } catch (error) {
      setNotice(message(error));
    }
  };

  const dates = Object.keys(summary?.days ?? {}).sort();
  const latest = dates.at(-1);
  const today = latest ? summary!.days[latest] : {};
  const average = (metric: string) => {
    const values = dates.map((d) => summary!.days[d][metric]).filter((v) => v !== undefined);
    return values.length > 1 ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + Spacing.three, paddingBottom: insets.bottom + BottomTabInset + Spacing.three },
      ]}
      refreshControl={<RefreshControl refreshing={syncing} onRefresh={sync} />}>
      <ThemedText type="subtitle">{user?.name ? `Hi, ${user.name}` : 'HealthGoblin'}</ThemedText>

      {health === 'unavailable' && (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Health Connect isn&apos;t available</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Install or update Health Connect from the Play Store, then pull down to retry.
          </ThemedText>
        </ThemedView>
      )}

      {health === 'needs-permission' && (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Connect your health data</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            HealthGoblin reads from Health Connect, so any watch or app that writes there works.
          </ThemedText>
          <Button label="Grant access" onPress={connect} />
          <Button variant="quiet" label="Open Health Connect" onPress={() => openHealthConnectSettings()} />
        </ThemedView>
      )}

      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="smallBold">Today&apos;s briefing</ThemedText>
        <ThemedText>
          {briefing ?? (briefingBusy ? 'Your goblin is reading your data…' : 'No briefing yet.')}
        </ThemedText>
        <Button variant="quiet" label="Regenerate" busy={briefingBusy} onPress={regenerateBriefing} />
      </ThemedView>

      {latest && (
        <>
          <ThemedText type="smallBold" themeColor="textSecondary">
            {latest} · 7-day average in grey
          </ThemedText>
          <View style={styles.grid}>
            {TILES.filter((tile) => today[tile.metric] !== undefined).map((tile) => {
              const avg = average(tile.metric);
              return (
                <ThemedView key={tile.metric} type="backgroundElement" style={styles.tile}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {tile.label}
                  </ThemedText>
                  <ThemedText style={styles.value}>{tile.format(today[tile.metric])}</ThemedText>
                  {avg !== undefined && (
                    <ThemedText type="small" themeColor="textSecondary">
                      {tile.format(avg)}
                    </ThemedText>
                  )}
                </ThemedView>
              );
            })}
          </View>
        </>
      )}

      {notice && (
        <ThemedText type="small" themeColor="textSecondary">
          {notice}
        </ThemedText>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {summary?.last_synced_at
          ? `Last synced ${new Date(summary.last_synced_at).toLocaleString()}`
          : 'Not synced yet'}
      </ThemedText>

      <Button label="Sync now" busy={syncing} onPress={sync} />
      <Button variant="quiet" label="Sign out" onPress={signOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.three, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: { flexBasis: '47%', flexGrow: 1, padding: Spacing.three, borderRadius: Spacing.three },
  value: { fontSize: 24, lineHeight: 32, fontWeight: 600 },
});
