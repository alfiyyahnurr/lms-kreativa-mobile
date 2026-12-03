import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { Quiz, QuizReviewResponse } from '../../types';
import { api } from '../../services/api';
import { FONTS, SHADOWS } from '../../constants/theme';
import HtmlRenderer, { stripHtmlToText } from '../../components/common/HtmlRenderer';

interface QuizReviewViewProps {
  quiz: Quiz;
  onBack: () => void;
  onBackToQuiz?: () => void;
  backLabel?: string;
}

function parseSelectedIds(raw: number[] | string | null | undefined): number[] {
  if (Array.isArray(raw)) return raw.map(Number);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(Number);
    } catch {
      return raw
        .replace(/[{}]/g, '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number)
        .filter((n) => !Number.isNaN(n));
    }
  }
  return [];
}

export const QuizReviewView: React.FC<QuizReviewViewProps> = ({
  quiz,
  onBack,
  onBackToQuiz,
  backLabel = 'Kembali ke kursus',
}) => {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 16) + 115;

  const [review, setReview] = useState<QuizReviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadReview = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorText(null);
      let attemptId = quiz.attempt_id;
      if (!attemptId) {
        const detail = await api.quizzes.getDetail(quiz.id);
        attemptId = detail?.quiz?.attempt_id ?? null;
      }
      if (!attemptId) {
        setErrorText('Attempt review not available yet.');
        return;
      }
      const data = await api.quizzes.getReview(quiz.id, attemptId);
      if (!data) {
        setErrorText('Failed to load quiz review.');
        return;
      }
      setReview(data);
    } catch (err: any) {
      setErrorText(err?.message || 'Failed to load quiz review.');
    } finally {
      setIsLoading(false);
    }
  }, [quiz.id, quiz.attempt_id]);

  useEffect(() => {
    loadReview();
  }, [loadReview]);

  const pending = review?.status === 'pending_grade' || quiz.attempt_status === 'pending_grade';
  const score = Number(review?.score ?? 0);
  const total = Number(review?.total_points ?? 0);
  const passed = review?.pass_score != null && score >= Number(review.pass_score);

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
          <ArrowLeft size={16} color="#475569" />
          <Text style={styles.backButtonText}>{backLabel}</Text>
        </TouchableOpacity>

        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#2563EB" />
            <Text style={styles.loadingText}>Loading quiz review...</Text>
          </View>
        ) : errorText || !review ? (
          <View style={styles.summaryCard}>
            <Text style={styles.title}>{quiz.title}</Text>
            <Text style={styles.subtitle}>{errorText || 'Review unavailable.'}</Text>
          </View>
        ) : (
          <>
            <View style={styles.summaryCard}>
              <Text style={styles.title}>{review.title || quiz.title}</Text>
              {!review.show_score ? (
                <Text style={styles.subtitle}>
                  Jawaban sudah dikumpulkan. Hasil belum dibuka.
                </Text>
              ) : (
                <Text style={styles.subtitle}>
                  Skor <Text style={styles.scoreStrong}>{score}</Text> / {total}
                  {pending
                    ? ' · masih ada soal menunggu penilaian guru'
                    : review.pass_score != null
                      ? passed
                        ? ' · lulus'
                        : ' · belum lulus'
                      : ''}
                </Text>
              )}
            </View>

            <View style={styles.questionsList}>
              {(review.questions || []).map((q, idx) => {
                const selectedIds = parseSelectedIds(q.selected_option_ids);
                const options = Array.isArray(q.options) ? q.options : [];
                const isEssay = q.question_type === 'essay' || options.length === 0;
                const isWaiting = q.points_earned == null && isEssay;

                return (
                  <View key={q.id} style={styles.questionCard}>
                    <View style={styles.questionHeaderRow}>
                      <View style={styles.questionHeaderLeft}>
                        <Text style={styles.questionText}>{idx + 1}.</Text>
                        <View style={{ flex: 1 }}>
                          <HtmlRenderer
                            content={q.question_text}
                            fontSize={14}
                            lineHeight={20}
                            color="#0F172A"
                            baseFontFamily={FONTS.medium}
                          />
                        </View>
                      </View>
                      <Text style={styles.pointsText}>
                        {q.points_earned == null ? '—' : String(q.points_earned)} / {String(q.points)}
                      </Text>
                    </View>

                    {isEssay ? (
                      <View style={styles.essayBox}>
                        <Text style={styles.essayAnswerText}>
                          Jawaban Anda: {q.answer_text || '—'}
                        </Text>
                        {isWaiting && (
                          <Text style={styles.waitingText}>Menunggu penilaian guru.</Text>
                        )}
                        {Boolean(q.feedback) && (
                          <Text style={styles.feedbackText}>
                            Komentar guru: {q.feedback}
                          </Text>
                        )}
                      </View>
                    ) : (
                      <View style={styles.optionsList}>
                        {options.map((opt) => {
                          const mine = selectedIds.includes(Number(opt.id));
                          const correct = Boolean(review.reveal_key && opt.is_correct);
                          const wrongPick = Boolean(review.reveal_key && mine && !opt.is_correct);

                          return (
                            <View
                              key={opt.id}
                              style={[
                                styles.optionRow,
                                correct
                                  ? styles.optionCorrect
                                  : wrongPick
                                    ? styles.optionWrong
                                    : mine
                                      ? styles.optionSelected
                                      : null,
                              ]}
                            >
                              <Text style={styles.optionText}>
                                {opt.label}. {stripHtmlToText(opt.text)}
                                {mine ? ' · jawaban Anda' : ''}
                                {correct ? ' · benar' : ''}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    )}

                    {Boolean(review.reveal_key && q.explanation) && (
                      <Text style={styles.explanationText}>
                        Penjelasan: {stripHtmlToText(q.explanation)}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>

            <TouchableOpacity
              style={styles.bottomQuizLink}
              onPress={onBackToQuiz ?? onBack}
              activeOpacity={0.7}
            >
              <Text style={styles.bottomQuizLinkText}>Kembali ke kuis</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 12 },
  backButton: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, alignSelf: 'flex-start' },
  backButtonText: { fontFamily: FONTS.medium, fontSize: 14, color: '#475569', marginLeft: 6 },
  loadingBox: { padding: 32, alignItems: 'center', gap: 8 },
  loadingText: { fontFamily: FONTS.regular, fontSize: 13.5, color: '#64748B' },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 16,
    ...SHADOWS.sm,
  },
  title: { fontFamily: FONTS.title, fontSize: 18, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontFamily: FONTS.regular, fontSize: 14, color: '#475569', marginTop: 8 },
  scoreStrong: { fontFamily: FONTS.bold, fontWeight: '700', color: '#0F172A' },
  questionsList: { gap: 12 },
  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    ...SHADOWS.sm,
  },
  questionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  questionHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
  },
  questionText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
    lineHeight: 20,
  },
  pointsText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    flexShrink: 0,
  },
  essayBox: { marginTop: 8, gap: 4 },
  essayAnswerText: { fontFamily: FONTS.regular, fontSize: 14, color: '#475569', lineHeight: 20 },
  waitingText: { fontFamily: FONTS.regular, fontSize: 14, color: '#B45309', marginTop: 2 },
  feedbackText: { fontFamily: FONTS.regular, fontSize: 14, color: '#0F172A', marginTop: 2 },
  optionsList: { marginTop: 8, gap: 4 },
  optionRow: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
  },
  optionSelected: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  optionCorrect: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  optionWrong: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  optionText: { fontFamily: FONTS.regular, fontSize: 14, color: '#0F172A', lineHeight: 20 },
  explanationText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#475569',
    marginTop: 8,
    lineHeight: 18,
  },
  bottomQuizLink: {
    marginTop: 16,
    alignSelf: 'flex-start',
  },
  bottomQuizLinkText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#2563EB',
  },
});

export default QuizReviewView;
