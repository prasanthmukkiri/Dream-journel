// ─────────────────────────────────────────────────────────────────────────
//  The Dream Report.
//
//  Settings has advertised "My Dream Report — sleep patterns & analytics"
//  since launch, and tapping it opened an alert reading "Analytics coming
//  soon." This is that.
//
//  It is built entirely from data the app already computes on every dream —
//  mood, symbols, themes — so it costs no new AI call. The point is that a
//  journal should give something BACK: patterns you cannot see yourself from
//  inside your own entries. That is what makes people keep feeding it.
//
//  Design rule followed throughout: lead with the PATTERN, not the count. A
//  symbol seen once is a list item; one seen three times is something about you.
// ─────────────────────────────────────────────────────────────────────────
import React, { useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Platform, StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Stars from '../components/Stars';
import ErrorRetry from '../components/ErrorRetry';
import useCachedData from '../hooks/useCachedData';
import { getDreamReport } from '../services/api';
import { colors, fontSize, spacing, borderRadius, fonts, tabBarReserve } from '../utils/theme';
import haptics from '../utils/haptics';

const TOP = (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 52) + 8;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Moods come back lowercased from the server; shown Capitalised because these
// are read as words about the reader, not as data labels.
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** One labelled bar. Width is relative to the biggest value, not to the total —
 *  a mood you felt 4 times out of 13 should look dominant, and it is. */
const Bar = ({ label, count, max, tint = '#8b5cf6' }) => (
  <View style={s.barRow}>
    {/* Two lines, matching the web page — "Communication breakdown" is a real
        theme the AI returns, and truncating it to "Communicati…" tells the
        reader nothing. */}
    <Text style={s.barLabel} numberOfLines={2}>{label}</Text>
    <View style={s.barTrack}>
      {/* A 6% floor keeps a count of 1 visible — but ZERO must render as an
          empty track, or a day with no dreams looks like a day with some. */}
      {count > 0 ? (
        <View style={[s.barFill, { width: `${Math.max(6, (count / max) * 100)}%`, backgroundColor: tint }]} />
      ) : null}
    </View>
    <Text style={s.barCount}>{count}</Text>
  </View>
);

const Section = ({ title, hint, children }) => (
  <View style={s.section}>
    <Text style={s.sectionTitle}>{title}</Text>
    {hint ? <Text style={s.sectionHint}>{hint}</Text> : null}
    {children}
  </View>
);

export default function DreamReportScreen({ navigation }) {
  const { data, loading, refreshing, error, refresh } = useCachedData(
    'dreamReport',
    async () => (await getDreamReport()).data.report
  );

  const back = useCallback(() => {
    haptics.light();
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs');
  }, [navigation]);

  const header = (
    <LinearGradient colors={['rgba(59,7,100,0.9)', 'transparent']} style={s.headerBg}>
      <View style={s.header}>
        <TouchableOpacity onPress={back} style={s.back} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={s.title}>Your Dream Report</Text>
        <Text style={s.sub}>What your dreams keep coming back to</Text>
      </View>
    </LinearGradient>
  );

  if (loading && !data) {
    return <View style={s.root}><Stars />{header}<ActivityIndicator color={colors.glow} size="large" style={{ marginTop: 60 }} /></View>;
  }
  if (error && !data) {
    return <View style={s.root}><Stars />{header}<ErrorRetry onRetry={refresh} message="Couldn’t load your report." /></View>;
  }

  const r = data || {};
  const t = r.totals || {};

  // Nothing to report on yet — an invitation, not an empty dashboard.
  if (r.empty) {
    return (
      <View style={s.root}>
        <Stars />
        {header}
        <View style={s.empty}>
          <Ionicons name="moon-outline" size={44} color="rgba(139,92,246,0.5)" />
          <Text style={s.emptyTitle}>Nothing to read yet</Text>
          <Text style={s.emptyBody}>
            Record a few dreams and this fills in — the symbols that keep returning, the moods you wake in, the nights you dream most.
          </Text>
          <TouchableOpacity style={s.cta} onPress={() => navigation.navigate('MainTabs', { screen: 'Record' })} activeOpacity={0.85}>
            <Ionicons name="mic" size={15} color="#fff" />
            <Text style={s.ctaTxt}>Record a dream</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const maxOf = (arr) => Math.max(1, ...(arr || []).map((x) => x.count));
  const weekday = DAYS.map((d, i) => ({
    label: d,
    count: (r.byWeekday || []).find((w) => w.label === i)?.count || 0,
  }));

  return (
    <View style={s.root}>
      <Stars />
      {header}
      <ScrollView
        contentContainerStyle={{ paddingBottom: tabBarReserve, paddingHorizontal: spacing.md }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.glow} />}
      >
        {/* At a glance */}
        <View style={s.statsRow}>
          <View style={s.stat}><Text style={s.statVal}>{t.dreams}</Text><Text style={s.statLbl}>DREAMS</Text></View>
          <View style={s.statDiv} />
          <View style={s.stat}><Text style={s.statVal}>{t.days_journalled}</Text><Text style={s.statLbl}>NIGHTS</Text></View>
          <View style={s.statDiv} />
          <View style={s.stat}>
            <Text style={[s.statVal, r.streak > 0 && { color: colors.gold }]}>{r.streak || 0}</Text>
            <Text style={s.statLbl}>STREAK</Text>
          </View>
        </View>
        {t.first_dream ? (
          <Text style={s.span}>Journalling since {fmtDate(t.first_dream)}</Text>
        ) : null}

        {/* The lead insight: things that RECUR. */}
        {r.recurring && r.recurring.length ? (
          <Section title="Keeps coming back" hint="Symbols that have appeared in more than one dream">
            <View style={s.chips}>
              {r.recurring.map((x) => (
                <View key={x.label} style={s.chip}>
                  <Text style={s.chipTxt}>{x.label}</Text>
                  <Text style={s.chipNum}>{x.count}</Text>
                </View>
              ))}
            </View>
          </Section>
        ) : (
          <Section title="Keeps coming back" hint="Nothing has repeated yet — this fills in as you record more.">
            <View />
          </Section>
        )}

        {r.moods && r.moods.length ? (
          <Section title="How you wake" hint="The mood your dreams end on">
            {r.moods.map((m) => (
              <Bar key={m.label} label={cap(m.label)} count={m.count} max={maxOf(r.moods)} tint="#a78bfa" />
            ))}
          </Section>
        ) : null}

        {r.themes && r.themes.length ? (
          <Section title="What they are about" hint="Themes across your dreams">
            {r.themes.map((x) => (
              <Bar key={x.label} label={cap(x.label)} count={x.count} max={maxOf(r.themes)} tint="#22d3ee" />
            ))}
          </Section>
        ) : null}

        <Section title="When you dream" hint="Nights you record most often">
          {weekday.map((d) => (
            <Bar key={d.label} label={d.label} count={d.count} max={maxOf(weekday)} tint="#ec4899" />
          ))}
        </Section>

        <Text style={s.footnote}>
          Built from the analysis already saved with each dream — nothing here is shared with anyone.
        </Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  headerBg: { paddingTop: TOP },
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  back: { width: 40, height: 40, justifyContent: 'center' },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', fontFamily: fonts?.display, marginTop: 4 },
  sub: { color: colors.subtitle, fontSize: fontSize.sm, marginTop: 4 },

  statsRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: borderRadius.lg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)',
    paddingVertical: spacing.md, marginTop: spacing.sm,
  },
  stat: { flex: 1, alignItems: 'center' },
  statDiv: { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.09)' },
  statVal: { color: colors.text, fontSize: 21, fontWeight: '900' },
  statLbl: { color: '#8b8499', fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginTop: 5 },
  span: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 10 },

  section: { marginTop: spacing.xl },
  sectionTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '800' },
  sectionHint: { color: colors.subtitle, fontSize: 12.5, marginTop: 3, marginBottom: 12, lineHeight: 18 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    backgroundColor: 'rgba(139,92,246,0.14)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)',
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
  },
  chipTxt: { color: colors.text, fontSize: 13.5, fontWeight: '700' },
  chipNum: { color: '#c4b5fd', fontSize: 12, fontWeight: '800' },

  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 9 },
  barLabel: { color: colors.text, fontSize: 13, width: 104, lineHeight: 17 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  barCount: { color: colors.subtitle, fontSize: 12, width: 22, textAlign: 'right' },

  empty: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: 60, gap: 10 },
  emptyTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '800', marginTop: 6 },
  emptyBody: { color: colors.subtitle, fontSize: fontSize.sm, lineHeight: 20, textAlign: 'center' },
  cta: {
    flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10,
    backgroundColor: '#7c3aed', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999,
  },
  ctaTxt: { color: '#fff', fontSize: 13, fontWeight: '800' },

  footnote: { color: colors.muted, fontSize: 11.5, lineHeight: 17, textAlign: 'center', marginTop: spacing.xl },
});
