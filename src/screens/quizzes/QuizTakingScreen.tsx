import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
  Keyboard,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { FONTS, SHADOWS } from '../../constants/theme';
import { Quiz, QuizQuestion } from '../../types';
import { api } from '../../services/api';
import HtmlRenderer, { HtmlImage, stripHtmlToText } from '../../components/common/HtmlRenderer';

interface QuizTakingScreenProps {
  quiz: Quiz;
  onBack: () => void;
  onComplete?: (score: number, attemptId?: number) => void;
  backLabel?: string;
}

const TYPE_HINT: Record<string, string> = {
  multiple_choice_single: 'Pilih satu jawaban',
  multiple_choice: 'Pilih satu jawaban',
  multiple_choice_multi: 'Pilih semua yang benar',
  true_false: 'Benar atau salah',
  essay: 'Essay',
  short_answer: 'Jawaban singkat',
  numeric: 'Jawaban angka',
  fill_blank: 'Isian',
};

export const QuizTakingScreen: React.FC<QuizTakingScreenProps> = ({
  quiz,
  onBack,
  onComplete,
  backLabel = 'Back to Course',
}) => {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 16) + 115;
  const scrollRef = useRef<any>(null);
  const essayInputYRef = useRef<number>(0);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e: any) => {
      setKeyboardHeight(e?.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [quizTitle, setQuizTitle] = useState<string>(quiz.title);
  const [instructions, setInstructions] = useState<string | null>(null);
  const [timeLimitMins, setTimeLimitMins] = useState<number | null>(
    quiz.time_limit_mins != null ? Number(quiz.time_limit_mins) : null
  );
  const [loadingDetail, setLoadingDetail] = useState<boolean>(true);

  const [status, setStatus] = useState<'intro' | 'loading' | 'active'>('intro');
  const [attemptId, setAttemptId] = useState<number | null>(quiz.attempt_id ?? null);
  const [currentQuestion, setCurrentQuestion] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<number, number[]>>({});
  const [textAnswers, setTextAnswers] = useState<Record<number, string>>({});
  const [timeLeft, setTimeLeft] = useState<number>(
    timeLimitMins != null && timeLimitMins > 0 ? timeLimitMins * 60 : 0
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const timed = timeLimitMins != null && timeLimitMins > 0;

  useEffect(() => {
    let mounted = true;
    async function loadQuizDetail() {
      try {
        setLoadingDetail(true);
        const detail = await api.quizzes.getDetail(quiz.id);
        if (!mounted) return;
        if (detail?.quiz) {
          if (detail.quiz.title) setQuizTitle(String(detail.quiz.title));
          if (detail.quiz.instructions !== undefined) {
            setInstructions(detail.quiz.instructions ?? null);
          }
          if (detail.quiz.time_limit_mins != null) {
            const mins = Number(detail.quiz.time_limit_mins);
            setTimeLimitMins(mins);
            setTimeLeft(mins > 0 ? mins * 60 : 0);
          }
        }
        if (Array.isArray(detail?.questions) && detail.questions.length > 0) {
          setQuestions(
            detail.questions.map((q: any) => ({
              id: Number(q.id),
              question_type: String(q.question_type || 'multiple_choice_single'),
              question_text: String(q.question_text || q.questionText || ''),
              question_media_path: q.question_media_path ?? q.questionMediaPath ?? null,
              question_media_type: q.question_media_type ?? q.questionMediaType ?? null,
              points: Number(q.points) || 1,
              options: Array.isArray(q.options)
                ? q.options.map((o: any) => ({
                  id: Number(o.id),
                  optionLabel: String(o.optionLabel || o.label || o.option_label || ''),
                  optionText: stripHtmlToText(o.optionText || o.text || o.option_text || ''),
                  isCorrect: Boolean(o.is_correct ?? o.isCorrect),
                }))
                : [],
            }))
          );
        }
      } catch (e) {
        console.warn('[QuizTakingScreen] Detail load warning:', e);
      } finally {
        if (mounted) setLoadingDetail(false);
      }
    }
    loadQuizDetail();
    return () => {
      mounted = false;
    };
  }, [quiz.id]);

  const beginQuiz = async () => {
    setStatus('loading');
    setError(null);
    try {
      const data: any = await api.quizzes.start(quiz.id);
      const startedId = Number(data?.id ?? data?.attempt?.id ?? data?.attemptId ?? attemptId ?? 1);
      setAttemptId(startedId);
      setTimeLeft(timed && timeLimitMins ? timeLimitMins * 60 : 0);
      setStatus('active');
    } catch {
      setError('Failed to start quiz. Please try again.');
      setStatus('intro');
    }
  };

  const executeSubmit = useCallback(async () => {
    if (!attemptId || submitting) return;
    setSubmitting(true);
    setError(null);

    const payloadAnswers = questions.map((q) => ({
      question_id: q.id,
      selected_option_ids: answers[q.id] ?? [],
      answer_text: textAnswers[q.id] ?? null,
    }));

    try {
      const res: any = await api.quizzes.submit(quiz.id, {
        attemptId,
        answers: payloadAnswers,
      });
      const finalAttemptId = Number(res?.attempt?.id ?? res?.attemptId ?? attemptId);
      const finalScore = res?.score != null ? Number(res.score) : 0;
      if (onComplete) {
        onComplete(finalScore, finalAttemptId);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to submit. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, submitting, questions, answers, textAnswers, quiz.id, onComplete]);

  const handleSubmit = useCallback(
    (auto = false) => {
      if (auto) {
        void executeSubmit();
        return;
      }
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.confirm('Kirim jawaban? Anda tidak bisa mengubahnya.')) {
          void executeSubmit();
        }
        return;
      }
      Alert.alert(
        'Submit Quiz',
        'Kirim jawaban? Anda tidak bisa mengubahnya.',
        [
          { text: 'Batal', style: 'cancel' },
          { text: 'Kirim', onPress: () => void executeSubmit() },
        ]
      );
    },
    [executeSubmit]
  );

  useEffect(() => {
    if (!timed || status !== 'active' || timeLeft <= 0) return;
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timer);
          handleSubmit(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [timed, status, timeLeft, handleSubmit]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [currentQuestion]);

  const saveAnswer = useCallback(
    (questionId: number, selectedOptionIds: number[], answerText?: string) => {
      if (!attemptId) return;
      void api.quizzes
        .answer(quiz.id, {
          attemptId,
          questionId,
          selectedOptionIds,
          answerText,
        })
        .catch(() => { });
    },
    [attemptId, quiz.id]
  );

  const handleOptionSelect = (questionId: number, optionId: number, multi: boolean) => {
    const current = answers[questionId] ?? [];
    const next = multi
      ? current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId]
      : [optionId];
    setAnswers((prev) => ({ ...prev, [questionId]: next }));
    saveAnswer(questionId, next);
  };

  const handleTextAnswer = (questionId: number, text: string) => {
    setTextAnswers((prev) => ({ ...prev, [questionId]: text }));
    saveAnswer(questionId, [], text);
  };

  const formatTime = (s: number) =>
    `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

  // Intro Screen (matching Web QuizEngine status === 'intro')
  if (status === 'intro' || (status === 'loading' && !attemptId)) {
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

          <View style={styles.card}>
            <Text style={styles.introTitle}>{quizTitle}</Text>
            <Text style={styles.introMeta}>
              {questions.length} soal
              {timed ? ` · ${timeLimitMins} menit` : ' · tanpa batas waktu'}
            </Text>

            {loadingDetail ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color="#2563EB" />
                <Text style={styles.introBody}>Loading quiz...</Text>
              </View>
            ) : questions.length === 0 ? (
              <View style={{ paddingVertical: 32, alignItems: 'center' }}>
                <Text style={{ fontFamily: FONTS.regular, fontSize: 14, color: '#475569', textAlign: 'center' }}>
                  No questions available for this quiz.
                </Text>
              </View>
            ) : (
              <>
                {instructions?.trim() ? (
                  <HtmlRenderer
                    content={instructions}
                    fontSize={14}
                    lineHeight={20}
                    color="#475569"
                    style={{ marginTop: 14 }}
                  />
                ) : (
                  <Text style={styles.introBody}>
                    Baca soal dengan saksama. Setelah mulai, waktu berjalan.
                  </Text>
                )}

                {error && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={[styles.startQuizBtn, status === 'loading' && styles.btnDisabled]}
                  onPress={beginQuiz}
                  disabled={status === 'loading'}
                  activeOpacity={0.85}
                >
                  {status === 'loading' ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.startQuizBtnText}>Mulai kuis</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  const q = questions[currentQuestion];
  if (!q) {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}>
          <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
            <ArrowLeft size={16} color="#475569" />
            <Text style={styles.backButtonText}>{backLabel}</Text>
          </TouchableOpacity>
          <View style={[styles.card, { paddingVertical: 32, alignItems: 'center' }]}>
            <Text style={{ fontFamily: FONTS.regular, fontSize: 14, color: '#475569', textAlign: 'center' }}>
              No questions available for this quiz.
            </Text>
          </View>
        </ScrollView>
      </View>
    );
  }

  const isMulti = q.question_type === 'multiple_choice_multi';
  const showOptions = q.options && q.options.length > 0 && q.question_type !== 'essay';
  const isLast = currentQuestion === questions.length - 1;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding + keyboardHeight }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      >
        <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
          <ArrowLeft size={16} color="#475569" />
          <Text style={styles.backButtonText}>{backLabel}</Text>
        </TouchableOpacity>

        {/* Active Header + Timer Pill */}
        <View style={styles.activeHeaderRow}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={styles.activeTitle} numberOfLines={2}>
              {quizTitle}
            </Text>
            <Text style={styles.activeSubtitle}>
              Question {currentQuestion + 1} of {questions.length}
            </Text>
          </View>

          {timed ? (
            <View style={[styles.timerPill, timeLeft < 60 && styles.timerPillDanger]}>
              <Text style={[styles.timerText, timeLeft < 60 && styles.timerTextDanger]}>
                {formatTime(timeLeft)}
              </Text>
            </View>
          ) : (
            <View style={styles.untimedPill}>
              <Text style={styles.untimedText}>Tanpa batas waktu</Text>
            </View>
          )}
        </View>

        {/* Question Stepper Pills (1, 2, 3...) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.stepperRow}
          style={styles.stepperScroll}
        >
          {questions.map((item, idx) => {
            const isCurrent = idx === currentQuestion;
            const isAnswered =
              (answers[item.id] && answers[item.id].length > 0) ||
              Boolean(textAnswers[item.id]?.trim());
            return (
              <TouchableOpacity
                key={item.id ?? idx}
                style={[
                  styles.stepCircle,
                  isAnswered && !isCurrent && styles.stepCircleAnswered,
                  isCurrent && styles.stepCircleActive,
                ]}
                onPress={() => setCurrentQuestion(idx)}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.stepCircleText,
                    isAnswered && !isCurrent && styles.stepTextAnswered,
                    isCurrent && styles.stepTextActive,
                  ]}
                >
                  {idx + 1}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Question Card */}
        <View style={styles.card}>
          <View style={styles.questionTopRow}>
            <View style={styles.typeHintBadge}>
              <Text style={styles.typeHintText}>
                {TYPE_HINT[q.question_type] || q.question_type}
              </Text>
            </View>
            <Text style={styles.pointsText}>{Number(q.points || 0).toFixed(2)} pts</Text>
          </View>

          <HtmlRenderer
            content={q.question_text}
            fontSize={15.5}
            lineHeight={24}
            color="#0F172A"
            style={styles.questionPromptWrap}
          />

          {Boolean(q.question_media_path) &&
            !q.question_text.includes(String(q.question_media_path)) && (
              <HtmlImage
                src={String(q.question_media_path)}
                style={{ marginBottom: 18 }}
              />
            )}

          {showOptions ? (
            <View style={styles.optionsList}>
              {isMulti && (
                <Text style={styles.multiHint}>Pilih semua yang benar.</Text>
              )}
              {q.options.map((opt) => {
                const selected = Boolean(answers[q.id]?.includes(opt.id));
                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={[styles.optionBtn, selected && styles.optionBtnSelected]}
                    onPress={() => handleOptionSelect(q.id, opt.id, isMulti)}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.optionIndicator}>
                      {isMulti ? (selected ? '☑' : '☐') : selected ? '●' : '○'}
                    </Text>
                    <Text style={styles.optionText}>
                      <Text style={styles.optionLabelPrefix}>{opt.optionLabel}. </Text>
                      {opt.optionText}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View
              onLayout={(e) => {
                essayInputYRef.current = e.nativeEvent.layout.y;
              }}
            >
              <TextInput
                style={styles.essayInput}
                value={textAnswers[q.id] || ''}
                onChangeText={(txt) => handleTextAnswer(q.id, txt)}
                onFocus={() => {
                  setTimeout(() => {
                    scrollRef.current?.scrollTo({
                      y: Math.max(0, essayInputYRef.current - 120),
                      animated: true,
                    });
                  }, 120);
                }}
                placeholder="Tulis jawaban..."
                placeholderTextColor="#94A3B8"
                multiline
                textAlignVertical="top"
              />
            </View>
          )}
        </View>

        {error && <Text style={styles.errorText}>{error}</Text>}

        {/* Bottom Navigation Row: Previous | Next / Submit Quiz */}
        <View style={styles.navRow}>
          <TouchableOpacity
            style={[styles.prevBtn, currentQuestion === 0 && styles.btnDisabled]}
            onPress={() => setCurrentQuestion((c) => Math.max(0, c - 1))}
            disabled={currentQuestion === 0}
            activeOpacity={0.75}
          >
            <Text style={[styles.prevBtnText, currentQuestion === 0 && styles.prevBtnTextDisabled]}>
              Previous
            </Text>
          </TouchableOpacity>

          {!isLast ? (
            <TouchableOpacity
              style={styles.nextBtn}
              onPress={() => setCurrentQuestion((c) => Math.min(questions.length - 1, c + 1))}
              activeOpacity={0.85}
            >
              <Text style={styles.nextBtnText}>Next</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.submitBtn, submitting && styles.btnDisabled]}
              onPress={() => handleSubmit(false)}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>Submit Quiz</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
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
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    ...SHADOWS.sm,
  },
  introTitle: { fontFamily: FONTS.title, fontSize: 18, fontWeight: '700', color: '#0F172A' },
  introMeta: { fontFamily: FONTS.regular, fontSize: 14, color: '#475569', marginTop: 8 },
  introBody: { fontFamily: FONTS.regular, fontSize: 14, color: '#475569', marginTop: 14, lineHeight: 20 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  startQuizBtn: {
    alignSelf: 'flex-start',
    marginTop: 20,
    backgroundColor: '#2563EB',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  startQuizBtnText: { fontFamily: FONTS.semiBold, fontSize: 14, color: '#FFFFFF' },
  activeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  activeTitle: { fontFamily: FONTS.title, fontSize: 18, fontWeight: '700', color: '#0F172A' },
  activeSubtitle: { fontFamily: FONTS.regular, fontSize: 13.5, color: '#475569', marginTop: 2 },
  timerPill: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9999,
  },
  timerPillDanger: { backgroundColor: '#FEE2E2' },
  timerText: { fontFamily: FONTS.semiBold, fontSize: 14, color: '#1E40AF' },
  timerTextDanger: { color: '#991B1B' },
  untimedPill: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  untimedText: { fontFamily: FONTS.medium, fontSize: 12, color: '#1F2937' },
  stepperScroll: { marginBottom: 16 },
  stepperRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleAnswered: { backgroundColor: '#DCFCE7' },
  stepCircleActive: { backgroundColor: '#2563EB' },
  stepCircleText: { fontFamily: FONTS.medium, fontSize: 12, color: '#4B5563' },
  stepTextAnswered: { color: '#166534' },
  stepTextActive: { color: '#FFFFFF' },
  questionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  typeHintBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  typeHintText: { fontFamily: FONTS.medium, fontSize: 12, color: '#1F2937' },
  pointsText: { fontFamily: FONTS.regular, fontSize: 12, color: '#475569' },
  questionPromptWrap: {
    marginBottom: 18,
  },
  optionsList: { gap: 10 },
  multiHint: { fontFamily: FONTS.regular, fontSize: 13, color: '#475569', marginBottom: 4 },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  optionBtnSelected: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  optionIndicator: { fontSize: 14, color: '#0F172A', marginTop: 1 },
  optionText: { flex: 1, fontFamily: FONTS.regular, fontSize: 14, color: '#0F172A', lineHeight: 20 },
  optionLabelPrefix: { fontFamily: FONTS.medium, fontWeight: '500' },
  essayInput: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  errorText: { fontFamily: FONTS.regular, fontSize: 13, color: '#DC2626', marginTop: 12 },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  prevBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  prevBtnText: { fontFamily: FONTS.medium, fontSize: 14, color: '#0F172A' },
  prevBtnTextDisabled: { color: '#94A3B8' },
  nextBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  nextBtnText: { fontFamily: FONTS.semiBold, fontSize: 14, color: '#FFFFFF' },
  submitBtn: {
    backgroundColor: '#16A34A',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  submitBtnText: { fontFamily: FONTS.semiBold, fontSize: 14, color: '#FFFFFF' },
  btnDisabled: { opacity: 0.5 },
});

export default QuizTakingScreen;
