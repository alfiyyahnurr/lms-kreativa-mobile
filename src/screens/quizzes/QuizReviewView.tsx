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
import { Ionicons } from '@expo/vector-icons';
import { Quiz, QuizReviewResponse } from '../../types';
import { api } from '../../services/api';
import { FONTS, SHADOWS } from '../../constants/theme';

interface QuizReviewViewProps {
  quiz: Quiz;
  onBack: () => void;
  backLabel?: string;
}

function stripHtml(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function parseSelectedIds(raw: number[] | string | null | undefined): number[] {
  if (Array.isArray(raw)) return raw.map(Number);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(Number);
    } catch {
      return raw.split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
    }
  }
  return [];
}

export const QuizReviewView: React.FC<QuizReviewViewProps> = ({
  quiz,
  onBack,
  backLabel = 'Back to Course',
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
          <Ionicons name="arrow-back" size={16} color="#475569" />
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
                return (
                  <View key={q.id} style={styles.questionCard}>
                    <View style={styles.questionHeaderRow}>
                      <Text style={styles.questionNumber}>Question {idx + 1}</Text>
                      {q.points_earned != null ? (
                        <Text style={styles.pointsText}>
                          {q.points_earned} / {q.points} pts
                        </Text>
                      ) : (
                        <Text style={styles.pointsText}>{q.points} pts</Text>
                      )}
                    </View>

                    <Text style={styles.questionText}>{stripHtml(q.question_text)}</Text>

                    {q.options && q.options.length > 0 ? (
                      <View style={styles.optionsList}>
                        {q.options.map((opt) => {
                          const isSelected = selectedIds.includes(opt.id);
                          const isCorrect = review.reveal_key && opt.is_correct;
                          const isWrongSelected = review.reveal_key && isSelected && opt.is_correct === false;
                          return (
                            <View
                              key={opt.id}
                              style={[
                                styles.optionRow,
                                isSelected && styles.optionSelected,
                                isCorrect && styles.optionCorrect,
                                isWrongSelected && styles.optionWrong,
                              ]}
                            >
                              <Text style={styles.optionLabel}>{opt.label}.</Text>
                              <Text style={styles.optionText}>{stripHtml(opt.text)}</Text>
                              {isSelected && (
                                <Text style={styles.optionTag}>Your answer</Text>
                              )}
                            </View>
                          );
                        })}
                      </View>
                    ) : q.answer_text ? (
                      <View style={styles.answerTextBox}>
                        <Text style={styles.answerTextLabel}>Your Answer:</Text>
                        <Text style={styles.answerText}>{q.answer_text}</Text>
                      </View>
                    ) : null}

                    {Boolean(q.feedback) && (
                      <Text style={styles.feedbackText}>Feedback: {q.feedback}</Text>
                    )}

                    {Boolean(review.reveal_key && q.explanation) && (
                      <Text style={styles.explanationText}>
                        Explanation: {stripHtml(q.explanation)}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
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
  summaryCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', padding: 16, marginBottom: 16, ...SHADOWS.sm },
  title: { fontFamily: FONTS.title, fontSize: 18, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontFamily: FONTS.regular, fontSize: 14, color: '#475569', marginTop: 6 },
  scoreStrong: { fontFamily: FONTS.bold, fontWeight: '700', color: '#0F172A' },
  questionsList: { gap: 12 },
  questionCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, gap: 10, ...SHADOWS.sm },
  questionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  questionNumber: { fontFamily: FONTS.semiBold, fontSize: 12, color: '#64748B', textTransform: 'uppercase' },
  pointsText: { fontFamily: FONTS.semiBold, fontSize: 12, color: '#2563EB' },
  questionText: { fontFamily: FONTS.medium, fontSize: 14.5, color: '#0F172A', lineHeight: 20 },
  optionsList: { gap: 6 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
  optionSelected: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  optionCorrect: { borderColor: '#16A34A', backgroundColor: '#F0FDF4' },
  optionWrong: { borderColor: '#DC2626', backgroundColor: '#FEF2F2' },
  optionLabel: { fontFamily: FONTS.semiBold, fontSize: 13, color: '#475569' },
  optionText: { flex: 1, fontFamily: FONTS.regular, fontSize: 13.5, color: '#0F172A' },
  optionTag: { fontFamily: FONTS.medium, fontSize: 11, color: '#2563EB' },
  answerTextBox: { backgroundColor: '#F8FAFC', borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0', padding: 10, gap: 4 },
  answerTextLabel: { fontFamily: FONTS.semiBold, fontSize: 11.5, color: '#64748B' },
  answerText: { fontFamily: FONTS.regular, fontSize: 13.5, color: '#0F172A' },
  feedbackText: { fontFamily: FONTS.regular, fontSize: 12.5, color: '#475569', fontStyle: 'italic' },
  explanationText: { fontFamily: FONTS.regular, fontSize: 12.5, color: '#15803D', backgroundColor: '#F0FDF4', padding: 8, borderRadius: 8 },
});

export default QuizReviewView;
