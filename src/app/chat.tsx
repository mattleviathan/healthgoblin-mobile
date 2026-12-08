import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACCENT } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';

type Message = { id: string; role: 'user' | 'assistant' | 'error'; content: string };

const STARTERS = ['How did I sleep this week?', 'Am I recovering well?', 'What should I focus on today?'];

export default function ChatScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<Message>>(null);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);

  // Pick up where the last conversation left off.
  useEffect(() => {
    (async () => {
      try {
        const [latest] = await api<{ id: string }[]>('/chat/conversations');
        if (!latest) return;
        setMessages(await api<Message[]>(`/chat/conversations/${latest.id}/messages`));
        setConversationId(latest.id);
      } catch {
        // Starting with an empty chat is fine.
      }
    })();
  }, []);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || thinking) return;

    setDraft('');
    setThinking(true);
    setMessages((current) => [...current, { id: `local-${Date.now()}`, role: 'user', content }]);

    try {
      const result = await api<{ conversation_id: string; reply: string }>('/chat', {
        method: 'POST',
        body: { message: content, conversation_id: conversationId },
        timeoutMs: 300_000,
      });
      setConversationId(result.conversation_id);
      setMessages((current) => [
        ...current,
        { id: `reply-${Date.now()}`, role: 'assistant', content: result.reply },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: `error-${Date.now()}`,
          role: 'error',
          content: error instanceof Error ? error.message : 'Something went wrong.',
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const newChat = () => {
    setConversationId(null);
    setMessages([]);
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <ThemedText type="subtitle">Coach</ThemedText>
        {messages.length > 0 && (
          <Pressable onPress={newChat} hitSlop={12}>
            <ThemedText type="linkPrimary">New chat</ThemedText>
          </Pressable>
        )}
      </View>

      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.messages}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <View style={styles.starters}>
            <ThemedText themeColor="textSecondary">Ask your goblin about your data.</ThemedText>
            {STARTERS.map((starter) => (
              <Pressable
                key={starter}
                onPress={() => send(starter)}
                style={[styles.bubble, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText>{starter}</ThemedText>
              </Pressable>
            ))}
          </View>
        }
        ListFooterComponent={
          thinking ? (
            <ThemedText themeColor="textSecondary" style={styles.thinking}>
              Digging through your data…
            </ThemedText>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.bubble,
              item.role === 'user'
                ? [styles.mine, { backgroundColor: ACCENT }]
                : { backgroundColor: theme.backgroundElement },
            ]}>
            <ThemedText
              selectable
              style={[item.role === 'user' && styles.mineText, item.role === 'error' && styles.error]}>
              {item.content}
            </ThemedText>
          </View>
        )}
      />

      <View style={[styles.composer, { paddingBottom: insets.bottom + BottomTabInset }]}>
        <TextInput
          style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
          value={draft}
          onChangeText={setDraft}
          placeholder="Message your coach"
          placeholderTextColor={theme.textSecondary}
          multiline
        />
        <Pressable
          onPress={() => send(draft)}
          disabled={!draft.trim() || thinking}
          style={[styles.send, { backgroundColor: ACCENT }, (!draft.trim() || thinking) && styles.dim]}>
          <ThemedText type="smallBold" style={styles.mineText}>
            Send
          </ThemedText>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  messages: { padding: Spacing.three, gap: Spacing.two, flexGrow: 1 },
  starters: { gap: Spacing.two, flex: 1, justifyContent: 'center' },
  bubble: {
    maxWidth: '88%',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
    alignSelf: 'flex-start',
  },
  mine: { alignSelf: 'flex-end' },
  mineText: { color: '#fff' },
  error: { color: '#D64545' },
  thinking: { paddingTop: Spacing.two },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two, padding: Spacing.three },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 140,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
  },
  send: { minHeight: 48, paddingHorizontal: Spacing.three, borderRadius: Spacing.three, justifyContent: 'center' },
  dim: { opacity: 0.5 },
});
