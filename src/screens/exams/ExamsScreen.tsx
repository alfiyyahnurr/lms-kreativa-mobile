import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { ExamItem } from '../../types';
import { api, getAuthEpoch } from '../../services/api';
import { storage } from '../../services/storage';
import AppHeader from '../../components/navigation/AppHeader';
import ErrorState from '../../components/feedback/ErrorState';
import OfflineBanner from '../../components/feedback/OfflineBanner';
import EmptyState from '../../components/feedback/EmptyState';
import { FONTS, SHADOWS, COLORS } from '../../constants/theme';
import Badge, { BadgeColor } from '../../components/common/Badge';
import ViewToggle from '../../components/common/ViewToggle';
import DataTable, { TableColumn } from '../../components/common/DataTable';
import { useViewPreference } from '../../hooks/useViewPreference';

function getTypeBadgeColor(examType?: string | null): BadgeColor {
  switch (examType) {
    case 'midterm':
      return 'purple';
    case 'final':
      return 'red';
    case 'practice_exam':
      return 'teal';
    default:
      return 'gray';
  }
}

function getStatusBadgeColor(attemptStatus?: string | null): BadgeColor {
  if (attemptStatus === 'completed') return 'green';
  if (attemptStatus) return 'blue';
  return 'orange';
}

function formatExamDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return String(dateStr);
  }
}

export const ExamsScreen: React.FC = () => {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isError, setIsError] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [view, setView] = useViewPreference('exams');
  const scrollRef = useRef<any>(null);
  const isFetchingRef = useRef<boolean>(false);

  // Instant SWR Cache-First Hydration
  useEffect(() => {
    let isMounted = true;
    async function hydrateCache() {
      try {
        const ownerKey = await storage.getCacheOwnerKey();
        if (!ownerKey) return;
        const cached = await storage.getCache<ExamItem[]>(`kreativa_cache_exams_${ownerKey}`);
        if (cached && Array.isArray(cached) && isMounted) {
          setExams(cached);
          setIsLoading(false);
        }
      } catch (e) {
        console.warn('[Exams Cache Hydration Warning]', e);
      }
    }
    hydrateCache();
    return () => {
      isMounted = false;
    };
  }, []);

  const fetchExams = useCallback(async (isRefresh = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    const reqEpoch = getAuthEpoch();

    try {
      if (isRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading((prev) => (exams.length === 0 ? true : prev));
      }
      setIsError(false);
      setErrorMessage(null);

      const data = await api.exams.list();
      if (getAuthEpoch() !== reqEpoch) return;
      setExams(data);

      void (async () => {
        try {
          if (getAuthEpoch() !== reqEpoch) return;
          const ownerKey = await storage.getCacheOwnerKey();
          if (ownerKey && getAuthEpoch() === reqEpoch) {
            await storage.setCache(`kreativa_cache_exams_${ownerKey}`, data);
          }
        } catch {
          // ignore cache write error
        }
      })();
    } catch (err: any) {
      if (getAuthEpoch() !== reqEpoch) return;
      console.warn('[Exams Fetch Error]', err?.message || err);
      setIsError(true);
      setErrorMessage(err?.message || 'Unable to sync exam schedule with server.');
    } finally {
      isFetchingRef.current = false;
      if (getAuthEpoch() === reqEpoch) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [exams.length]);

  useFocusEffect(
    useCallback(() => {
      fetchExams(false);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      return () => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      };
    }, [fetchExams])
  );

  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('tabPress', () => {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    });
    return unsubscribe;
  }, [navigation]);

  useEffect(() => {
    if (route.params?.resetKey) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [route.params?.resetKey]);

  const tableColumns: TableColumn<ExamItem>[] = [
    {
      key: 'title',
      header: 'Title',
      width: 180,
      render: (e) => (
        <Text style={{ fontFamily: FONTS.medium, fontSize: 13, color: '#0F172A' }} numberOfLines={2}>
          {e.title}
        </Text>
      ),
    },
    {
      key: 'course_name',
      header: 'Course',
      width: 160,
      render: (e) => (
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#475569' }} numberOfLines={2}>
          {e.course_name || '-'}
        </Text>
      ),
    },
    {
      key: 'exam_type',
      header: 'Type',
      width: 115,
      render: (e) =>
        e.exam_type ? (
          <Badge color={getTypeBadgeColor(e.exam_type)}>
            {String(e.exam_type).replace(/_/g, ' ')}
          </Badge>
        ) : (
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#94A3B8' }}>-</Text>
        ),
    },
    {
      key: 'scheduled_date',
      header: 'Date',
      width: 115,
      render: (e) => (
        <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#475569' }}>
          {formatExamDate(e.scheduled_date) || '-'}
        </Text>
      ),
    },
    {
      key: 'duration_minutes',
      header: 'Duration',
      width: 90,
      render: (e) => {
        const mins = e.duration_minutes ?? e.duration_mins;
        return (
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#475569' }}>
            {mins != null ? `${mins} min` : '-'}
          </Text>
        );
      },
    },
    {
      key: 'attempt_score',
      header: 'Score',
      width: 80,
      render: (e) =>
        e.attempt_score != null ? (
          <Text style={{ fontFamily: FONTS.bold, fontSize: 13, color: '#16A34A' }}>
            {String(e.attempt_score)}
          </Text>
        ) : (
          <Text style={{ fontFamily: FONTS.regular, fontSize: 13, color: '#94A3B8' }}>-</Text>
        ),
    },
    {
      key: 'attempt_status',
      header: 'Status',
      width: 110,
      render: (e) => (
        <Badge color={getStatusBadgeColor(e.attempt_status)}>
          {e.attempt_status || 'upcoming'}
        </Badge>
      ),
    },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <AppHeader showTitle={false} />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => fetchExams(true)}
            colors={['#4F089F']}
            tintColor="#4F089F"
          />
        }
      >
        {/* Header matching Web PageHeader */}
        <View style={styles.headerBox}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.pageTitle}>Exams</Text>
            <Text style={styles.pageSubtitle}>Upcoming and available exams</Text>
          </View>
          <ViewToggle view={view} onChange={setView} />
        </View>

        {isError && exams.length > 0 ? (
          <OfflineBanner onRetry={() => fetchExams(true)} />
        ) : null}

        {isLoading && exams.length === 0 ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color="#4F089F" />
          </View>
        ) : isError && exams.length === 0 ? (
          <ErrorState
            title="Failed to Load Exams"
            subtitle={errorMessage || 'Unable to sync exam schedule with server.'}
            onRetry={() => fetchExams(true)}
          />
        ) : exams.length === 0 ? (
          <EmptyState message="No exams scheduled." />
        ) : view === 'table' ? (
          <DataTable columns={tableColumns} data={exams} />
        ) : (
          <View style={styles.cardList}>
            {exams.map((exam) => {
              const formattedDate = formatExamDate(exam.scheduled_date);
              const durationMins = exam.duration_minutes ?? exam.duration_mins;
              const metaParts = [
                exam.course_name,
                formattedDate,
                durationMins != null ? `${durationMins} min` : null,
              ].filter(Boolean);

              return (
                <View key={String(exam.id)} style={styles.examCard}>
                  <View style={styles.examCardInner}>
                    <View style={styles.examCardMain}>
                      <View style={styles.examTitleRow}>
                        <Text style={styles.examTitle} numberOfLines={2}>
                          {exam.title}
                        </Text>
                        {exam.exam_type ? (
                          <Badge color={getTypeBadgeColor(exam.exam_type)}>
                            {String(exam.exam_type).replace(/_/g, ' ')}
                          </Badge>
                        ) : null}
                      </View>
                      <Text style={styles.examSubtitle} numberOfLines={2}>
                        {metaParts.join(' • ')}
                      </Text>
                    </View>
                    <View style={styles.examCardRight}>
                      {exam.attempt_score != null ? (
                        <Text style={styles.scoreText}>{String(exam.attempt_score)}</Text>
                      ) : null}
                      <Badge color={getStatusBadgeColor(exam.attempt_status)}>
                        {exam.attempt_status || 'upcoming'}
                      </Badge>
                    </View>
                  </View>
                </View>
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
    backgroundColor: COLORS.bgApp,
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
  pageTitle: {
    fontFamily: FONTS.title,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: 0,
  },
  pageSubtitle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#475569',
    marginTop: 4,
  },
  loadingWrap: {
    paddingVertical: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardList: {
    gap: 14,
  },
  examCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    ...SHADOWS.sm,
  },
  examCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  examCardMain: {
    flex: 1,
  },
  examTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  examTitle: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
  },
  examSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  examCardRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scoreText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: '#16A34A',
  },
});

export default ExamsScreen;
