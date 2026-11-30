import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, MessageSquareReply } from 'lucide-react-native';
import { CourseForum, ForumPost } from '../../types';
import { api } from '../../services/api';
import { FONTS, SHADOWS } from '../../constants/theme';

interface ForumDetailViewProps {
  forum: CourseForum;
  onBack: () => void;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function formatPostTimestamp(ts?: string | null): string {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return ts;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return ts;
  }
}

export const ForumDetailView: React.FC<ForumDetailViewProps> = ({ forum: initialForum, onBack }) => {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 16) + 115;

  const [forum, setForum] = useState<CourseForum>(initialForum);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState<string>('');
  const [newPostText, setNewPostText] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadForumDetail = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await api.forums.getForum(initialForum.id);
      if (res?.forum) {
        setForum((prev) => ({ ...prev, ...res.forum }));
      }
      if (Array.isArray(res?.posts)) {
        setPosts(res.posts);
      }
    } catch (err: any) {
      console.warn('[ForumDetailView] Load warning:', err);
    } finally {
      setIsLoading(false);
    }
  }, [initialForum.id]);

  useEffect(() => {
    loadForumDetail();
  }, [loadForumDetail]);

  const handleSend = async (parentPostId: number | null) => {
    const text = (parentPostId != null ? replyText : newPostText).trim();
    if (!text || isSending) return;
    try {
      setIsSending(true);
      setErrorText(null);
      await api.forums.reply(forum.id, text, parentPostId);
      if (parentPostId != null) {
        setReplyText('');
        setReplyToId(null);
      } else {
        setNewPostText('');
      }
      await loadForumDetail();
    } catch (err: any) {
      setErrorText(err?.message || 'Failed to send reply.');
    } finally {
      setIsSending(false);
    }
  };

  const isLocked = Boolean(forum.is_locked);
  const isGraded = forum.forum_type === 'graded';

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
          <ArrowLeft size={16} color="#475569" />
          <Text style={styles.backButtonText}>Back to Course</Text>
        </TouchableOpacity>

        <View style={styles.headerBlock}>
          <View style={styles.titleRow}>
            <Text style={styles.pageTitle}>{forum.title || 'Discussion'}</Text>
            {Boolean(forum.forum_type) && (
              <View style={[styles.typeBadge, isGraded && styles.typeBadgeGraded]}>
                <Text style={[styles.typeBadgeText, isGraded && styles.typeBadgeTextGraded]}>
                  {forum.forum_type}
                </Text>
              </View>
            )}
            {isLocked && (
              <View style={styles.lockedBadge}>
                <Text style={styles.lockedBadgeText}>Locked</Text>
              </View>
            )}
          </View>
          <Text style={styles.subtitle}>{forum.description || 'Forum thread'}</Text>
        </View>

        {isLoading && posts.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#2563EB" />
            <Text style={styles.loadingText}>Loading discussion...</Text>
          </View>
        ) : posts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No posts in this discussion yet. Be the first to write one.
            </Text>
          </View>
        ) : (
          <View style={styles.postsList}>
            {posts.map((post) => {
              const isReply = post.parent_post_id != null;
              const isReplyingHere = replyToId === post.id;
              const author = post.author_name || 'Unknown';
              const role = post.author_role || 'student';
              const isTeacher = role === 'teacher';

              return (
                <View key={post.id} style={[styles.postCard, isReply && styles.replyIndent]}>
                  <View style={styles.postHeaderRow}>
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarInitial}>{author.charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={styles.postBodyWrap}>
                      <View style={styles.authorMetaRow}>
                        <Text style={styles.authorName}>{author}</Text>
                        <View style={[styles.roleBadge, isTeacher && styles.roleBadgeTeacher]}>
                          <Text style={[styles.roleText, isTeacher && styles.roleTextTeacher]}>
                            {role}
                          </Text>
                        </View>
                        {post.is_pinned && (
                          <View style={styles.pinnedBadge}>
                            <Text style={styles.pinnedText}>Pinned</Text>
                          </View>
                        )}
                      </View>

                      <Text style={styles.postContent}>{stripHtmlTags(post.content || '')}</Text>

                      <View style={styles.postFooterRow}>
                        <Text style={styles.timestampText}>
                          {formatPostTimestamp(post.created_at)}
                        </Text>
                        {!isLocked && (
                          <TouchableOpacity
                            style={styles.replyBtn}
                            onPress={() => {
                              setReplyToId((cur) => (cur === post.id ? null : post.id));
                              setReplyText('');
                            }}
                            activeOpacity={0.7}
                          >
                            <MessageSquareReply size={13} color="#2563EB" />
                            <Text style={styles.replyBtnText}>
                              {isReplyingHere ? 'Cancel reply' : 'Reply'}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      {isReplyingHere && !isLocked && (
                        <View style={styles.inlineReplyBox}>
                          <Text style={styles.replyingToLabel}>Replying to {author}</Text>
                          <TextInput
                            style={styles.replyInput}
                            value={replyText}
                            onChangeText={setReplyText}
                            placeholder="Write your reply..."
                            placeholderTextColor="#94A3B8"
                            multiline
                          />
                          <TouchableOpacity
                            style={[styles.sendBtn, (!replyText.trim() || isSending) && styles.sendBtnDisabled]}
                            disabled={!replyText.trim() || isSending}
                            onPress={() => handleSend(post.id)}
                            activeOpacity={0.8}
                          >
                            <Text style={styles.sendBtnText}>
                              {isSending ? 'Posting...' : 'Post Reply'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {errorText && <Text style={styles.errorText}>{errorText}</Text>}

        {!isLocked && (
          <View style={styles.newPostCard}>
            <Text style={styles.newPostLabel}>Write a response</Text>
            <TextInput
              style={styles.replyInput}
              value={newPostText}
              onChangeText={setNewPostText}
              placeholder="Share your thoughts..."
              placeholderTextColor="#94A3B8"
              multiline
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!newPostText.trim() || isSending) && styles.sendBtnDisabled]}
              disabled={!newPostText.trim() || isSending}
              onPress={() => handleSend(null)}
              activeOpacity={0.8}
            >
              <Text style={styles.sendBtnText}>
                {isSending ? 'Posting...' : 'Post Response'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 12 },
  backButton: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, alignSelf: 'flex-start' },
  backButtonText: { fontFamily: FONTS.medium, fontSize: 14, color: '#475569', marginLeft: 6 },
  headerBlock: { marginBottom: 20 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  pageTitle: { fontFamily: FONTS.title, fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontFamily: FONTS.regular, fontSize: 13.5, color: '#64748B' },
  typeBadge: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  typeBadgeGraded: { backgroundColor: '#F3E8FF' },
  typeBadgeText: { fontFamily: FONTS.semiBold, fontSize: 11, color: '#475569', textTransform: 'capitalize' },
  typeBadgeTextGraded: { color: '#7E22CE' },
  lockedBadge: { backgroundColor: '#FFEDD5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  lockedBadgeText: { fontFamily: FONTS.semiBold, fontSize: 11, color: '#C2410C' },
  loadingBox: { padding: 32, alignItems: 'center', gap: 8 },
  loadingText: { fontFamily: FONTS.regular, fontSize: 13.5, color: '#64748B' },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 24, alignItems: 'center' },
  emptyText: { fontFamily: FONTS.regular, fontSize: 14, color: '#64748B', textAlign: 'center' },
  postsList: { gap: 12, marginBottom: 16 },
  postCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, ...SHADOWS.sm },
  replyIndent: { marginLeft: 18 },
  postHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatarCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#2563EB', alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: FONTS.semiBold, fontSize: 13, color: '#FFFFFF' },
  postBodyWrap: { flex: 1 },
  authorMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  authorName: { fontFamily: FONTS.semiBold, fontSize: 13.5, color: '#0F172A' },
  roleBadge: { backgroundColor: '#F1F5F9', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  roleBadgeTeacher: { backgroundColor: '#F3E8FF' },
  roleText: { fontFamily: FONTS.medium, fontSize: 11, color: '#475569', textTransform: 'capitalize' },
  roleTextTeacher: { color: '#7E22CE' },
  pinnedBadge: { backgroundColor: '#DBEAFE', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  pinnedText: { fontFamily: FONTS.medium, fontSize: 11, color: '#1D4ED8' },
  postContent: { fontFamily: FONTS.regular, fontSize: 14, color: '#334155', lineHeight: 20 },
  postFooterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  timestampText: { fontFamily: FONTS.regular, fontSize: 11.5, color: '#94A3B8' },
  replyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  replyBtnText: { fontFamily: FONTS.medium, fontSize: 12, color: '#2563EB' },
  inlineReplyBox: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 8 },
  replyingToLabel: { fontFamily: FONTS.medium, fontSize: 12, color: '#64748B' },
  newPostCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, gap: 10, ...SHADOWS.sm },
  newPostLabel: { fontFamily: FONTS.semiBold, fontSize: 14, color: '#0F172A' },
  replyInput: { minHeight: 80, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 10, fontFamily: FONTS.regular, fontSize: 14, color: '#0F172A', textAlignVertical: 'top', backgroundColor: '#FFFFFF' },
  sendBtn: { alignSelf: 'flex-end', backgroundColor: '#2563EB', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8 },
  sendBtnDisabled: { opacity: 0.5 },
  sendBtnText: { fontFamily: FONTS.semiBold, fontSize: 13, color: '#FFFFFF' },
  errorText: { fontFamily: FONTS.regular, fontSize: 13, color: '#DC2626', marginBottom: 10 },
});

export default ForumDetailView;
