import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { vote as voteApi } from '../services/api';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';

const UP = colors.gold;     // upvote = accent/orange
const DOWN = colors.cyan;   // downvote = blue

const fmt = (n) => {
  const a = Math.abs(n);
  if (a >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
};

// Self-contained, optimistic, with rollback. Reused for posts and comments.
export default function VoteControl({ targetId, targetType, score: initScore = 0, myVote: initVote = 0, layout = 'vertical', onChange, hideZero = false }) {
  const [score, setScore] = useState(initScore);
  const [my, setMy] = useState(initVote);
  useEffect(() => { setScore(initScore); setMy(initVote); }, [initScore, initVote, targetId]);

  const doVote = async (val) => {
    haptics.light();
    const prevScore = score, prevMy = my;
    const newMy = my === val ? 0 : val;
    const delta = newMy - my; // works for toggle (+1→0=-1, -1→+1=+2, etc.)
    setMy(newMy); setScore((s) => s + delta);
    onChange && onChange(score + delta, newMy);
    try {
      const { data } = await voteApi(targetId, targetType, val);
      setScore(data.score); setMy(data.my_vote);
      onChange && onChange(data.score, data.my_vote);
    } catch (_) {
      setScore(prevScore); setMy(prevMy);
      onChange && onChange(prevScore, prevMy);
    }
  };

  const horizontal = layout === 'horizontal';
  const iconSize = horizontal ? 18 : 22;
  return (
    <View style={[s.wrap, horizontal ? s.row : s.col]}>
      <TouchableOpacity onPress={() => doVote(1)} hitSlop={8} activeOpacity={0.7}>
        <Ionicons name={my === 1 ? 'arrow-up-circle' : 'arrow-up-circle-outline'} size={iconSize} color={my === 1 ? UP : colors.subtitle} />
      </TouchableOpacity>
      <Text style={[s.score, horizontal && { marginHorizontal: 6 }, my === 1 && { color: UP }, my === -1 && { color: DOWN }]}>{hideZero && Math.max(0, score) === 0 ? '' : fmt(Math.max(0, score))}</Text>
      <TouchableOpacity onPress={() => doVote(-1)} hitSlop={8} activeOpacity={0.7}>
        <Ionicons name={my === -1 ? 'arrow-down-circle' : 'arrow-down-circle-outline'} size={iconSize} color={my === -1 ? DOWN : colors.subtitle} />
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  col: { flexDirection: 'column', gap: 2 },
  row: { flexDirection: 'row', gap: 2 },
  score: { color: colors.text, fontSize: 13, fontWeight: '800', minWidth: 18, textAlign: 'center' },
});
