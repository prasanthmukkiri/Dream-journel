import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../utils/theme';

// Renders a media dream's visual: an image, or a video thumbnail (poster image
// + play overlay). Both carry a small "AI" badge. `onPress` opens the post.
export default function MediaBlock({ post, height = 200, onPress }) {
  if (!post || post.media_type === 'none' || !post.image_url) return null;
  const isVideo = post.media_type === 'video';
  const Wrapper = onPress ? TouchableOpacity : View;
  return (
    <Wrapper style={[s.wrap, { height }]} onPress={onPress} activeOpacity={0.9}>
      <Image source={{ uri: post.image_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      {isVideo && (
        <View style={s.playOverlay}>
          <View style={s.playBtn}><Ionicons name="play" size={26} color="#fff" /></View>
        </View>
      )}
      <View style={s.aiBadge}>
        <Ionicons name="sparkles" size={10} color="#fff" />
        <Text style={s.aiTxt}>AI</Text>
      </View>
    </Wrapper>
  );
}

const s = StyleSheet.create({
  wrap: { width: '100%', borderRadius: 14, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.05)', marginTop: 10 },
  playOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  playBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.5)' },
  aiBadge: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(124,58,237,0.85)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  aiTxt: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
});
