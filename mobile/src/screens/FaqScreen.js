import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Platform, LayoutAnimation, UIManager,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { colors, fontSize } from '../utils/theme';
import haptics from '../utils/haptics';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const FAQS = [
  { q: 'How do I create a dream?', a: 'Tap the mic button in the tab bar. Speak or type your dream, and Hallune transcribes it and generates a surreal AI visual. Choose whether to share it publicly or keep it private.' },
  { q: 'What are coins for?', a: 'Coins pay for AI generation. Image-only dreams have a free daily quota; videos and extra generations use coins. You can buy coins from the Coin Store, and new accounts start with a small balance.' },
  { q: 'How does dream matching work?', a: 'When you post a public dream, Hallune compares its symbols with other dreamers. If you share a strong overlap (85%+), you both get matched and notified. Open Messages → Dream matches to see them and start chatting.' },
  { q: 'Who can message me?', a: "Anyone can send you a message request, which appears under Messages → Requests. You choose to Accept or Decline. People you've matched with can message you directly." },
  { q: 'How do I block or report someone?', a: 'Open a chat, tap the ⋮ menu in the top-right, and choose Block or Report. Blocked users can no longer message you, and reports go to our moderation team.' },
  { q: 'Are my private dreams visible to others?', a: 'No. Private dreams are only visible to you. Only dreams you explicitly post publicly appear in the feed, on the map, or in matching. You control this per dream and in Settings → Public Settings.' },
  { q: 'Can I make a dream anonymous?', a: "Yes — when posting, toggle Anonymous. Your username, avatar, and identity are never shown on anonymous posts or comments." },
  { q: 'How do I delete my account?', a: 'Settings → Danger Zone → Delete Account. This permanently removes your dreams, messages, and all associated data. It cannot be undone.' },
  { q: 'Why didn’t my push notification arrive?', a: 'Make sure notifications are enabled in Settings → Notifications and in your phone’s system settings. Muted conversations won’t push. On some Android versions you must also grant the notification permission when first prompted.' },
];

const FaqItem = ({ item }) => {
  const [open, setOpen] = useState(false);
  const toggle = () => { haptics.select(); LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOpen((o) => !o); };
  return (
    <TouchableOpacity style={s.item} activeOpacity={0.8} onPress={toggle}>
      <View style={s.qRow}>
        <Text style={s.q}>{item.q}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.accent} />
      </View>
      {open && <Text style={s.a}>{item.a}</Text>}
    </TouchableOpacity>
  );
};

export default function FaqScreen({ navigation }) {
  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <Stars />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.goBack(); }} style={s.back}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>FAQs</Text>
          <View style={{ width: 38 }} />
        </View>
      </LinearGradient>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {FAQS.map((f, i) => <FaqItem key={i} item={f} />)}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  scroll: { padding: 16, paddingBottom: 50 },
  item: { backgroundColor: 'rgba(255,255,255,0.045)', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 15, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(139,92,246,0.14)' },
  qRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  q: { flex: 1, color: colors.text, fontSize: fontSize.md, fontWeight: '700' },
  a: { color: colors.subtitle, fontSize: 14, lineHeight: 21, marginTop: 12 },
});
