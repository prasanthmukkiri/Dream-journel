import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import CommentItem from './CommentItem';
import { colors } from '../utils/theme';

// Builds a tree from a flat comment list (parent_comment_id) and renders it.
function buildTree(comments) {
  const byId = {};
  const roots = [];
  comments.forEach((c) => { byId[c.id] = { ...c, children: [] }; });
  comments.forEach((c) => {
    if (c.parent_comment_id && byId[c.parent_comment_id]) byId[c.parent_comment_id].children.push(byId[c.id]);
    else roots.push(byId[c.id]);
  });
  return roots;
}

export default function CommentThread({ comments, onReply, opId, onAuthorPress, onDelete, canDelete }) {
  if (!comments || comments.length === 0) {
    return <Text style={s.empty}>No comments yet. Start the conversation.</Text>;
  }
  const tree = buildTree(comments);
  return (
    <View style={s.wrap}>
      {tree.map((node) => (
        <CommentItem key={node.id} node={node} depth={0} onReply={onReply} opId={opId}
          onAuthorPress={onAuthorPress} onDelete={onDelete} canDelete={canDelete} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 14, paddingBottom: 20 },
  empty: { color: colors.subtitle, fontSize: 13, textAlign: 'center', marginTop: 24, marginBottom: 24 },
});
