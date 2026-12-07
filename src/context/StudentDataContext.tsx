import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  StudentProfile,
  LeaderboardStudent,
  LeaderboardHouse,
  HabitGroup,
  ToastNotification,
  PointHistoryItem,
  Course,
  Assignment,
  Quiz,
  ExamItem,
  SubjectGrade,
  WeeklyPlanSession,
  LiteracyEntry,
  LiteracyProgressStats,
  Announcement,
  DashboardData,
} from '../types';

import {
  EXAMS_DATA,
  GRADES_DATA,
} from '../data/mockData';
import { api, getAuthEpoch } from '../services/api';
import storage from '../services/storage';

const EMPTY_STUDENT_PROFILE: StudentProfile = {
  userId: 0,
  studentId: 0,
  studentCode: null,
  schoolId: 0,
  fullName: '',
  email: '',
  role: 'student',
  schoolName: '',
  schoolLevel: '',
  classId: 0,
  className: null,
  academicYearName: null,
  house: null,
  points: 0,
  disciplinePts: 0,
  literacyPts: 0,
  habitsPts: 0,
};

// Helper to format consistent date key: YYYY-MM-DD
export const formatDateKey = (year: number, month: number, day: number): string => {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

// Initial habits map per date (empty clean state, populated 100% from live backend API)
const generateInitialHabitsByDate = (_todayKey: string): Record<string, HabitGroup[]> => {
  return {};
};

const INITIAL_AWARDED_DATES: string[] = [];
const INITIAL_HABIT_PTS = 0;
const INITIAL_POINTS_HISTORY: PointHistoryItem[] = [];

interface StudentDataContextType {
  // Profile & Points
  studentProfile: StudentProfile;
  setStudentProfile: (profile: StudentProfile | ((prev: StudentProfile) => StudentProfile)) => void;
  fetchProfile: () => Promise<Partial<StudentProfile> | null>;
  pointsHistory: PointHistoryItem[];
  addHabitPoints: (dateKey: string) => void;
  revokeHabitPoints: (dateKey: string) => void;

  // Leaderboard
  classHabitsLeaderboard: LeaderboardStudent[];
  classLeaderboard: LeaderboardStudent[];
  houseLeaderboard: LeaderboardHouse[];
  jenjangLeaderboard: LeaderboardStudent[];

  // Habits State
  habitsByDate: Record<string, HabitGroup[]>;
  toggleHabit: (dateKey: string, groupId: string, itemId: string) => void;
  isDateSubmitted: (dateKey: string) => boolean;
  fetchHabitsMonth: (yearMonth: string) => Promise<any>;
  fetchClassLeaderboard: () => Promise<any>;
  fetchLiteracyLogs: () => Promise<LiteracyEntry[]>;
  fetchLiteracyStats: () => Promise<LiteracyProgressStats | null>;

  // Toast Notifications
  toastList: ToastNotification[];
  showToast: (message: string, typeOrPoints?: 'success' | 'error' | 'points' | number, points?: number) => void;
  dismissToast: (id: string) => void;

  // Courses & Academic Data (API-ready getters)
  courses: Course[];
  coursesAcademicYearId: number | null;
  isCoursesLoading: boolean;
  fetchCourses: (isRefresh?: boolean) => Promise<Course[]>;
  assignments: Assignment[];
  quizzes: Quiz[];
  exams: ExamItem[];
  grades: SubjectGrade[];
  announcements: Announcement[];
  fetchAnnouncements: (isRefresh?: boolean) => Promise<Announcement[]>;
  literacyEntries: LiteracyEntry[];
  addLiteracyEntry: (entry: LiteracyEntry, pointsAwarded?: number) => void;
  updateLiteracyEntry: (id: string | number, updated: Partial<LiteracyEntry>) => void;
  deleteLiteracyEntry: (id: string | number) => void;
  loadSampleLiteracyEntry: () => void;
  loadAllMockLiteracyEntries: () => void;
  clearLiteracyEntries: () => void;
  getSessions: (courseId: number, courseName: string, total: number) => any;
  getSessionDetail: (session: any, course?: Course) => any;
  getWeeklyPlan: (weekStart: string) => WeeklyPlanSession[];
  // Dashboard Live API Data
  dashboardData: DashboardData | null;
  isDashboardLoading: boolean;
  fetchDashboardData: () => Promise<DashboardData | null>;
  // Async status & Refresh
  isLoading: boolean;
  isRefreshing: boolean;
  isError: boolean;
  errorMessage: string | null;
  refreshAllData: () => Promise<void>;
  setIsError: (val: boolean) => void;
}

const StudentDataContext = createContext<StudentDataContextType | undefined>(undefined);

export const StudentDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const now = useMemo(() => new Date(), []);
  const REAL_TODAY_YEAR = now.getFullYear();
  const REAL_TODAY_MONTH = now.getMonth();
  const REAL_TODAY_DATE = now.getDate();
  const todayKey = useMemo(
    () => formatDateKey(REAL_TODAY_YEAR, REAL_TODAY_MONTH, REAL_TODAY_DATE),
    [REAL_TODAY_YEAR, REAL_TODAY_MONTH, REAL_TODAY_DATE]
  );

  // Async Loading & Error States
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isError, setIsError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Live Dashboard Data State
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const isDashboardFetchingRef = useRef(false);
  const dashboardDataRef = useRef<DashboardData | null>(null);
  dashboardDataRef.current = dashboardData;

  const fetchDashboardData = useCallback(async (): Promise<DashboardData | null> => {
    if (isDashboardFetchingRef.current) return dashboardDataRef.current;
    isDashboardFetchingRef.current = true;
    const reqEpoch = getAuthEpoch();
    setIsDashboardLoading(true);
    try {
      const data = await api.dashboard.getDashboard();
      if (getAuthEpoch() !== reqEpoch) return null;
      if (data) {
        setDashboardData(data);
        if (data.points) {
          setStudentProfile((prev) => ({
            ...prev,
            points: data.points?.total ?? prev.points,
            disciplinePts: data.points?.discipline ?? prev.disciplinePts,
            literacyPts: data.points?.literacy ?? prev.literacyPts,
            habitsPts: data.points?.habits ?? prev.habitsPts,
            house: data.points?.houseName ?? prev.house,
          }));
        }

        // Persist dashboard snapshot to local cache in background
        void (async () => {
          try {
            if (getAuthEpoch() !== reqEpoch) return;
            const ownerKey = await storage.getCacheOwnerKey();
            if (!ownerKey || getAuthEpoch() !== reqEpoch) return;
            await storage.setCache(`kreativa_cache_dashboard_${ownerKey}`, data);
          } catch {
            // ignore cache write errors
          }
        })();

        return data;
      }
    } catch (err: any) {
      console.warn('[Dashboard Fetch Warning]', err?.message || err);
    } finally {
      isDashboardFetchingRef.current = false;
      if (getAuthEpoch() === reqEpoch) {
        setIsDashboardLoading(false);
      }
    }
    return null;
  }, []);

  // Live Courses State & Mutex Lock
  const [courses, setCourses] = useState<Course[]>([]);
  const [coursesAcademicYearId, setCoursesAcademicYearId] = useState<number | null>(null);
  const [isCoursesLoading, setIsCoursesLoading] = useState<boolean>(false);
  const coursesRef = useRef<Course[]>([]);
  coursesRef.current = courses;
  const isCoursesFetchingRef = useRef<boolean>(false);

  const fetchCourses = useCallback(async (isRefresh = false): Promise<Course[]> => {
    if (isCoursesFetchingRef.current) return coursesRef.current;
    isCoursesFetchingRef.current = true;
    const reqEpoch = getAuthEpoch();
    if (!isRefresh && coursesRef.current.length === 0) {
      setIsCoursesLoading(true);
    }
    try {
      const { academicYearId, courses: liveCourses } = await api.courses.listWithMeta();
      if (getAuthEpoch() !== reqEpoch) return [];
      if (academicYearId != null) {
        setCoursesAcademicYearId(academicYearId);
      }
      if (Array.isArray(liveCourses)) {
        setCourses(liveCourses);
        coursesRef.current = liveCourses;
        try {
          const ownerKey = await storage.getCacheOwnerKey();
          if (ownerKey && getAuthEpoch() === reqEpoch) {
            await storage.setCache(`kreativa_cache_courses_${ownerKey}`, liveCourses);
            if (academicYearId != null) {
              await storage.setCache(`kreativa_cache_courses_year_${ownerKey}`, academicYearId);
            }
          }
        } catch {
          // ignore cache write errors
        }
        return liveCourses;
      }
    } catch (err: any) {
      console.warn('[Courses Fetch Warning]', err?.message || err);
    } finally {
      isCoursesFetchingRef.current = false;
      if (getAuthEpoch() === reqEpoch) {
        setIsCoursesLoading(false);
      }
    }
    return coursesRef.current;
  }, []);

  // Announcements State (100% Live Backend)
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const announcementsRef = useRef<Announcement[]>([]);
  announcementsRef.current = announcements;
  const isAnnouncementsFetchingRef = useRef(false);

  const fetchAnnouncements = useCallback(async (isRefresh = false): Promise<Announcement[]> => {
    if (isAnnouncementsFetchingRef.current) return announcementsRef.current;
    isAnnouncementsFetchingRef.current = true;
    try {
      const liveList = await api.announcements.list();
      if (Array.isArray(liveList)) {
        setAnnouncements(liveList);
        announcementsRef.current = liveList;
        return liveList;
      }
    } catch (err: any) {
      console.warn('[Announcements Fetch Warning]', err?.message || err);
    } finally {
      isAnnouncementsFetchingRef.current = false;
    }
    return announcementsRef.current;
  }, []);

  const isRefreshingAllRef = useRef(false);
  const refreshAllData = useCallback(async () => {
    if (isRefreshingAllRef.current) return;
    isRefreshingAllRef.current = true;
    setIsRefreshing(true);
    setIsError(false);
    setErrorMessage(null);
    try {
      // Sync dashboard data from live backend API
      await fetchDashboardData();

      // Sync student profile from live backend API
      await fetchProfile();

      // Sync announcements from live backend API
      try {
        await fetchAnnouncements(true);
      } catch (e) {
        // ignore
      }

      // Sync literacy logs from live backend API
      try {
        const liveLogs = await api.literacy.list();
        setLiteracyEntries(liveLogs);
      } catch (e) {
        // ignore
      }

      // Sync courses from live backend API
      try {
        await fetchCourses(true);
      } catch (e) {
        // ignore
      }
    } catch (err: any) {
      setIsError(true);
      setErrorMessage(err?.message || 'Failed to refresh data. Please try again.');
    } finally {
      isRefreshingAllRef.current = false;
      setIsRefreshing(false);
    }
  }, [fetchDashboardData, fetchCourses, fetchAnnouncements]);

  // 1. Habits Per Date State (anchored to static October historical data, with today empty)
  const [habitsByDate, setHabitsByDate] = useState<Record<string, HabitGroup[]>>(() =>
    generateInitialHabitsByDate(todayKey)
  );

  // Track dates that have already been awarded points for Full Day (initially only Oct 14)
  const [awardedDates, setAwardedDates] = useState<string[]>(INITIAL_AWARDED_DATES);

  // Dynamic points history list (starts with static historical logs from Oct 13, 14, 15)
  const [pointsHistory, setPointsHistory] = useState<PointHistoryItem[]>(INITIAL_POINTS_HISTORY);

  // Live Profile Fetcher with Mutex Lock (Single Source of Truth for Sidebar & ProfileScreen)
  const isProfileFetchingRef = useRef<boolean>(false);
  const fetchProfile = useCallback(async (): Promise<Partial<StudentProfile> | null> => {
    if (isProfileFetchingRef.current) return null;
    isProfileFetchingRef.current = true;
    const reqEpoch = getAuthEpoch();
    try {
      const liveProfile = await api.profile.getProfile();
      if (getAuthEpoch() !== reqEpoch) return null;
      if (liveProfile && liveProfile.fullName) {
        setStudentProfile((prev) => {
          const merged = { ...prev, ...liveProfile };
          void (async () => {
            try {
              if (getAuthEpoch() !== reqEpoch) return;
              const ownerKey = await storage.getCacheOwnerKey(merged);
              if (ownerKey && getAuthEpoch() === reqEpoch) {
                await storage.setCache(`kreativa_cache_profile_${ownerKey}`, liveProfile);
              }
              if (getAuthEpoch() === reqEpoch) {
                await storage.setStudentSession(merged);
              }
            } catch {
              // ignore cache/session write error
            }
          })();
          return merged;
        });
        return liveProfile;
      }
    } catch (err: any) {
      console.warn('[Profile Fetch Warning]', err?.message || err);
    } finally {
      isProfileFetchingRef.current = false;
    }
    return null;
  }, []);

  // Student Profile State (clean empty skeleton until session/API hydrates)
  const [studentProfile, setStudentProfile] = useState<StudentProfile>(EMPTY_STUDENT_PROFILE);

  // Restore saved student profile from persistent storage on provider mount
  useEffect(() => {
    let isMounted = true;
    const mountEpoch = getAuthEpoch();
    storage
      .getStudentSession()
      .then(async (saved) => {
        if (!isMounted || getAuthEpoch() !== mountEpoch) return;
        if (saved) {
          setStudentProfile((prev) => ({
            ...prev,
            ...saved,
            userId: saved.userId ?? prev.userId,
            studentId: saved.studentId ?? prev.studentId,
            schoolId: saved.schoolId ?? prev.schoolId,
            fullName: saved.fullName ?? prev.fullName,
            email: saved.email ?? prev.email,
            className: saved.className ?? prev.className,
            schoolName: saved.schoolName ?? prev.schoolName,
            house: saved.house ?? prev.house,
            academicYearName: saved.academicYearName ?? prev.academicYearName,
          }));

          // SWR: Instant Profile, Dashboard & Literacy Cache Hydration (<0.05s startup)
          try {
            const ownerKey = await storage.getCacheOwnerKey(saved);
            if (ownerKey && isMounted && getAuthEpoch() === mountEpoch) {
              const cachedProfile = await storage.getCache<Partial<StudentProfile>>(
                `kreativa_cache_profile_${ownerKey}`
              );
              if (cachedProfile && cachedProfile.fullName && isMounted && getAuthEpoch() === mountEpoch) {
                setStudentProfile((prev) => ({ ...prev, ...cachedProfile }));
              }
              const cachedDashboard = await storage.getCache<DashboardData>(`kreativa_cache_dashboard_${ownerKey}`);
              if (cachedDashboard && isMounted && getAuthEpoch() === mountEpoch) {
                setDashboardData(cachedDashboard);
                setIsDashboardLoading(false);
              }
              const cachedLit = await storage.getCache<any>(`kreativa_cache_literacy_${ownerKey}`);
              if (cachedLit && Array.isArray(cachedLit.entries) && cachedLit.entries.length > 0 && isMounted && getAuthEpoch() === mountEpoch) {
                setLiteracyEntries(cachedLit.entries);
              }
              const cachedCourses = await storage.getCache<Course[]>(`kreativa_cache_courses_${ownerKey}`);
              if (cachedCourses && Array.isArray(cachedCourses) && cachedCourses.length > 0 && isMounted && getAuthEpoch() === mountEpoch) {
                setCourses(cachedCourses);
                coursesRef.current = cachedCourses;
              }
              const cachedCoursesYear = await storage.getCache<number>(`kreativa_cache_courses_year_${ownerKey}`);
              if (cachedCoursesYear != null && isMounted && getAuthEpoch() === mountEpoch) {
                setCoursesAcademicYearId(cachedCoursesYear);
              }
            }
          } catch {
            // ignore
          }

          // Background live sync from GET /api/profile so Sidebar immediately reflects DB
          if (isMounted && getAuthEpoch() === mountEpoch) {
            void fetchProfile();
          }
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [fetchProfile]);

  // Fetch live habit records for a specific yearMonth from backend API
  const fetchHabitsMonth = useCallback(async (yearMonth: string) => {
    try {
      const res = await api.habits.getMonth(yearMonth);
      if (res && Array.isArray(res.days)) {
        const defaultGroupsFromRes: HabitGroup[] = Array.isArray(res.categories)
          ? res.categories.map((c: any) => ({
              id: c.id,
              title: c.label || c.name || c.id,
              items: (c.items || []).map((text: string, idx: number) => ({
                id: `${c.id}_${idx}`,
                text,
                checked: false,
              })),
            }))
          : [];

        setHabitsByDate((prev) => {
          const next = { ...prev };
          res.days.forEach((dayRecord: any) => {
            if (!dayRecord.record_date || !Array.isArray(dayRecord.items)) return;
            const dateStr = dayRecord.record_date;
            const baseGroups =
              next[dateStr] ||
              defaultGroupsFromRes.map((g) => ({
                ...g,
                items: g.items.map((i) => ({ ...i, checked: false })),
              }));

            const updated = baseGroups.map((g) => {
              const mappedId =
                g.id === 'rise-early' ? 'wake' :
                g.id === 'eat-well' ? 'eat' :
                g.id === 'love-learning' ? 'learn' :
                g.id === 'sleep-early' ? 'sleep' : g.id;

              return {
                ...g,
                items: g.items.map((i) => {
                  const match = dayRecord.items.find(
                    (it: any) =>
                      (it.category_id === mappedId || it.category_id === g.id) &&
                      it.item_label === i.text
                  );
                  return match ? { ...i, checked: Boolean(match.is_checked) } : i;
                }),
              };
            });
            next[dateStr] = updated;
          });
          return next;
        });
        return res;
      }
    } catch (err) {
      console.warn('[Fetch Habits Month Error]', err);
    }
    return null;
  }, []);

  // Dynamic Literacy Entries State (populated live from API)
  const [literacyEntries, setLiteracyEntries] = useState<LiteracyEntry[]>([]);
  const isLiteracyLogsFetchingRef = useRef(false);
  const literacyEntriesRef = useRef<LiteracyEntry[]>([]);
  literacyEntriesRef.current = literacyEntries;
  const isLiteracyStatsFetchingRef = useRef(false);

  // Fetch live student literacy logs directly from backend API
  const fetchLiteracyLogs = useCallback(async () => {
    if (isLiteracyLogsFetchingRef.current) return literacyEntriesRef.current;
    isLiteracyLogsFetchingRef.current = true;
    const reqEpoch = getAuthEpoch();
    try {
      const logs = await api.literacy.list();
      if (getAuthEpoch() !== reqEpoch) return [];
      setLiteracyEntries(logs);

      // Persist snapshot to local cache
      void (async () => {
        try {
          if (getAuthEpoch() !== reqEpoch) return;
          const ownerKey = await storage.getCacheOwnerKey();
          if (!ownerKey || getAuthEpoch() !== reqEpoch) return;
          const cached = await storage.getCache<any>(`kreativa_cache_literacy_${ownerKey}`);
          await storage.setCache(`kreativa_cache_literacy_${ownerKey}`, {
            entries: logs,
            stats: cached?.stats || null,
          });
        } catch {
          // ignore cache write errors
        }
      })();

      return logs;
    } catch (err) {
      console.warn('[Fetch Literacy Logs Error]', err);
    } finally {
      isLiteracyLogsFetchingRef.current = false;
    }
    return [];
  }, []);

  // Fetch live student literacy statistics directly from backend API
  const fetchLiteracyStats = useCallback(async () => {
    if (isLiteracyStatsFetchingRef.current) return null;
    isLiteracyStatsFetchingRef.current = true;
    const reqEpoch = getAuthEpoch();
    try {
      const stats = await api.literacy.getStats();
      if (getAuthEpoch() !== reqEpoch) return null;

      // Persist snapshot to local cache
      void (async () => {
        try {
          if (getAuthEpoch() !== reqEpoch) return;
          const ownerKey = await storage.getCacheOwnerKey();
          if (!ownerKey || getAuthEpoch() !== reqEpoch) return;
          const cached = await storage.getCache<any>(`kreativa_cache_literacy_${ownerKey}`);
          await storage.setCache(`kreativa_cache_literacy_${ownerKey}`, {
            entries: cached?.entries || [],
            stats,
          });
        } catch {
          // ignore cache write errors
        }
      })();

      return stats;
    } catch (err) {
      console.warn('[Fetch Literacy Stats Error]', err);
    } finally {
      isLiteracyStatsFetchingRef.current = false;
    }
    return null;
  }, []);

  // Fetch live class habits leaderboard directly from backend API
  const fetchClassLeaderboard = useCallback(async () => {
    try {
      const data = await api.leaderboard.getClass();
      if (data && Array.isArray(data.rows)) {
        const myId = Number(data.myStudentId) || studentProfile.studentId;
        const mapped: LeaderboardStudent[] = data.rows.map((row: any, idx: number) => ({
          id: String(row.student_id),
          name: row.full_name,
          points: Number(row.total_points) || 0,
          habitsPts: Number(row.habits_pts) || 0,
          literacyPts: Number(row.literacy_pts) || 0,
          disciplinePts: Number(row.discipline_pts) || 0,
          house: row.house,
          rank: idx + 1,
          isCurrent: myId ? row.student_id === myId : false,
        }));

        const habitsSorted = [...mapped]
          .sort((a, b) => (b.habitsPts || 0) - (a.habitsPts || 0))
          .map((s, idx) => ({ ...s, rank: idx + 1 }));

        setClassHabitsLeaderboard(habitsSorted);
        setClassLeaderboard(mapped);

        // Sync current user's habitsPts from live API into studentProfile
        const myRow = mapped.find((s) => s.isCurrent);
        if (myRow) {
          setStudentProfile((prev) => ({
            ...prev,
            habitsPts: myRow.habitsPts ?? prev.habitsPts,
          }));
        }

        return data;
      }
    } catch (err) {
      console.warn('[Fetch Class Leaderboard Error]', err);
    }
    return null;
  }, [studentProfile.studentId]);

  // House Leaderboard State (Clean empty state, fetched live from API)
  const [houseLeaderboard, setHouseLeaderboard] = useState<LeaderboardHouse[]>([]);

  // Class Habits Leaderboard (Ranked SOLELY by habitsPts - populated live from API)
  const [classHabitsLeaderboard, setClassHabitsLeaderboard] = useState<LeaderboardStudent[]>([]);

  // Class Full Leaderboard (Ranked by TOTAL points D+L+H for Leaderboard screen tab 3)
  const [classLeaderboard, setClassLeaderboard] = useState<LeaderboardStudent[]>([]);

  // Jenjang Full Leaderboard (Ranked by TOTAL points D+L+H for Leaderboard screen tab 2)
  const [jenjangLeaderboard, setJenjangLeaderboard] = useState<LeaderboardStudent[]>([]);

  // Toast Notifications State
  const [toastList, setToastList] = useState<ToastNotification[]>([]);

  const showToast = useCallback((message: string, typeOrPoints?: 'success' | 'error' | 'points' | number, points?: number) => {
    let toastType: 'success' | 'points' | 'info' | 'error' = 'points';
    const pts = typeof typeOrPoints === 'number' ? typeOrPoints : (points || 2);
    if (typeof typeOrPoints === 'string') {
      toastType = typeOrPoints;
    }
    const newToast: ToastNotification = {
      id: 'toast_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      type: toastType,
      points: pts,
      message,
      duration: 4000,
    };
    setToastList([newToast]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToastList((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Helper: check if a date has any checked habits
  const isDateSubmitted = (dKey: string): boolean => {
    const groups = habitsByDate[dKey];
    if (!groups) return false;
    return groups.some((g) => g.items.some((i) => i.checked));
  };

  // Award +2 points when user completes Full Day on dateKey
  const addHabitPoints = (dateKey: string) => {
    if (awardedDates.includes(dateKey)) return;

    setAwardedDates((prev) => [...prev, dateKey]);

    // Format date for history (e.g. October 22, 2026)
    const parts = dateKey.split('-');
    const monthIdx = parseInt(parts[1], 10) - 1;
    const monthName = MONTH_NAMES[monthIdx] || 'October';
    const day = parseInt(parts[2], 10);
    const dateFormatted = `${monthName} ${day}, ${parts[0]}`;

    // 1. Update pointsHistory
    setPointsHistory((prev) => [
      {
        id: `pt_${dateKey}`,
        title: 'Habit full day (≥5 categories checked)',
        date: dateFormatted,
        points: 2,
      },
      ...prev.filter((p) => p.id !== `pt_${dateKey}`),
    ]);

    // 2. Update Student Profile
    setStudentProfile((prev) => {
      const newHabitsPts = prev.habitsPts + 2;
      const newTotal = prev.points + 2;
      return {
        ...prev,
        habitsPts: newHabitsPts,
        points: newTotal,
      };
    });

    // 3. Update Class Habits Leaderboard (re-sort by habitsPts only)
    setClassHabitsLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newH = (student.habitsPts || 0) + 2;
          return { ...student, habitsPts: newH, points: newH };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => (b.habitsPts || 0) - (a.habitsPts || 0))
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });

    // 4. Update Class Full Leaderboard (Fatih (you) total points + 2 & habitsPts + 2 & re-sort)
    setClassLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newH = (student.habitsPts || 0) + 2;
          const newTotal = student.points + 2;
          return { ...student, habitsPts: newH, points: newTotal };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => b.points - a.points)
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });

    // 5. Update Jenjang Full Leaderboard (Fatih (you) total points + 2 & habitsPts + 2 & re-sort)
    setJenjangLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newH = (student.habitsPts || 0) + 2;
          const newTotal = student.points + 2;
          return { ...student, habitsPts: newH, points: newTotal };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => b.points - a.points)
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });

    // 6. Trigger Toast Notification (concise 1-2 words)
    showToast('+2 pts · Full day', 2);
  };

  // Revoke points if user unchecks items below 5 categories
  const revokeHabitPoints = (dateKey: string) => {
    if (!awardedDates.includes(dateKey)) return;

    setAwardedDates((prev) => prev.filter((d) => d !== dateKey));

    // Remove from pointsHistory
    setPointsHistory((prev) => prev.filter((p) => p.id !== `pt_${dateKey}`));

    setStudentProfile((prev) => ({
      ...prev,
      habitsPts: Math.max(0, prev.habitsPts - 2),
      points: Math.max(0, prev.points - 2),
    }));

    // Update Class Habits Leaderboard
    setClassHabitsLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newH = Math.max(0, (student.habitsPts || 0) - 2);
          return { ...student, habitsPts: newH, points: newH };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => (b.habitsPts || 0) - (a.habitsPts || 0))
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });

    // Update Class Full Leaderboard
    setClassLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newH = Math.max(0, (student.habitsPts || 0) - 2);
          const newTotal = Math.max(0, student.points - 2);
          return { ...student, habitsPts: newH, points: newTotal };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => b.points - a.points)
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });

    // Update Jenjang Full Leaderboard
    setJenjangLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newH = Math.max(0, (student.habitsPts || 0) - 2);
          const newTotal = Math.max(0, student.points - 2);
          return { ...student, habitsPts: newH, points: newTotal };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => b.points - a.points)
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });
  };

  // Toggle habit checkbox with auto-check for Full Day points
  const toggleHabit = (dateKey: string, groupId: string, itemId: string) => {
    let shouldAdd = false;
    let shouldRevoke = false;
    let targetChecked = true;
    let targetItemText = '';

    setHabitsByDate((prev) => {
      const existing = prev[dateKey] || [];

      const updated = existing.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((i) => {
            if (i.id !== itemId && i.text !== itemId) return i;
            targetChecked = !i.checked;
            targetItemText = i.text;
            return { ...i, checked: !i.checked };
          }),
        };
      });

      // Count categories with >= 1 checked item for this day (threshold: 5 categories)
      const activeCategoriesCount = updated.filter((g) =>
        g.items.some((i) => i.checked)
      ).length;

      if (activeCategoriesCount >= 5) {
        shouldAdd = true;
      } else {
        shouldRevoke = true;
      }

      return {
        ...prev,
        [dateKey]: updated,
      };
    });

    // Synchronize to backend database asynchronously with official item label
    const labelToSend = targetItemText || itemId;
    api.habits.toggleHabit(dateKey, groupId, labelToSend, targetChecked).catch((err: any) => {
      console.warn('[Habit Sync Error]', err?.message || err);
    });

    if (shouldAdd) {
      addHabitPoints(dateKey);
    } else if (shouldRevoke) {
      revokeHabitPoints(dateKey);
    }
  };

  const addLiteracyEntry = (entry: LiteracyEntry, pointsAwarded = 3) => {
    setLiteracyEntries((prev) => [entry, ...prev.filter((e) => String(e.id) !== String(entry.id))]);
    // Award points for logging a reading text
    if (pointsAwarded > 0) {
      setStudentProfile((prev) => ({
        ...prev,
        literacyPts: prev.literacyPts + pointsAwarded,
        points: prev.points + pointsAwarded,
      }));

      // Reactively update Class Full Leaderboard (literacyPts + pointsAwarded, total points + pointsAwarded, re-sort)
      setClassLeaderboard((prev) => {
        const updated = prev.map((student) => {
          if (student.isCurrent) {
            const newL = (student.literacyPts || 0) + pointsAwarded;
            const newTotal = student.points + pointsAwarded;
            return { ...student, literacyPts: newL, points: newTotal };
          }
          return student;
        });
        return [...updated]
          .sort((a, b) => b.points - a.points)
          .map((s, idx) => ({ ...s, rank: idx + 1 }));
      });

      // Reactively update Jenjang Full Leaderboard (literacyPts + pointsAwarded, total points + pointsAwarded, re-sort)
      setJenjangLeaderboard((prev) => {
        const updated = prev.map((student) => {
          if (student.isCurrent) {
            const newL = (student.literacyPts || 0) + pointsAwarded;
            const newTotal = student.points + pointsAwarded;
            return { ...student, literacyPts: newL, points: newTotal };
          }
          return student;
        });
        return [...updated]
          .sort((a, b) => b.points - a.points)
          .map((s, idx) => ({ ...s, rank: idx + 1 }));
      });

      setPointsHistory((prev) => [
        {
          id: `lit_${entry.id}_${Date.now()}`,
          title: entry.title.trim(),
          date: 'Today',
          points: pointsAwarded,
        },
        ...prev,
      ]);
    }
  };

  const updateLiteracyEntry = (id: string | number, updated: Partial<LiteracyEntry>) => {
    setLiteracyEntries((prev) =>
      prev.map((e) => (String(e.id) === String(id) ? { ...e, ...updated } : e))
    );
    if (updated.title) {
      setPointsHistory((prev) =>
        prev.map((p) =>
          p.id.startsWith(`lit_${id}`) ? { ...p, title: updated.title!.trim() } : p
        )
      );
    }
    // Synchronize to backend database asynchronously
    api.literacy.update(id, updated).catch(() => {});
  };

  const deleteLiteracyEntry = (id: string | number) => {
    setLiteracyEntries((prev) => prev.filter((e) => String(e.id) !== String(id)));
    setPointsHistory((prev) => prev.filter((p) => !p.id.startsWith(`lit_${id}`)));
    setStudentProfile((prev) => ({
      ...prev,
      literacyPts: Math.max(0, prev.literacyPts - 3),
      points: Math.max(0, prev.points - 3),
    }));

    // Synchronize to backend database asynchronously
    api.literacy.delete(id).catch(() => {});

    // Update Class Full Leaderboard
    setClassLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newL = Math.max(0, (student.literacyPts || 0) - 3);
          const newTotal = Math.max(0, student.points - 3);
          return { ...student, literacyPts: newL, points: newTotal };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => b.points - a.points)
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });

    // Update Jenjang Full Leaderboard
    setJenjangLeaderboard((prev) => {
      const updated = prev.map((student) => {
        if (student.isCurrent) {
          const newL = Math.max(0, (student.literacyPts || 0) - 3);
          const newTotal = Math.max(0, student.points - 3);
          return { ...student, literacyPts: newL, points: newTotal };
        }
        return student;
      });
      return [...updated]
        .sort((a, b) => b.points - a.points)
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
    });
  };

  const loadSampleLiteracyEntry = () => {
    // Testing mock removed
  };

  const loadAllMockLiteracyEntries = () => {
    // Testing mock removed
  };

  const clearLiteracyEntries = () => {
    setLiteracyEntries([]);
  };

  return (
    <StudentDataContext.Provider
      value={{
        studentProfile,
        setStudentProfile,
        fetchProfile,
        pointsHistory,
        addHabitPoints,
        revokeHabitPoints,
        classHabitsLeaderboard,
        classLeaderboard,
        houseLeaderboard,
        jenjangLeaderboard,
        habitsByDate,
        toggleHabit,
        isDateSubmitted,
        fetchHabitsMonth,
        fetchClassLeaderboard,
        fetchLiteracyLogs,
        fetchLiteracyStats,
        toastList,
        showToast,
        dismissToast,
        courses,
        coursesAcademicYearId,
        isCoursesLoading,
        fetchCourses,
        assignments: [],
        quizzes: [],
        exams: EXAMS_DATA,
        grades: GRADES_DATA,
        announcements,
        fetchAnnouncements,
        literacyEntries,
        addLiteracyEntry,
        updateLiteracyEntry,
        deleteLiteracyEntry,
        loadSampleLiteracyEntry,
        loadAllMockLiteracyEntries,
        clearLiteracyEntries,
        getSessions: () => [],
        getSessionDetail: () => null,
        getWeeklyPlan: () => [],
        dashboardData,
        isDashboardLoading,
        fetchDashboardData,
        isLoading,
        isRefreshing,
        isError,
        errorMessage,
        refreshAllData,
        setIsError,
      }}
    >
      {children}
    </StudentDataContext.Provider>
  );
};

export const useStudentData = (): StudentDataContextType => {
  const context = useContext(StudentDataContext);
  if (!context) {
    throw new Error('useStudentData must be used within a StudentDataProvider');
  }
  return context;
};

export default StudentDataContext;
