import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { FONTS, SHADOWS } from '../../constants/theme';
import { Quiz } from '../../types';
import { api } from '../../services/api';
import { storage } from '../../services/storage';
import Badge from '../../components/common/Badge';
import AppHeader from '../../components/navigation/AppHeader';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import CardSkeleton from '../../components/feedback/CardSkeleton';
import QuizTakingScreen from './QuizTakingScreen';
import QuizReviewView from './QuizReviewView';
import ViewToggle from '../../components/common/ViewToggle';
import DataTable, { TableColumn } from '../../components/common/DataTable';
import { useViewPreference } from '../../hooks/useViewPreference';

function attemptLabel(status?: string | null): string {
  if (!status || status === 'not started') return 'not started';
  if (status === 'pending_grade') return 'menunggu nilai';
  if (status === 'in_progress' || status === 'in progress') return 'sedang dikerjakan';
  if (status === 'completed') return 'selesai';
  return status;
}

function attemptBadgeColor(status?: string | null): 'green' | 'blue' | 'gray' {
  if (status === 'completed') return 'green';
  if (status && status !== 'not started') return 'blue';
  return 'gray';
}

function formatQuizDuration(q: Quiz): string {
  if (q.attempt_duration_secs != null) {
    const secs = Number(q.attempt_duration_secs);
    if (!Number.isNaN(secs)) {
      return `${Math.floor(secs / 60)}m ${secs % 60}s`;
    }
  }
  return q.time_limit_mins ? `${q.time_limit_mins} min` : '—';
}

export const QuizzesScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 16) + 110;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isError, setIsError] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [view, setView] = useViewPreference('quizzes');
  const scrollRef = useRef<any>(null);
  const isFetchingRef = useRef<boolean>(false);

  useEffect(() => {
    let mounted = true;
    async function hydrateCache() {
      try {
        const session = await storage.getStudentSession();
        const studentId = session?.studentId ?? session?.userId ?? 'default';
        const cached = await storage.getCache<Quiz[]>(`kreativa_cache_quizzes_${studentId}`);
        if (cached && Array.isArray(cached) && mounted) {
          setQuizzes(cached);
          setIsLoading(false);
        }
      } catch (e) {
        console.warn('[Quizzes Cache Hydration Warning]', e);
      }
    }
    hydrateCache();
    return () => {
      mounted = false;
    };
  }, []);

  const fetchQuizzes = useCallback(async (isRefresh = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      if (isRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading((prev) => prev && quizzes.length === 0);
      }
      setIsError(false);
      setErrorMessage(null);
      const data = await api.quizzes.list();
      setQuizzes(data);
      void (async () => {
        try {
          const session = await storage.getStudentSession();
          const studentId = session?.studentId ?? session?.userId ?? 'default';
          await storage.setCache(`kreativa_cache_quizzes_${studentId}`, data);
        } catch {
          // ignore cache write error
        }
      })();
    } catch (err: any) {
      console.error('Failed to load quizzes:', err);
      setIsError(true);
      setErrorMessage(err?.message || 'Failed to load quizzes from server.');
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [quizzes.length]);

  useFocusEffect(
    useCallback(() => {
      if (!route.params?.isDetail) {
        setActiveQuiz(null);
      }
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      void fetchQuizzes();
      return () => {
        setActiveQuiz(null);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      };
    }, [route.params?.isDetail, fetchQuizzes])
  );

  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('tabPress', () => {
      setActiveQuiz(null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    });
    return unsubscribe;
  }, [navigation]);

  useEffect(() => {
    if (route.params?.resetKey) {
      setActiveQuiz(null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [route.params?.resetKey]);

  const handleOpenQuiz = useCallback(
    (quiz: Quiz) => {
      if (quiz.course_id) {
        navigation.navigate('CoursesTab', {
          courseId: quiz.course_id,
          quizId: quiz.id,
          isDetail: true,
        });
        return;
      }
      setActiveQuiz(quiz);
    },
    [navigation]
  );

  if (activeQuiz) {
    const st = activeQuiz.attempt_status || activeQuiz.status;
    const isReview = st === 'completed' || st === 'pending_grade';
    if (isReview) {
      return (
        <SafeAreaView style={styles.container} edges={['top']}>
          <AppHeader title="Quizzes" />
          <QuizReviewView
            quiz={activeQuiz}
            backLabel="Back to Quizzes"
            onBack={() => {
              setActiveQuiz(null);
              void fetchQuizzes(true);
            }}
          />
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <AppHeader title="Quizzes" />
        <QuizTakingScreen
          quiz={activeQuiz}
          backLabel="Back to Quizzes"
          onBack={() => {
            setActiveQuiz(null);
            void fetchQuizzes(true);
          }}
          onComplete={(_score, submittedAttemptId) => {
            void fetchQuizzes(true);
            if (submittedAttemptId) {
              setActiveQuiz((prev) =>
                prev
                  ? {
                      ...prev,
                      attempt_id: submittedAttemptId,
                      attempt_status: 'completed',
                      status: 'completed',
                    }
                  : null
              );
            }
          }}
        />
      </SafeAreaView>
    );
  }

  const columns: TableColumn<Quiz>[] = [
    {
      key: 'title',
      header: 'Title',
      width: 190,
      render: (q) => (
        <Text style={{ fontFamily: FONTS.semiBold, fontSize: 13, color: '#0F172A' }} numberOfLines={2}>
          {q.title}
        </Text>
      ),
    },
    {
      key: 'course',
      header: 'Course',
      width: 150,
      render: (q) => (
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#475569' }} numberOfLines={2}>
          {q.course}
        </Text>
      ),
    },
    {
      key: 'duration',
      header: 'Duration',
      width: 90,
      render: (q) => (
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#475569' }}>
          {formatQuizDuration(q)}
        </Text>
      ),
    },
    {
      key: 'questions',
      header: 'Questions',
      width: 85,
      render: (q) => (
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#475569' }}>
          {q.question_count ?? q.questions ?? 0}
        </Text>
      ),
    },
    {
      key: 'score',
      header: 'Score',
      width: 75,
      render: (q) =>
        q.attempt_score != null ? (
          <Text style={{ fontFamily: FONTS.bold, fontSize: 13, color: '#16A34A' }}>
            {q.attempt_score}
          </Text>
        ) : (
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#94A3B8' }}>-</Text>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      width: 120,
      render: (q) => {
        const st = q.attempt_status || (q.status !== 'not started' ? q.status : null);
        return (
          <Badge color={attemptBadgeColor(st)}>
            {attemptLabel(st)}
          </Badge>
        );
      },
    },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <AppHeader title="Quizzes" />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => fetchQuizzes(true)}
            colors={['#2563EB']}
            tintColor="#2563EB"
          />
        }
      >
        <View style={styles.headerBox}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.pageTitle}>Quizzes</Text>
            <Text style={styles.pageSubtitle}>All quizzes across your courses</Text>
          </View>
          <ViewToggle view={view} onChange={setView} />
        </View>

        {isLoading && !isRefreshing && quizzes.length === 0 ? (
          <CardSkeleton count={3} variant="assignment" />
        ) : isError && quizzes.length === 0 ? (
          <ErrorState
            title="Failed to Load Quizzes"
            subtitle={errorMessage || undefined}
            onRetry={() => fetchQuizzes(true)}
          />
        ) : quizzes.length === 0 ? (
          <EmptyState
            icon="help-circle-outline"
            message="No quizzes available."
          />
        ) : view === 'table' ? (
          <DataTable
            columns={columns}
            data={quizzes}
            onRowPress={handleOpenQuiz}
          />
        ) : (
          <View style={styles.cardList}>
            {quizzes.map((quiz) => {
              const st = quiz.attempt_status || (quiz.status !== 'not started' ? quiz.status : null);
              const canReview = st === 'completed' || st === 'pending_grade';
              return (
                <TouchableOpacity
                  key={quiz.id}
                  style={styles.quizCard}
                  onPress={() => handleOpenQuiz(quiz)}
                  activeOpacity={0.8}
                >
                  <View style={styles.quizCardInner}>
                    <View style={styles.quizCardMain}>
                      <Text style={styles.quizTitle} numberOfLines={2}>
                        {quiz.title}
                      </Text>
                      <Text style={styles.quizSubtitle} numberOfLines={2}>
                        {quiz.course} • {formatQuizDuration(quiz)} • {quiz.question_count ?? quiz.questions ?? 0} questions
                      </Text>
                    </View>
                    <View style={styles.quizCardRight}>
                      {quiz.attempt_score != null && (
                        <Text style={styles.quizScoreText}>{quiz.attempt_score}</Text>
                      )}
                      <Badge color={attemptBadgeColor(st)}>
                        {attemptLabel(st)}
                      </Badge>
                      {canReview && (
                        <Text style={styles.hasilLink}>Hasil</Text>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  headerBox: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 20,
  },
  headerTextWrap: {
    width: '100%',
  },
  pageTitle: {
    fontFamily: FONTS.title,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: 0,
  },
  pageSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#475569',
    marginTop: 4,
  },
  cardList: {
    gap: 12,
  },
  quizCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    ...SHADOWS.sm,
  },
  quizCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  quizCardMain: {
    flex: 1,
  },
  quizTitle: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
    lineHeight: 20,
    marginBottom: 4,
  },
  quizSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  quizCardRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8,
  },
  quizScoreText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: '#16A34A',
  },
  hasilLink: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#2563EB',
  },
});

export default QuizzesScreen;
