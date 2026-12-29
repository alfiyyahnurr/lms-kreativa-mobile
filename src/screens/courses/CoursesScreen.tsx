import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Image,
  AppState,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookOpen } from 'lucide-react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Rect } from 'react-native-svg';
import { useStudentData } from '../../context/StudentDataContext';
import { Course, Quiz } from '../../types';
import { FONTS, SHADOWS } from '../../constants/theme';
import AppHeader from '../../components/navigation/AppHeader';
import CourseDetailView from './CourseDetailView';
import QuizReviewView from '../quizzes/QuizReviewView';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import OfflineBanner from '../../components/feedback/OfflineBanner';
import CardSkeleton from '../../components/feedback/CardSkeleton';
import ViewToggle from '../../components/common/ViewToggle';
import DataTable, { TableColumn } from '../../components/common/DataTable';
import { useViewPreference } from '../../hooks/useViewPreference';

interface SelfPacedCardProps {
  course: Course;
  onPress: () => void;
}

const SelfPacedCard: React.FC<SelfPacedCardProps> = ({ course, onPress }) => {
  const [isHovered, setIsHovered] = useState(false);
  const pct = Math.min(100, Math.max(0, Number(course.completion_pct) || 0));
  const initial = (course.name || course.subject_name || 'C').charAt(0).toUpperCase();

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.88}
      // @ts-ignore - web hover props
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={[styles.selfPacedCard, isHovered && styles.cardHovered]}
    >
      {/* Thumbnail Banner */}
      <View style={styles.thumbnailContainer}>
        {course.thumbnail_url ? (
          <Image
            source={{ uri: course.thumbnail_url }}
            style={styles.thumbnailImage}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.thumbnailFallback}>
            <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
              <Defs>
                <SvgLinearGradient id={`spGrad-${course.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor="#6366F1" />
                  <Stop offset="100%" stopColor="#2563EB" />
                </SvgLinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#spGrad-${course.id})`} />
            </Svg>
            <Text style={styles.thumbnailInitial}>{initial}</Text>
          </View>
        )}
        <View style={styles.selfPacedBadge}>
          <Text style={styles.selfPacedBadgeText}>Self-Paced</Text>
        </View>
      </View>

      {/* Card Body */}
      <View style={styles.selfPacedBody}>
        <Text style={styles.selfPacedTitle} numberOfLines={2}>
          {course.name || course.subject_name}
        </Text>
        <Text style={styles.teacherText} numberOfLines={1}>
          {course.teacher_name || course.teacher || 'No teacher assigned'}
        </Text>

        {/* Progress Bar */}
        <View style={styles.progressContainer}>
          <View style={styles.progressBarTrack}>
            <View style={[styles.progressBarFill, { width: `${pct}%` }]} />
          </View>
          <Text style={styles.progressText}>{pct}%</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

interface ClassCourseCardProps {
  course: Course;
  onPress: () => void;
}

const ClassCourseCard: React.FC<ClassCourseCardProps> = ({ course, onPress }) => {
  const [isHovered, setIsHovered] = useState(false);
  const sessionCount = Number(course.session_count ?? course.sessions ?? 0);
  const code = course.subject_code || course.code || 'CRS';
  const status = course.status || 'active';

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.88}
      // @ts-ignore - web hover props
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={[styles.classCard, isHovered && styles.cardHovered]}
    >
      {/* Top Badges Row */}
      <View style={styles.badgeRow}>
        <View style={styles.codeBadge}>
          <Text style={styles.codeBadgeText}>{code}</Text>
        </View>
        <View style={styles.statusPill}>
          <Text style={styles.statusPillText}>{status}</Text>
        </View>
      </View>

      {/* Course Title */}
      <Text style={styles.courseTitle} numberOfLines={2}>
        {course.name || course.subject_name}
      </Text>

      {/* Teacher Name */}
      <Text style={styles.teacherText} numberOfLines={1}>
        {course.teacher_name || course.teacher || 'No teacher assigned'}
      </Text>

      {/* Sessions Count */}
      <Text style={styles.sessionText}>
        {sessionCount} sessions
      </Text>
    </TouchableOpacity>
  );
};

export const CoursesScreen: React.FC = () => {
  const {
    courses,
    coursesAcademicYearId,
    studentProfile,
    dashboardData,
    isCoursesLoading,
    fetchCourses,
    isLoading,
    isRefreshing,
    isError,
    errorMessage,
    refreshAllData,
  } = useStudentData();

  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [pendingQuizId, setPendingQuizId] = useState<number | null>(null);
  const [pendingReviewQuiz, setPendingReviewQuiz] = useState<Quiz | null>(null);
  const [view, setView] = useViewPreference('courses');
  const [localRefreshing, setLocalRefreshing] = useState(false);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const scrollRef = useRef<any>(null);
  const isFetchingRef = useRef(false);
  const lastRefreshAtRef = useRef<number>(0);
  const appStateRef = useRef(AppState.currentState);

  // Focus effect: fetch fresh courses on focus and reset detail view on blur
  useFocusEffect(
    useCallback(() => {
      // If not navigating specifically to detail view, ensure root list is shown
      if (!route.params?.isDetail) {
        setSelectedCourse(null);
        setPendingQuizId(null);
        setPendingReviewQuiz(null);
      }
      scrollRef.current?.scrollTo({ y: 0, animated: false });

      if (!isFetchingRef.current) {
        isFetchingRef.current = true;
        lastRefreshAtRef.current = Date.now();
        fetchCourses()
          .catch(() => { })
          .finally(() => {
            isFetchingRef.current = false;
          });
      }

      return () => {
        isFetchingRef.current = false;
        setSelectedCourse(null);
        setPendingQuizId(null);
        setPendingReviewQuiz(null);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      };
    }, [fetchCourses, route.params?.isDetail])
  );

  // Auto-refresh courses when app returns to foreground (with 10s cooldown & mutex)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (
        (prevState === 'background' || prevState === 'inactive') &&
        nextState === 'active' &&
        !isFetchingRef.current &&
        Date.now() - lastRefreshAtRef.current > 10_000
      ) {
        isFetchingRef.current = true;
        lastRefreshAtRef.current = Date.now();
        fetchCourses(true)
          .catch(() => {})
          .finally(() => {
            isFetchingRef.current = false;
          });
      }
    });
    return () => sub.remove();
  }, [fetchCourses]);

  // Tab reset handler
  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('tabPress', () => {
      setSelectedCourse(null);
      setPendingQuizId(null);
      setPendingReviewQuiz(null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    });
    return unsubscribe;
  }, [navigation]);

  // Route reset param handler
  useEffect(() => {
    if (route.params?.resetKey) {
      setSelectedCourse(null);
      setPendingQuizId(null);
      setPendingReviewQuiz(null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [route.params?.resetKey]);

  // Deep-link from AssignmentDetailView ("Back to Course") or QuizzesScreen ("Hasil")
  useEffect(() => {
    if (route.params?.reviewQuiz) {
      setPendingReviewQuiz(route.params.reviewQuiz);
    }
    if (route.params?.courseId && courses.length > 0) {
      const found = courses.find((c) => Number(c.id) === Number(route.params.courseId));
      if (found) {
        setSelectedCourse(found);
        setPendingQuizId(route.params?.quizId ?? null);
        navigation.setParams({
          isDetail: true,
          courseId: undefined,
          quizId: undefined,
          reviewQuiz: undefined,
        });
      }
    }
  }, [route.params?.courseId, route.params?.quizId, route.params?.reviewQuiz, courses, navigation]);

  // Handle pull to refresh
  const handleRefresh = async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    lastRefreshAtRef.current = Date.now();
    setLocalRefreshing(true);
    try {
      await fetchCourses(true);
    } catch {
      // ignore
    } finally {
      isFetchingRef.current = false;
      setLocalRefreshing(false);
    }
  };

  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 16) + 110;

  const selfPacedCourses = courses.filter((c) => c.course_format === 'self_paced');
  const classCourses = courses.filter((c) => c.course_format !== 'self_paced');

  const courseColumns: TableColumn<Course>[] = [
    {
      key: 'code',
      header: 'Code',
      width: 85,
      render: (c) => {
        const isSelfPacedNoCode = c.course_format === 'self_paced' && !c.subject_code;
        return (
          <View style={[styles.codeBadge, isSelfPacedNoCode && styles.spCodeBadge]}>
            <Text style={[styles.codeBadgeText, isSelfPacedNoCode && styles.spCodeBadgeText]}>
              {c.subject_code || c.code || (c.course_format === 'self_paced' ? 'SP' : 'CRS')}
            </Text>
          </View>
        );
      },
    },
    {
      key: 'name',
      header: 'Course Name',
      width: 210,
      render: (c) => (
        <View style={styles.tableNameWrap}>
          <Text style={styles.tablePrimaryText} numberOfLines={2}>
            {c.name || c.subject_name}
          </Text>
          {c.course_format === 'self_paced' && (
            <View style={styles.tableSelfPacedPill}>
              <Text style={styles.tableSelfPacedPillText}>Self-Paced</Text>
            </View>
          )}
        </View>
      ),
    },
    {
      key: 'teacher',
      header: 'Teacher',
      width: 150,
      render: (c) => (
        <Text style={styles.tableSecondaryText} numberOfLines={1}>
          {c.teacher_name || c.teacher || 'No teacher assigned'}
        </Text>
      ),
    },
    {
      key: 'progress',
      header: 'Progress',
      width: 130,
      render: (c) => {
        if (c.course_format === 'self_paced') {
          const pct = Math.min(100, Math.max(0, Math.round(Number(c.completion_pct) || 0)));
          return (
            <View style={styles.tableProgressRow}>
              <View style={styles.tableProgressTrack}>
                <View style={[styles.tableProgressFill, { width: `${pct}%` }]} />
              </View>
              <Text style={styles.tableSecondaryText}>{pct}%</Text>
            </View>
          );
        }
        return (
          <Text style={styles.tableSecondaryText}>
            {Number(c.session_count ?? c.sessions ?? 0)} sessions
          </Text>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: 90,
      render: (c) => (
        <View style={styles.statusPill}>
          <Text style={styles.statusPillText}>{c.status || 'active'}</Text>
        </View>
      ),
    },
  ];

  const rawYearName =
    studentProfile?.academicYearName ||
    dashboardData?.studentProfile?.academicYearName ||
    null;
  const academicYearLabel = rawYearName
    ? rawYearName.toLowerCase().startsWith('academic year')
      ? rawYearName
      : `Academic Year ${rawYearName}`
    : coursesAcademicYearId != null
      ? `Academic Year ${coursesAcademicYearId}`
      : 'Academic Year';

  const activeReviewQuiz = pendingReviewQuiz ?? route.params?.reviewQuiz ?? null;
  const resolvedCourse =
    selectedCourse ??
    (route.params?.courseId && courses.length > 0
      ? courses.find((c) => Number(c.id) === Number(route.params.courseId)) ?? null
      : null);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <AppHeader title="My Courses" />

      {resolvedCourse ? (
        <CourseDetailView
          course={resolvedCourse}
          initialQuizId={pendingQuizId ?? route.params?.quizId ?? null}
          initialQuiz={activeReviewQuiz}
          onConsumeInitialQuiz={() => {
            setPendingQuizId(null);
            setPendingReviewQuiz(null);
          }}
          onBack={() => {
            setSelectedCourse(null);
            setPendingQuizId(null);
            setPendingReviewQuiz(null);
            scrollRef.current?.scrollTo({ y: 0, animated: false });
          }}
        />
      ) : activeReviewQuiz ? (
        <QuizReviewView
          quiz={activeReviewQuiz}
          backLabel="Back to Course"
          onBack={() => {
            setPendingReviewQuiz(null);
            setPendingQuizId(null);
            navigation.setParams({
              isDetail: undefined,
              courseId: undefined,
              quizId: undefined,
              reviewQuiz: undefined,
            });
            scrollRef.current?.scrollTo({ y: 0, animated: false });
          }}
        />
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl
              refreshing={localRefreshing || isRefreshing}
              onRefresh={handleRefresh}
              colors={['#2563EB']}
              tintColor="#2563EB"
            />
          }
        >
          {/* Header Title */}
          <View style={styles.headerBox}>
            <View style={styles.headerTextWrap}>
              <Text style={styles.pageTitle}>My Courses</Text>
              <Text style={styles.pageSubtitle}>{academicYearLabel}</Text>
            </View>
            <ViewToggle view={view} onChange={setView} />
          </View>

          {/* Offline Banner when cached data is visible */}
          {isError && courses.length > 0 ? (
            <OfflineBanner onRetry={() => fetchCourses(true)} />
          ) : null}

          {/* Data State Guards */}
          {isCoursesLoading && courses.length === 0 ? (
            <CardSkeleton count={3} variant="course" />
          ) : isError && courses.length === 0 ? (
            <ErrorState
              title="Failed to Load Courses"
              subtitle={errorMessage || undefined}
              onRetry={() => fetchCourses(true)}
            />
          ) : courses.length === 0 ? (
            <EmptyState message="No courses enrolled yet." />
          ) : view === 'table' ? (
            <DataTable
              columns={courseColumns}
              data={courses}
              onRowPress={(c) => setSelectedCourse(c)}
            />
          ) : (
            <View style={styles.contentSections}>
              {/* 1. Self-Paced Courses Section */}
              {selfPacedCourses.length > 0 && (
                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionTitle}>SELF-PACED COURSES</Text>
                  <View style={styles.cardList}>
                    {selfPacedCourses.map((c) => (
                      <SelfPacedCard
                        key={c.id}
                        course={c}
                        onPress={() => setSelectedCourse(c)}
                      />
                    ))}
                  </View>
                </View>
              )}

              {/* 2. Class-Based Courses Section */}
              {classCourses.length > 0 && (
                <View style={styles.sectionBlock}>
                  {selfPacedCourses.length > 0 && (
                    <Text style={styles.sectionTitle}>CLASS-BASED COURSES</Text>
                  )}
                  <View style={styles.cardList}>
                    {classCourses.map((c) => (
                      <ClassCourseCard
                        key={c.id}
                        course={c}
                        onPress={() => setSelectedCourse(c)}
                      />
                    ))}
                  </View>
                </View>
              )}
            </View>
          )}
        </ScrollView>
      )}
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
    paddingBottom: 108,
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
  tablePrimaryText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0F172A',
  },
  tableSecondaryText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#475569',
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
  contentSections: {
    gap: 24,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  cardList: {
    gap: 16,
  },
  selfPacedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 4,
    borderLeftColor: '#2563EB',
    padding: 16,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  thumbnailContainer: {
    width: '100%',
    height: 144,
    backgroundColor: '#4F46E5',
    borderRadius: 6,
    position: 'relative',
    overflow: 'hidden',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  thumbnailFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailInitial: {
    fontFamily: FONTS.bold,
    fontSize: 36,
    fontWeight: '700',
    color: '#FFFFFF',
    opacity: 0.3,
  },
  selfPacedBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#E0E7FF',
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  selfPacedBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    fontWeight: '600',
    color: '#4338CA',
  },
  selfPacedBody: {
    paddingTop: 14,
  },
  selfPacedTitle: {
    fontFamily: FONTS.titleSemiBold,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 20,
    marginBottom: 4,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  progressBarTrack: {
    flex: 1,
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 9999,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#6366F1',
    borderRadius: 9999,
  },
  progressText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
    color: '#4F46E5',
    minWidth: 36,
    textAlign: 'right',
  },
  classCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 4,
    borderLeftColor: '#2563EB',
    padding: 20,
    ...SHADOWS.sm,
  },
  cardHovered: {
    transform: [{ translateY: -2 }],
    borderTopColor: '#BFDBFE',
    borderRightColor: '#BFDBFE',
    borderBottomColor: '#BFDBFE',
    borderLeftColor: '#1D4ED8',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 3,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  codeBadge: {
    backgroundColor: '#DBEAFE',
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  codeBadgeText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    fontWeight: '500',
    color: '#1E40AF',
  },
  spCodeBadge: {
    backgroundColor: '#F3E8FF',
  },
  spCodeBadgeText: {
    color: '#6B21A8',
  },
  tableNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  tableSelfPacedPill: {
    backgroundColor: '#EEF2FF',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  tableSelfPacedPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10.5,
    fontWeight: '600',
    color: '#4338CA',
  },
  tableProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tableProgressTrack: {
    width: 56,
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 999,
    overflow: 'hidden',
  },
  tableProgressFill: {
    height: '100%',
    backgroundColor: '#2563EB',
    borderRadius: 999,
  },
  statusPill: {
    backgroundColor: '#DCFCE7',
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  statusPillText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    fontWeight: '500',
    color: '#166534',
  },
  courseTitle: {
    fontFamily: FONTS.titleSemiBold,
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 22,
    marginBottom: 4,
  },
  teacherText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#475569',
    marginBottom: 12,
  },
  sessionText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#94A3B8',
  },
});

export default CoursesScreen;
