import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../../utils/theme';
import InternalChat from '../admin/InternalChat';
import AdminChat from '../admin/AdminChat';

// Management chat: 1:1 with admins/team (no task-assigning) + user support & team room.
export default function ManagementChat() {
  const [seg, setSeg] = useState('admins'); // admins | support

  return (
    <View style={{ flex: 1 }}>
      <View style={s.segRow}>
        {[['admins', 'Admins & team'], ['support', 'User support']].map(([k, label]) => (
          <TouchableOpacity key={k} style={[s.seg, seg === k && s.segActive]} onPress={() => setSeg(k)} activeOpacity={0.8}>
            <Text style={[s.segTxt, seg === k && s.segTxtActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {seg === 'admins' ? <InternalChat canAssignTask={false} /> : <AdminChat showTeam={false} />}
    </View>
  );
}

const s = StyleSheet.create({
  segRow: { flexDirection: 'row', gap: 8, padding: 16, paddingBottom: 8 },
  seg: { flex: 1, paddingVertical: 9, borderRadius: 12, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  segActive: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: colors.borderBright },
  segTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 13 },
  segTxtActive: { color: '#fff' },
});
