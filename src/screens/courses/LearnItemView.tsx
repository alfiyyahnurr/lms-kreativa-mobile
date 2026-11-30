import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  Video,
  FileText,
  HelpCircle,
  ClipboardList,
  ExternalLink,
  BookOpen,
  Lock,
} from 'lucide-react-native';
import { FONTS, SHADOWS } from '../../constants/theme';
import { SelfPacedItem, CourseContentResponse } from '../../types';
import { api, API_BASE_URL } from '../../services/api';

interface LearnItemViewProps {
  courseId: number;
  courseTitle: string;
  initialItem: SelfPacedItem;
  contentData: CourseContentResponse | null;
  onBack: () => void;
  onItemUpdated?: (updatedContent: CourseContentResponse) => void;
  onOpenQuiz?: (quizId: number, title?: string) => void;
  onOpenAssignment?: (assignmentId: number, title?: string) => void;
}

function renderFormattedHtml(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi, '\n$1\n')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function toYouTubeEmbedUrl(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    const match =
      trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/) ||
      trimmed.match(/[?&]v=([a-zA-Z0-9_-]{6,})/) ||
      trimmed.match(/youtube\.com\/(?:embed|shorts)\/([a-zA-Z0-9_-]{6,})/);
    if (match && match[1]) {
      return `https://www.youtube.com/embed/${match[1]}?playsinline=1&rel=0`;
    }
    return null;
  } catch {
    return null;
  }
}

function isItemDone(item: SelfPacedItem): boolean {
  return item.progress_status === 'completed' || Boolean(item.is_completed);
}

export const LearnItemView: React.FC<LearnItemViewProps> = ({
  courseId,
  courseTitle,
  initialItem,
  contentData: initialContentData,
  onBack,
  onItemUpdated,
  onOpenQuiz,
  onOpenAssignment,
}) => {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<any>(null);

  const [content, setContent] = useState<CourseContentResponse | null>(initialContentData);
  const [currentItem, setCurrentItem] = useState<SelfPacedItem>(initialItem);
  const [marking, setMarking] = useState(false);
  const [confidenceSaving, setConfidenceSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [completionPct, setCompletionPct] = useState<number>(
    initialContentData?.completion_pct ?? initialContentData?.completion_percentage ?? 0
  );

  useEffect(() => {
    setContent(initialContentData);
    if (initialContentData) {
      setCompletionPct(
        initialContentData.completion_pct ?? initialContentData.completion_percentage ?? 0
      );
    }
  }, [initialContentData]);

  useEffect(() => {
    setCurrentItem(initialItem);
    setNotice(null);
  }, [initialItem]);

  const sections = content?.sections || [];

  const allItems = useMemo(() => {
    if (!sections.length) return [{ ...initialItem, sectionTitle: courseTitle }];
    return sections.flatMap((s) =>
      s.items.map((it) => ({ ...it, sectionTitle: s.title }))
    );
  }, [sections, initialItem, courseTitle]);

  const currentIndex = allItems.findIndex((i) => i.id === currentItem.id);
  const activeWithSection =
    currentIndex >= 0
      ? allItems[currentIndex]
      : { ...currentItem, sectionTitle: courseTitle };
  const prevItem = currentIndex > 0 ? allItems[currentIndex - 1] : null;
  const nextItem =
    currentIndex >= 0 && currentIndex < allItems.length - 1 ? allItems[currentIndex + 1] : null;

  const isCompleted = isItemDone(activeWithSection);
  const confidence = activeWithSection.confidence_level || null;

  const navigateToItem = (item: SelfPacedItem & { sectionTitle?: string }) => {
    setCurrentItem(item);
    setNotice(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleMarkComplete = async (): Promise<boolean> => {
    if (marking || isCompleted) return isCompleted;
    setMarking(true);
    try {
      const res = await api.courses.completeItem(currentItem.id);
      if (!res) {
        setNotice('Gagal menandai selesai.');
        return false;
      }
      const nextPct = res?.completion_pct ?? completionPct;
      if (res?.completion_pct !== undefined) {
        setCompletionPct(res.completion_pct);
      }
      setNotice('Ditandai selesai.');

      const updateLocal = (prev: CourseContentResponse | null): CourseContentResponse | null => {
        if (!prev) return prev;
        const updatedSections = prev.sections.map((s) => ({
          ...s,
          items: s.items.map((it) => {
            if (it.id === currentItem.id) {
              return { ...it, progress_status: 'completed' as const, is_completed: true };
            }
            if (nextItem && it.id === nextItem.id) {
              return { ...it, is_locked: false };
            }
            return it;
          }),
        }));
        const completedCount =
          res?.completed_items ??
          updatedSections.flatMap((s) => s.items).filter(isItemDone).length;
        return {
          ...prev,
          completion_pct: nextPct,
          completion_percentage: nextPct,
          completed_items: completedCount,
          sections: updatedSections,
        };
      };

      setCurrentItem((prev) => ({
        ...prev,
        progress_status: 'completed',
        is_completed: true,
      }));
      const nextContent = updateLocal(content);
      if (nextContent) {
        setContent(nextContent);
        if (onItemUpdated) onItemUpdated(nextContent);
      }

      const fresh = await api.courses.getContent(courseId);
      if (fresh) {
        setContent(fresh);
        setCompletionPct(fresh.completion_pct ?? fresh.completion_percentage ?? nextPct);
        if (onItemUpdated) onItemUpdated(fresh);
      }
      return true;
    } catch (e) {
      setNotice('Gagal menandai selesai.');
      console.warn('[LearnItem] Failed to mark complete:', e);
      return false;
    } finally {
      setMarking(false);
    }
  };

  const canManuallyComplete =
    activeWithSection.item_type !== 'quiz' && activeWithSection.item_type !== 'assignment';

  const handleNext = async () => {
    if (!isCompleted && canManuallyComplete) {
      const ok = await handleMarkComplete();
      if (!ok) return;
    }
    if (nextItem && (!nextItem.is_locked || isCompleted || canManuallyComplete)) {
      navigateToItem({ ...nextItem, is_locked: false });
    }
  };

  const handleConfidence = async (level: 'understood' | 'partial' | 'not_understood') => {
    if (confidenceSaving) return;
    setConfidenceSaving(true);
    try {
      await api.courses.saveConfidence(currentItem.id, level);
      setCurrentItem((prev) => ({ ...prev, confidence_level: level }));
      if (content) {
        const nextContent: CourseContentResponse = {
          ...content,
          sections: content.sections.map((s) => ({
            ...s,
            items: s.items.map((it) =>
              it.id === currentItem.id ? { ...it, confidence_level: level } : it
            ),
          })),
        };
        setContent(nextContent);
        if (onItemUpdated) onItemUpdated(nextContent);
      }
    } catch (e) {
      console.warn('[LearnItem] Failed to save confidence:', e);
    } finally {
      setConfidenceSaving(false);
    }
  };

  const renderVideoArea = () => {
    const videoSrc = activeWithSection.video_url;
    const blobSrc = activeWithSection.video_blob_url;

    if (videoSrc) {
      const embedUrl = toYouTubeEmbedUrl(videoSrc);
      if (embedUrl) {
        const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;}iframe{width:100%;height:100%;border:0;}</style></head><body><iframe src="${embedUrl}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></body></html>`;
        if (Platform.OS === 'web') {
          return (
            <View style={styles.videoBox}>
              <iframe
                src={embedUrl}
                style={{ width: '100%', height: '100%', border: 'none' } as any}
                allowFullScreen
                title={activeWithSection.title}
              />
            </View>
          );
        }
        return (
          <View style={styles.videoBox}>
            <WebView
              source={{ html, baseUrl: API_BASE_URL || 'https://lms.kreativa.sch.id' }}
              style={styles.webViewFill}
              allowsFullscreenVideo
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              javaScriptEnabled
              domStorageEnabled
            />
          </View>
        );
      }

      return (
        <View style={styles.videoFallbackBox}>
          <TouchableOpacity
            style={styles.openExternalVideoBtn}
            onPress={() => Linking.openURL(videoSrc)}
            activeOpacity={0.8}
          >
            <ExternalLink size={28} color="#FFFFFF" />
            <Text style={styles.openExternalVideoText}>Open Video</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (blobSrc) {
      const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;display:flex;align-items:center;justify-content:center;}video{width:100%;height:100%;object-fit:contain;}</style></head><body><video src="${blobSrc}" controls playsinline></video></body></html>`;
      return (
        <View style={styles.videoBox}>
          <WebView
            source={{ html, baseUrl: API_BASE_URL || 'https://lms.kreativa.sch.id' }}
            style={styles.webViewFill}
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
          />
        </View>
      );
    }

    return (
      <View style={styles.videoEmptyBox}>
        <Video size={40} color="#CBD5E1" />
      </View>
    );
  };

  const attachmentsList: Array<{ name: string; url: string }> = [];
  if (Array.isArray(activeWithSection.attachments)) {
    activeWithSection.attachments.forEach((f) => {
      if (f?.url) attachmentsList.push({ name: f.name || 'File', url: f.url });
    });
  }
  if (activeWithSection.file_path && activeWithSection.file_name) {
    attachmentsList.push({
      name: activeWithSection.file_name,
      url: activeWithSection.file_path,
    });
  }
  if (activeWithSection.attachment_url) {
    attachmentsList.push({
      name: activeWithSection.attachment_name || 'Attached Material',
      url: activeWithSection.attachment_url,
    });
  }

  return (
    <View style={styles.container}>
      {/* Top Bar matching Web Learn Page */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ChevronLeft size={16} color="#475569" />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>

        <View style={styles.headerTitleBox}>
          <Text style={styles.headerSectionTitle} numberOfLines={1}>
            {activeWithSection.sectionTitle || courseTitle}
          </Text>
          <Text style={styles.headerItemTitle} numberOfLines={1}>
            {activeWithSection.title}
          </Text>
        </View>

        <View style={styles.topBarRight}>
          {isCompleted && <CheckCircle2 size={18} color="#22C55E" />}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 115 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Content Card */}
        <View style={styles.mainCard}>
          {activeWithSection.item_type === 'video' && (
            <View>
              {renderVideoArea()}
              <View style={styles.videoTitleBox}>
                <Text style={styles.itemHeading}>{activeWithSection.title}</Text>
              </View>
            </View>
          )}

          {activeWithSection.item_type === 'material' && (
            <View style={styles.materialBody}>
              <View style={styles.materialHeaderRow}>
                <FileText size={18} color="#2563EB" />
                <Text style={styles.itemHeading}>{activeWithSection.title}</Text>
              </View>
              {activeWithSection.content_html ? (
                <Text style={styles.htmlText}>
                  {renderFormattedHtml(activeWithSection.content_html)}
                </Text>
              ) : (
                <Text style={styles.emptyContentText}>No content available.</Text>
              )}
              {attachmentsList.length > 0 && (
                <View style={styles.attachmentsList}>
                  {attachmentsList.map((file, idx) => (
                    <TouchableOpacity
                      key={`${file.url}-${idx}`}
                      style={styles.attachmentBtn}
                      onPress={() => Linking.openURL(file.url)}
                      activeOpacity={0.75}
                    >
                      <BookOpen size={14} color="#0F172A" />
                      <Text style={styles.attachmentText} numberOfLines={1}>
                        Download: {file.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}

          {activeWithSection.item_type === 'quiz' && (
            <View style={styles.specialBody}>
              <HelpCircle size={48} color="#7C3AED" />
              <Text style={styles.specialTitle}>{activeWithSection.title}</Text>
              <Text style={styles.specialSubtitle}>Complete this quiz to continue.</Text>
              {Boolean(activeWithSection.quiz_id && onOpenQuiz) && (
                <TouchableOpacity
                  style={styles.primaryCtaBtn}
                  onPress={() => onOpenQuiz!(activeWithSection.quiz_id!, activeWithSection.title)}
                  activeOpacity={0.85}
                >
                  <Text style={styles.primaryCtaText}>Start Quiz</Text>
                </TouchableOpacity>
              )}
              {isCompleted && (
                <View style={styles.completedInlineRow}>
                  <CheckCircle2 size={14} color="#16A34A" />
                  <Text style={styles.completedInlineText}>Quiz completed</Text>
                </View>
              )}
            </View>
          )}

          {activeWithSection.item_type === 'assignment' && (
            <View style={styles.specialBody}>
              <ClipboardList size={48} color="#EA580C" />
              <Text style={styles.specialTitle}>{activeWithSection.title}</Text>
              <Text style={styles.specialSubtitle}>
                Submit your assignment to complete this item.
              </Text>
              {Boolean(activeWithSection.assignment_id && onOpenAssignment) && (
                <TouchableOpacity
                  style={styles.primaryCtaBtn}
                  onPress={() =>
                    onOpenAssignment!(activeWithSection.assignment_id!, activeWithSection.title)
                  }
                  activeOpacity={0.85}
                >
                  <Text style={styles.primaryCtaText}>View Assignment</Text>
                </TouchableOpacity>
              )}
              {isCompleted && (
                <View style={styles.completedInlineRow}>
                  <CheckCircle2 size={14} color="#16A34A" />
                  <Text style={styles.completedInlineText}>Assignment submitted</Text>
                </View>
              )}
            </View>
          )}

          {/* Confidence Section matching Web */}
          <View style={styles.confidenceSection}>
            <Text style={styles.confidencePrompt}>
              How well do you understand this topic?
            </Text>
            <View style={styles.confidenceRow}>
              <TouchableOpacity
                style={[
                  styles.confidencePill,
                  styles.confGreenIdle,
                  confidence === 'understood' && styles.confGreenActive,
                ]}
                onPress={() => handleConfidence('understood')}
                disabled={confidenceSaving}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.confidenceText,
                    styles.confGreenText,
                    confidence === 'understood' && styles.confTextActive,
                  ]}
                >
                  Understood
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.confidencePill,
                  styles.confAmberIdle,
                  confidence === 'partial' && styles.confAmberActive,
                ]}
                onPress={() => handleConfidence('partial')}
                disabled={confidenceSaving}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.confidenceText,
                    styles.confAmberText,
                    confidence === 'partial' && styles.confTextActive,
                  ]}
                >
                  Not sure
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.confidencePill,
                  styles.confRedIdle,
                  confidence === 'not_understood' && styles.confRedActive,
                ]}
                onPress={() => handleConfidence('not_understood')}
                disabled={confidenceSaving}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.confidenceText,
                    styles.confRedText,
                    confidence === 'not_understood' && styles.confTextActive,
                  ]}
                >
                  Don&apos;t understand
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {notice && (
          <Text style={styles.noticeText}>{notice}</Text>
        )}

        {/* Navigation Row: Previous Lesson | Mark as Complete | Next Lesson > */}
        <View style={styles.navRow}>
          {prevItem ? (
            <TouchableOpacity
              style={styles.prevBtn}
              onPress={() => navigateToItem(prevItem)}
              activeOpacity={0.75}
            >
              <ChevronLeft size={16} color="#0F172A" />
              <Text style={styles.prevBtnText}>Previous Lesson</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}

          <View style={styles.navRightGroup}>
            {!isCompleted && canManuallyComplete && (
              <TouchableOpacity
                style={styles.markCompleteBtn}
                onPress={handleMarkComplete}
                disabled={marking}
                activeOpacity={0.85}
              >
                {marking ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <CheckCircle2 size={15} color="#FFFFFF" />
                    <Text style={styles.markCompleteText}>Mark as Complete</Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            {nextItem ? (
              <TouchableOpacity
                style={[
                  styles.nextBtn,
                  !isCompleted && nextItem.is_locked && styles.nextBtnDisabled,
                ]}
                onPress={handleNext}
                disabled={!isCompleted && Boolean(nextItem.is_locked)}
                activeOpacity={0.85}
              >
                <Text style={styles.nextBtnText}>Next Lesson</Text>
                <ChevronRight size={15} color="#FFFFFF" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.prevBtn}
                onPress={onBack}
                activeOpacity={0.75}
              >
                <Text style={styles.prevBtnText}>Kembali ke kursus</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Course Content Panel matching Web */}
        <View style={styles.courseContentCard}>
          <View style={styles.courseContentHeader}>
            <Text style={styles.courseContentTitle}>Course Content</Text>
            <Text style={styles.courseContentPct}>{completionPct}% Complete</Text>
          </View>

          {sections.map((section) => (
            <View key={section.id} style={styles.contentSectionBlock}>
              <Text style={styles.contentSectionTitle}>{section.title}</Text>
              {section.items.map((item) => {
                const isActive = item.id === activeWithSection.id;
                const done = isItemDone(item);
                const locked = Boolean(item.is_locked);
                const typeLabel =
                  item.item_type === 'video'
                    ? 'Video'
                    : item.item_type === 'material'
                      ? 'Reading'
                      : item.item_type === 'quiz'
                        ? 'Quiz'
                        : 'Assignment';

                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.contentItemRow,
                      isActive && styles.contentItemRowActive,
                      locked && styles.contentItemRowLocked,
                    ]}
                    onPress={() => {
                      if (!locked) {
                        navigateToItem({ ...item, sectionTitle: section.title });
                      }
                    }}
                    disabled={locked}
                    activeOpacity={0.75}
                  >
                    <View style={styles.contentItemIcon}>
                      {locked ? (
                        <Lock size={14} color="#CBD5E1" />
                      ) : done ? (
                        <CheckCircle2 size={15} color="#22C55E" />
                      ) : isActive ? (
                        <View style={styles.activeDot} />
                      ) : (
                        <Circle size={15} color="#CBD5E1" />
                      )}
                    </View>

                    <View style={styles.contentItemBody}>
                      <Text
                        style={[
                          styles.contentItemTitle,
                          isActive && styles.contentItemTitleActive,
                          locked && styles.contentItemTitleLocked,
                        ]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <View style={styles.contentItemMetaRow}>
                        {item.item_type === 'video' && <Video size={10} color="#94A3B8" />}
                        {item.item_type === 'material' && <FileText size={10} color="#94A3B8" />}
                        {item.item_type === 'quiz' && <HelpCircle size={10} color="#94A3B8" />}
                        {item.item_type === 'assignment' && (
                          <ClipboardList size={10} color="#94A3B8" />
                        )}
                        <Text style={styles.contentItemMetaText}>
                          {typeLabel}
                          {locked ? ' · Locked' : ''}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { fontFamily: FONTS.medium, fontSize: 14, color: '#475569' },
  headerTitleBox: { flex: 1, minWidth: 0 },
  headerSectionTitle: { fontFamily: FONTS.regular, fontSize: 12.5, color: '#64748B' },
  headerItemTitle: { fontFamily: FONTS.semiBold, fontSize: 14, color: '#0F172A' },
  topBarRight: { width: 22, alignItems: 'flex-end' },
  scroll: { flex: 1 },
  mainCard: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  videoBox: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000000' },
  webViewFill: { flex: 1, backgroundColor: '#000000' },
  videoFallbackBox: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  openExternalVideoBtn: { alignItems: 'center', gap: 8 },
  openExternalVideoText: { fontFamily: FONTS.medium, fontSize: 14, color: '#FFFFFF' },
  videoEmptyBox: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoTitleBox: { padding: 20 },
  itemHeading: {
    fontFamily: FONTS.title,
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 1,
  },
  materialBody: { padding: 20 },
  materialHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  htmlText: {
    fontFamily: FONTS.regular,
    fontSize: 14.5,
    color: '#334155',
    lineHeight: 22,
  },
  emptyContentText: { fontFamily: FONTS.regular, fontSize: 14, color: '#475569' },
  attachmentsList: { marginTop: 18, gap: 8 },
  attachmentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  attachmentText: { fontFamily: FONTS.medium, fontSize: 13.5, color: '#0F172A', flex: 1 },
  specialBody: { padding: 28, alignItems: 'center', gap: 10 },
  specialTitle: {
    fontFamily: FONTS.title,
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  specialSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
  },
  primaryCtaBtn: {
    marginTop: 6,
    backgroundColor: '#2563EB',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 8,
  },
  primaryCtaText: { fontFamily: FONTS.semiBold, fontSize: 14.5, color: '#FFFFFF' },
  completedInlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  completedInlineText: { fontFamily: FONTS.medium, fontSize: 13.5, color: '#16A34A' },
  confidenceSection: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  confidencePrompt: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 10,
  },
  confidenceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  confidencePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    borderWidth: 1,
  },
  confGreenIdle: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  confGreenActive: { backgroundColor: '#22C55E', borderColor: '#22C55E' },
  confAmberIdle: { backgroundColor: '#FEFCE8', borderColor: '#FDE047' },
  confAmberActive: { backgroundColor: '#F59E0B', borderColor: '#F59E0B' },
  confRedIdle: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  confRedActive: { backgroundColor: '#EF4444', borderColor: '#EF4444' },
  confidenceText: { fontFamily: FONTS.medium, fontSize: 12 },
  confGreenText: { color: '#15803D' },
  confAmberText: { color: '#A16207' },
  confRedText: { color: '#B91C1C' },
  confTextActive: { color: '#FFFFFF' },
  noticeText: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#475569',
    paddingHorizontal: 16,
    marginTop: 10,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 8,
  },
  prevBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  prevBtnText: { fontFamily: FONTS.medium, fontSize: 13, color: '#0F172A' },
  navRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  markCompleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#16A34A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  markCompleteText: { fontFamily: FONTS.semiBold, fontSize: 13, color: '#FFFFFF' },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  nextBtnDisabled: { opacity: 0.5 },
  nextBtnText: { fontFamily: FONTS.semiBold, fontSize: 13, color: '#FFFFFF' },
  courseContentCard: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  courseContentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  courseContentTitle: { fontFamily: FONTS.semiBold, fontSize: 14, color: '#0F172A' },
  courseContentPct: { fontFamily: FONTS.regular, fontSize: 12, color: '#64748B' },
  contentSectionBlock: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  contentSectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  contentItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  contentItemRowActive: { backgroundColor: '#EFF6FF' },
  contentItemRowLocked: { opacity: 0.55 },
  contentItemIcon: { width: 16, alignItems: 'center', justifyContent: 'center' },
  activeDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#2563EB' },
  contentItemBody: { flex: 1, minWidth: 0 },
  contentItemTitle: { fontFamily: FONTS.regular, fontSize: 13.5, color: '#0F172A' },
  contentItemTitleActive: { fontFamily: FONTS.semiBold, color: '#2563EB' },
  contentItemTitleLocked: { color: '#94A3B8' },
  contentItemMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  contentItemMetaText: { fontFamily: FONTS.regular, fontSize: 11, color: '#94A3B8' },
});

export default LearnItemView;
