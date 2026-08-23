// Snapshot of a reported conversation, stored on the report so a moderator can
// see what actually happened.
//
// Taken at report time rather than read live, for two reasons: the sender can
// delete their messages (DELETE /api/messages/:userId/:messageId), which is
// exactly what someone would do after being reported; and a stored snapshot
// means moderators read the reported moment instead of holding an open window
// onto a private conversation.
//
// Both sides are included. A moderator who can only see the accused's lines
// cannot tell harassment from someone responding to provocation, and the
// reporter opts into this by filing.

const MAX_MESSAGES = 20;
const MAX_CHARS = 4000;

// One message must render as exactly one line. Content with newlines in it
// could otherwise be written to look like additional labelled lines, letting
// someone fabricate words for the person they are reporting.
const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

const stamp = (value) => {
  const t = value instanceof Date ? value : (value ? new Date(value) : null);
  if (!t || Number.isNaN(t.getTime())) return 'unknown time';
  return `${t.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
};

// messages: oldest-first, as the thread query returns them.
function buildEvidence({ messages = [], reporterId, reportedName = 'them', reporterName = 'reporter' }) {
  const recent = messages.slice(-MAX_MESSAGES);
  if (!recent.length) return 'No messages in this conversation.';

  const body = recent
    .map((m) => {
      const who = m.sender_id === reporterId ? reporterName : reportedName;
      return `[${stamp(m.created_at)}] @${who}: ${oneLine(m.content)}`;
    })
    .join('\n');

  return body.length <= MAX_CHARS ? body : `${body.slice(0, MAX_CHARS)}\n… (truncated)`;
}

module.exports = { buildEvidence, MAX_MESSAGES, MAX_CHARS };
