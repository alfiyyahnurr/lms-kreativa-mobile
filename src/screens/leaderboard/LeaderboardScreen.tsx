import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Trophy } from 'lucide-react-native';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import AppHeader from '../../components/navigation/AppHeader';
import EmptyState from '../../components/feedback/EmptyState';
import { FONTS, SHADOWS } from '../../constants/theme';
import { api } from '../../services/api';
import { storage } from '../../services/storage';
import {
  HouseLeaderboardRow,
  StudentRankRow,
  HouseTopContributor,
  PointsSummaryData,
  PointsLedgerItem,
} from '../../types';

// Web LMS Design Tokens (SEC_HS)
const SEC_HS = {
  navy: '#1B2D4F',
  navyMid: '#2C4370',
  navyLight: '#3D5A8A',
  navyBg: '#EEF2F8',
  teal: '#1A5F6E',
  tealMid: '#2A7F91',
  tealLight: '#E6F4F7',
  amber: '#B8842A',
  amberLight: '#FEF6DC',
  green: '#2E7D52',
  greenLight: '#E3F5EC',
  greenDark: '#1E5C3A',
  coral: '#C0506A',
  lavender: '#6B5EA8',
  cream: '#FAFAF8',
  warm: '#F7F3EC',
  border: '#E5E0D8',
  white: '#FFFFFF',
  text: '#1C1917',
  muted: '#78716C',
  red: '#B91C1C',
  blue: '#2563EB',
  blueLight: '#DBEAFE',
} as const;

// Official House Colors matching Web LMS (lib/sec-hs-theme.ts)
const HOUSE_COLOR: Record<string, string> = {
  Alexandria: SEC_HS.navy,
  Medina: SEC_HS.teal,
  Cordova: SEC_HS.amber,
  Seville: SEC_HS.green,
  Damascus: SEC_HS.coral,
  Granada: SEC_HS.lavender,
};

function getHouseColor(name: string | null | undefined): string {
  if (!name) return SEC_HS.muted;
  return HOUSE_COLOR[name] ?? SEC_HS.muted;
}

const JENJANG_LABEL: Record<string, string> = {
  lower_secondary: 'Lower Secondary',
  high_school_igcse: 'IGCSE',
  high_school_alevel: 'A Level',
};

export const LeaderboardScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'house' | 'jenjang' | 'class'>('house');
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const scrollRef = useRef<any>(null);

  // Live Backend States
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [summary, setSummary] = useState<PointsSummaryData | null>(null);
  const [houses, setHouses] = useState<HouseLeaderboardRow[]>([]);
  const [myHouseId, setMyHouseId] = useState<number | null>(null);
  const [myHouseName, setMyHouseName] = useState<string | null>(null);
  const [selectedHouseId, setSelectedHouseId] = useState<number | null>(null);
  const [contributors, setContributors] = useState<HouseTopContributor[]>([]);
  const contributorsRef = useRef<HouseTopContributor[]>([]);
  contributorsRef.current = contributors;
  const [loadingContrib, setLoadingContrib] = useState<boolean>(false);
  const [jenjangRows, setJenjangRows] = useState<StudentRankRow[]>([]);
  const [schoolLevel, setSchoolLevel] = useState<string>('high_school_igcse');
  const [classRows, setClassRows] = useState<StudentRankRow[]>([]);
  const [houseSummary, setHouseSummary] = useState<
    { house: string; member_count: number; total_points: number }[]
  >([]);
  const [className, setClassName] = useState<string | null>(null);
  const [myStudentId, setMyStudentId] = useState<number | null>(null);
  const [history, setHistory] = useState<PointsLedgerItem[]>([]);
  const isFetchingRef = useRef<boolean>(false);
  const selectedHouseIdRef = useRef<number | null>(null);

  // Instant SWR Cache-First Hydration (< 0.05s)
  useEffect(() => {
    let isMounted = true;
    async function hydrateFromCache() {
      try {
        const session = await storage.getStudentSession();
        const studentId = session?.studentId ?? session?.userId ?? 'default';
        const cached = await storage.getCache<any>(`kreativa_cache_leaderboard_${studentId}`);
        if (cached && isMounted) {
          if (cached.summary) setSummary(cached.summary);
          if (Array.isArray(cached.houses) && cached.houses.length > 0) setHouses(cached.houses);
          if (cached.myHouseId != null) setMyHouseId(cached.myHouseId);
          if (cached.myHouseName) setMyHouseName(cached.myHouseName);
          // Default unselected state: do not restore selectedHouseId/contributors from cache
          setSelectedHouseId(null);
          selectedHouseIdRef.current = null;
          setContributors([]);
          if (Array.isArray(cached.jenjangRows)) setJenjangRows(cached.jenjangRows);
          if (cached.schoolLevel) setSchoolLevel(cached.schoolLevel);
          if (Array.isArray(cached.classRows)) setClassRows(cached.classRows);
          if (Array.isArray(cached.houseSummary)) setHouseSummary(cached.houseSummary);
          if (cached.className) setClassName(cached.className);
          if (cached.myStudentId != null) setMyStudentId(cached.myStudentId);
          if (Array.isArray(cached.history)) setHistory(cached.history);
          setLoading(false); // Instant render!
        }
      } catch (err) {
        console.warn('[Leaderboard Cache Hydration Warning]', err);
      }
    }
    hydrateFromCache();
    return () => {
      isMounted = false;
    };
  }, []);

  // Scroll to top on navigation/focus and reset to default unselected house tab on blur/focus
  useFocusEffect(
    useCallback(() => {
      setSelectedHouseId(null);
      selectedHouseIdRef.current = null;
      setContributors([]);
      if (!route.params?.initialTab) {
        setActiveTab('house');
      }
      scrollRef.current?.scrollTo({ y: 0, animated: false });

      return () => {
        setSelectedHouseId(null);
        selectedHouseIdRef.current = null;
        setContributors([]);
        if (!route.params?.initialTab) {
          setActiveTab('house');
        }
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      };
    }, [route.params?.initialTab])
  );

  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('tabPress', () => {
      setSelectedHouseId(null);
      selectedHouseIdRef.current = null;
      setContributors([]);
      setActiveTab('house');
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    });
    return unsubscribe;
  }, [navigation]);

  useEffect(() => {
    if (route.params?.resetKey) {
      setSelectedHouseId(null);
      selectedHouseIdRef.current = null;
      setContributors([]);
      setActiveTab('house');
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [route.params?.resetKey]);

  useEffect(() => {
    if (route.params?.initialTab) {
      setActiveTab(route.params.initialTab);
    }
  }, [route.params?.initialTab]);

  // Load contributors for a selected house
  const loadContributors = useCallback(async (houseId: number) => {
    selectedHouseIdRef.current = houseId;
    setSelectedHouseId(houseId);
    setLoadingContrib(true);
    try {
      const res = await api.leaderboard.getHouses(houseId);
      if (res && Array.isArray(res.contributors)) {
        setContributors(res.contributors);
      } else {
        setContributors([]);
      }
    } catch (err: any) {
      console.warn('[Contributors Load Error]', err?.message || err);
    } finally {
      setLoadingContrib(false);
    }
  }, []);

  // Main data loader fetching all 5 endpoints in parallel (Stable & Guarded)
  const loadLeaderboardData = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    try {
      const targetHouseId = selectedHouseIdRef.current ?? undefined;
      const [sumRes, housesRes, jenjangRes, classRes, histRes] = await Promise.all([
        api.points.getSummary(),
        api.leaderboard.getHouses(targetHouseId),
        api.leaderboard.getJenjang(),
        api.leaderboard.getClass(),
        api.points.getHistory(),
      ]);

      if (sumRes) {
        setSummary(sumRes);
        if (sumRes.houseName) setMyHouseName(sumRes.houseName);
        if (sumRes.className) setClassName(sumRes.className);
        if (sumRes.schoolLevel) setSchoolLevel(sumRes.schoolLevel);
      }

      if (housesRes && Array.isArray(housesRes.rows)) {
        setHouses(housesRes.rows);
        if (housesRes.myHouseId != null) setMyHouseId(housesRes.myHouseId);
        if (housesRes.myHouseName) setMyHouseName(housesRes.myHouseName);

        // Only load contributors if a house was explicitly selected by user
        const activeHouse = selectedHouseIdRef.current;
        if (activeHouse) {
          setSelectedHouseId(activeHouse);
          if (housesRes.contributors && Array.isArray(housesRes.contributors)) {
            setContributors(housesRes.contributors);
          } else {
            try {
              const cRes = await api.leaderboard.getHouses(activeHouse);
              if (cRes && Array.isArray(cRes.contributors)) {
                setContributors(cRes.contributors);
              }
            } catch (cErr: any) {
              console.warn('[Contributors Sync Error]', cErr?.message || cErr);
            }
          }
        } else {
          setSelectedHouseId(null);
          setContributors([]);
        }
      }

      if (jenjangRes && Array.isArray(jenjangRes.rows)) {
        setJenjangRows(jenjangRes.rows);
        if (jenjangRes.schoolLevel) setSchoolLevel(jenjangRes.schoolLevel);
        if (jenjangRes.myStudentId != null) setMyStudentId(jenjangRes.myStudentId);
      }

      if (classRes && Array.isArray(classRes.rows)) {
        setClassRows(classRes.rows);
        if (Array.isArray(classRes.houseSummary)) setHouseSummary(classRes.houseSummary);
        if (classRes.className) setClassName(classRes.className);
        if (classRes.myStudentId != null) setMyStudentId(classRes.myStudentId);
      }

      if (Array.isArray(histRes)) {
        setHistory(histRes);
      }

      // Persist latest data snapshot to local cache in background
      void (async () => {
        try {
          const session = await storage.getStudentSession();
          const studentId = session?.studentId ?? session?.userId ?? 'default';
          await storage.setCache(`kreativa_cache_leaderboard_${studentId}`, {
            summary: sumRes || null,
            houses: housesRes?.rows || [],
            myHouseId: housesRes?.myHouseId ?? null,
            myHouseName: housesRes?.myHouseName ?? null,
            selectedHouseId: selectedHouseIdRef.current,
            contributors: (housesRes?.contributors && Array.isArray(housesRes.contributors)) ? housesRes.contributors : contributorsRef.current,
            jenjangRows: jenjangRes?.rows || [],
            schoolLevel: jenjangRes?.schoolLevel || 'high_school_igcse',
            classRows: classRes?.rows || [],
            houseSummary: classRes?.houseSummary || [],
            className: classRes?.className || null,
            myStudentId: classRes?.myStudentId ?? null,
            history: histRes || [],
          });
        } catch (e) {
          // ignore cache write errors
        }
      })();
    } catch (err: any) {
      console.warn('[Leaderboard Load Error]', err?.message || err);
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Initial load on screen focus
  useFocusEffect(
    useCallback(() => {
      loadLeaderboardData();
    }, [loadLeaderboardData])
  );

  // Pure Pull-to-Refresh handler
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadLeaderboardData();
  }, [loadLeaderboardData]);

  // Dynamic podium top 3 from classRows
  const firstPlace = classRows[0];
  const secondPlace = classRows[1];
  const thirdPlace = classRows[2];

  // Leading class house summary
  const leadingClassHouse = houseSummary[0];

  // Maximum house points for progress bar (matching Web Math.max(..., 1))
  const maxHousePoints = useMemo(() => {
    if (houses.length === 0) return 1;
    return Math.max(...houses.map((h) => h.total_points), 1);
  }, [houses]);

  // Selected house details
  const selectedHouse = useMemo(() => {
    return houses.find((h) => h.house_id === selectedHouseId);
  }, [houses, selectedHouseId]);

  const displayTotal = summary?.total ?? 0;
  const displayHouse = summary?.houseName ?? myHouseName;
  const currentLevelLabel = JENJANG_LABEL[schoolLevel] || schoolLevel || 'IGCSE';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <AppHeader title="Leaderboard" />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[SEC_HS.navy]}
            tintColor={SEC_HS.navy}
          />
        }
      >
        {/* Header Title matching Web LMS */}
        <View style={styles.headerBox}>
          <Text style={styles.pageTitle}>Leaderboard</Text>
          <Text style={styles.pageSubtitle}>
            {myHouseName ? `House ${myHouseName} · ${currentLevelLabel}` : currentLevelLabel}
          </Text>
        </View>

        {/* Top Individual Points Card matching Web LMS */}
        <View style={styles.pointsCard}>
          <Text style={styles.pointsBigText}>
            {displayTotal >= 0 ? '+' : ''}
            <Text style={styles.pointsConsolasNumberBig}>{displayTotal}</Text>
          </Text>
          <Text style={styles.pointsLabel}>
            individual points{displayHouse ? ` · House ${displayHouse}` : ''}
          </Text>
          {summary ? (
            <View style={styles.pointsSubRow}>
              <Text style={styles.pointsSubDetail}>D {summary.discipline || 0}</Text>
              <Text style={styles.pointsSubDetail}>·</Text>
              <Text style={styles.pointsSubDetail}>L {summary.literacy || 0}</Text>
              <Text style={styles.pointsSubDetail}>·</Text>
              <Text style={styles.pointsSubDetail}>H {summary.habits || 0}</Text>
            </View>
          ) : null}
        </View>

        {/* Tabs Row matching Web LMS */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'house' && styles.tabButtonActive]}
            onPress={() => setActiveTab('house')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeTab === 'house' && styles.tabTextActive]}>
              House
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'jenjang' && styles.tabButtonActive]}
            onPress={() => setActiveTab('jenjang')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeTab === 'jenjang' && styles.tabTextActive]}>
              Jenjang
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'class' && styles.tabButtonActive]}
            onPress={() => setActiveTab('class')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeTab === 'class' && styles.tabTextActive]}>
              Class
            </Text>
          </TouchableOpacity>
        </View>

        {loading && !refreshing ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={SEC_HS.navy} />
            <Text style={styles.loadingText}>Loading leaderboard...</Text>
          </View>
        ) : null}

        {/* TAB 1: HOUSE */}
        {activeTab === 'house' && !loading && (
          <View style={styles.tabContentContainer}>
            {houses.length === 0 ? (
              <EmptyState icon={Trophy} message="No house points yet." />
            ) : (
              <View style={styles.houseList}>
                {houses.map((house, idx) => {
                  const isMine = myHouseId != null && house.house_id === myHouseId;
                  const isSelected = selectedHouseId === house.house_id;
                  const houseColorVal = getHouseColor(house.house);
                  const pct = Math.max(4, Math.round((house.total_points / maxHousePoints) * 100));

                  return (
                    <TouchableOpacity
                      key={house.house_id || house.house}
                      style={[
                        styles.houseCard,
                        isMine && styles.houseCardMine,
                        isSelected && !isMine && styles.houseCardSelected,
                      ]}
                      onPress={() => loadContributors(house.house_id)}
                      activeOpacity={0.7}
                    >
                      {/* Top Line */}
                      <View style={styles.houseHeaderRow}>
                        <View style={styles.houseLeftGroup}>
                          <Text style={styles.houseRank}>#{idx + 1}</Text>
                          <View
                            style={[styles.houseDot, { backgroundColor: houseColorVal }]}
                          />
                          <Text
                            style={[
                              styles.houseName,
                              isMine && { color: SEC_HS.navy },
                            ]}
                          >
                            {house.house}
                            {isMine ? ' (you)' : ''}
                          </Text>
                        </View>
                        <Text style={styles.housePoints}>
                          <Text style={styles.pointsConsolasNumber}>{house.total_points}</Text> pts
                        </Text>
                      </View>

                      {/* Progress Track */}
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              backgroundColor: houseColorVal,
                              width: `${pct}%`,
                            },
                          ]}
                        />
                      </View>

                      {/* Bottom Stats Breakdown matching Web LMS */}
                      <Text style={styles.houseMembersText}>
                        {house.active_members} members  ·  D{' '}
                        <Text style={styles.pointsConsolasNumber}>{house.discipline_pts || 0}</Text>  L{' '}
                        <Text style={styles.pointsConsolasNumber}>{house.literacy_pts || 0}</Text>  H{' '}
                        <Text style={styles.pointsConsolasNumber}>{house.habits_pts || 0}</Text>
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Top Contributors Card for Selected House matching Web LMS */}
            {selectedHouseId ? (
              <View style={styles.contributorsCard}>
                <Text style={styles.contributorsTitle}>
                  Top contributors{loadingContrib ? '…' : ''}
                </Text>
                {contributors.length === 0 && !loadingContrib ? (
                  <Text style={styles.contributorsEmptyText}>
                    Tap a house to load top contributors, or no points yet.
                  </Text>
                ) : (
                  <View style={styles.contributorsList}>
                    {contributors.map((c) => (
                      <View key={c.student_id} style={styles.contributorRow}>
                        <View style={styles.contributorLeft}>
                          <Text style={styles.contributorRank}>#{c.rank}</Text>
                          <Text style={styles.contributorName} numberOfLines={1}>
                            {c.full_name}
                          </Text>
                          {c.class_name ? (
                            <Text style={styles.contributorClass}> · {c.class_name}</Text>
                          ) : null}
                        </View>
                        <Text style={styles.contributorPoints}>{c.total_points}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ) : null}
          </View>
        )}

        {/* TAB 2: JENJANG */}
        {activeTab === 'jenjang' && !loading && (
          <View style={styles.tabContentContainer}>
            <Text style={styles.sectionSubtitle}>Ranking · {currentLevelLabel}</Text>

            {jenjangRows.length === 0 ? (
              <EmptyState icon={Trophy} message="No jenjang rankings yet." />
            ) : (
              <View style={styles.tableCard}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tableScrollContent}>
                  <View style={styles.tableInner}>
                    {/* Table Header */}
                    <View style={styles.tableHeaderRow}>
                      <Text style={[styles.thCell, styles.colJenjangRank]}>Rank</Text>
                      <Text style={[styles.thCell, styles.colJenjangName]}>Name</Text>
                      <Text style={[styles.thCell, styles.colJenjangClass]}>Class</Text>
                      <Text style={[styles.thCell, styles.colJenjangHouse]}>House</Text>
                      <Text style={[styles.thCell, styles.colJenjangPoints]}>Points</Text>
                    </View>

                    {/* Table Rows */}
                    {jenjangRows.map((item, idx) => {
                      const isYou = myStudentId != null && item.student_id === myStudentId;
                      const houseColorVal = getHouseColor(item.house);
                      const isLast = idx === jenjangRows.length - 1;

                      return (
                        <View
                          key={item.student_id}
                          style={[
                            styles.tableRow,
                            isLast && styles.tableRowLast,
                            isYou && styles.tableRowHighlight,
                          ]}
                        >
                          <Text style={[styles.tdRank, styles.colJenjangRank]}>
                            #{item.rank}
                          </Text>
                          <View style={[styles.colJenjangName, styles.nameCellWrapper]}>
                            <View style={styles.nameRowInline}>
                              <Text style={styles.tdNameText} numberOfLines={1}>
                                {item.full_name}
                              </Text>
                              {isYou && <Text style={styles.youInlineText}>(you)</Text>}
                            </View>

                            {(item.discipline_pts !== 0 ||
                              item.literacy_pts !== 0 ||
                              item.habits_pts !== 0) && (
                              <View style={styles.categoryPillsRow}>
                                {item.discipline_pts !== 0 && (
                                  <View style={styles.categoryPillDiscipline}>
                                    <Text style={styles.categoryPillDisciplineText}>
                                      D {item.discipline_pts}
                                    </Text>
                                  </View>
                                )}
                                {item.literacy_pts !== 0 && (
                                  <View style={styles.categoryPillLiteracy}>
                                    <Text style={styles.categoryPillLiteracyText}>
                                      L {item.literacy_pts}
                                    </Text>
                                  </View>
                                )}
                                {item.habits_pts !== 0 && (
                                  <View style={styles.categoryPillHabits}>
                                    <Text style={styles.categoryPillHabitsText}>
                                      H {item.habits_pts}
                                    </Text>
                                  </View>
                                )}
                              </View>
                            )}
                          </View>
                          <Text style={[styles.tdClass, styles.colJenjangClass]}>
                            {item.class_name ?? '—'}
                          </Text>
                          <Text
                            style={[
                              styles.tdHouse,
                              styles.colJenjangHouse,
                              { color: houseColorVal },
                            ]}
                          >
                            {item.house ?? '—'}
                          </Text>
                          <Text style={[styles.tdPoints, styles.colJenjangPoints]}>
                            {item.total_points}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            )}
          </View>
        )}

        {/* TAB 3: CLASS (PODIUM + TABLE) */}
        {activeTab === 'class' && !loading && (
          <View style={styles.tabContentContainer}>
            <Text style={styles.classHeaderTitle}>
              {className ? `Class ${className}` : 'My class'}
            </Text>
            {leadingClassHouse ? (
              <Text style={styles.classHeaderSub}>
                {leadingClassHouse.house} leads in this class with{' '}
                {leadingClassHouse.total_points} pts from {leadingClassHouse.member_count} members
              </Text>
            ) : (
              <Text style={styles.classHeaderSub}>
                Ranking of students in your class
              </Text>
            )}

            {/* Dynamic Podium Graphics matching Web LMS (<3 cards vs >=3 podium) */}
            {classRows.length > 0 && classRows.length < 3 ? (
              <View style={styles.podiumSmallWrap}>
                {classRows.slice(0, 3).map((r, i) => {
                  const isMine = myStudentId != null && r.student_id === myStudentId;
                  return (
                    <View
                      key={r.student_id}
                      style={[
                        styles.podiumSmallCard,
                        isMine && styles.podiumSmallCardMine,
                      ]}
                    >
                      <Text style={styles.podiumSmallMedal}>{['🥇', '🥈', '🥉'][i]}</Text>
                      <Text style={styles.podiumSmallName} numberOfLines={1}>
                        {r.full_name}
                      </Text>
                      <Text style={styles.podiumSmallPts}>{r.total_points}</Text>
                    </View>
                  );
                })}
              </View>
            ) : classRows.length >= 3 ? (
              <View style={styles.podiumContainer}>
                {/* 2nd Place (Left) */}
                <View style={styles.podiumCol}>
                  <Text style={styles.medalIcon}>🥈</Text>
                  <Text style={styles.podiumStudentName} numberOfLines={1}>
                    {secondPlace.full_name}
                  </Text>
                  <Text style={styles.podiumPts}>{secondPlace.total_points}</Text>
                  <View
                    style={[
                      styles.podiumPedestal,
                      { height: 80 },
                      myStudentId === secondPlace.student_id && styles.podiumPedestalMine,
                    ]}
                  />
                </View>

                {/* 1st Place (Center - Tallest) */}
                <View style={styles.podiumCol}>
                  <Text style={styles.medalIcon}>🥇</Text>
                  <Text style={styles.podiumStudentName} numberOfLines={1}>
                    {firstPlace.full_name}
                  </Text>
                  <Text style={styles.podiumPts}>{firstPlace.total_points}</Text>
                  <View
                    style={[
                      styles.podiumPedestal,
                      { height: 112 },
                      myStudentId === firstPlace.student_id && styles.podiumPedestalMine,
                    ]}
                  />
                </View>

                {/* 3rd Place (Right - Shortest) */}
                <View style={styles.podiumCol}>
                  <Text style={styles.medalIcon}>🥉</Text>
                  <Text style={styles.podiumStudentName} numberOfLines={1}>
                    {thirdPlace.full_name}
                  </Text>
                  <Text style={styles.podiumPts}>{thirdPlace.total_points}</Text>
                  <View
                    style={[
                      styles.podiumPedestal,
                      { height: 64 },
                      myStudentId === thirdPlace.student_id && styles.podiumPedestalMine,
                    ]}
                  />
                </View>
              </View>
            ) : null}

            {/* Table below podium matching Web LMS */}
            {classRows.length === 0 ? (
              <EmptyState icon={Trophy} message="No class rankings yet." />
            ) : (
              <View style={styles.tableCard}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tableScrollContent}>
                  <View style={styles.tableInner}>
                    {/* Table Header */}
                    <View style={styles.tableHeaderRow}>
                      <Text style={[styles.thCell, styles.colClassRank]}>Rank</Text>
                      <Text style={[styles.thCell, styles.colClassName]}>Name</Text>
                      <Text style={[styles.thCell, styles.colClassHouse]}>House</Text>
                      <Text style={[styles.thCell, styles.colClassPoints]}>Points</Text>
                    </View>

                    {/* Table Rows with dynamic class leaderboard */}
                    {classRows.map((item, idx) => {
                      const isYou = myStudentId != null && item.student_id === myStudentId;
                      const houseColorVal = getHouseColor(item.house);
                      const isLast = idx === classRows.length - 1;

                      return (
                        <View
                          key={item.student_id}
                          style={[
                            styles.tableRow,
                            isLast && styles.tableRowLast,
                            isYou && styles.tableRowHighlight,
                          ]}
                        >
                          <Text style={[styles.tdRank, styles.colClassRank]}>
                            #{item.rank}
                          </Text>
                          <View style={[styles.colClassName, styles.nameCellWrapper]}>
                            <View style={styles.nameRowInline}>
                              <Text style={styles.tdNameText} numberOfLines={1}>
                                {item.full_name}
                              </Text>
                              {isYou && <Text style={styles.youInlineText}>(you)</Text>}
                            </View>

                            {(item.discipline_pts !== 0 ||
                              item.literacy_pts !== 0 ||
                              item.habits_pts !== 0) && (
                              <View style={styles.categoryPillsRow}>
                                {item.discipline_pts !== 0 && (
                                  <View style={styles.categoryPillDiscipline}>
                                    <Text style={styles.categoryPillDisciplineText}>
                                      D {item.discipline_pts}
                                    </Text>
                                  </View>
                                )}
                                {item.literacy_pts !== 0 && (
                                  <View style={styles.categoryPillLiteracy}>
                                    <Text style={styles.categoryPillLiteracyText}>
                                      L {item.literacy_pts}
                                    </Text>
                                  </View>
                                )}
                                {item.habits_pts !== 0 && (
                                  <View style={styles.categoryPillHabits}>
                                    <Text style={styles.categoryPillHabitsText}>
                                      H {item.habits_pts}
                                    </Text>
                                  </View>
                                )}
                              </View>
                            )}
                          </View>
                          <Text
                            style={[
                              styles.tdHouse,
                              styles.colClassHouse,
                              { color: houseColorVal },
                            ]}
                          >
                            {item.house ?? '—'}
                          </Text>
                          <Text style={[styles.tdPoints, styles.colClassPoints]}>
                            {item.total_points}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            )}
          </View>
        )}

        {/* My points history Card (Visible across tabs matching Web LMS) */}
        {!loading && (
          <View style={styles.historyCard}>
            <Text style={styles.historyTitle}>My points history</Text>
            {history.length > 0 ? (
              history.map((item, index) => {
                const isLast = index === history.length - 1;
                const isPositive = item.poin >= 0;
                return (
                  <View
                    key={item.id ?? index}
                    style={[styles.historyRow, isLast && styles.historyRowLast]}
                  >
                    <Text style={styles.historyItemTitle} numberOfLines={1}>
                      {item.source_label}
                    </Text>
                    <Text
                      style={[
                        styles.historyPointsBadge,
                        !isPositive && styles.historyPointsBadgeNegative,
                      ]}
                    >
                      {isPositive ? `+${item.poin}` : item.poin}
                    </Text>
                  </View>
                );
              })
            ) : (
              <Text style={styles.historyEmptyText}>No points entries yet.</Text>
            )}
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
    paddingBottom: 108,
  },
  headerBox: {
    marginBottom: 24,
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
  pointsCard: {
    backgroundColor: SEC_HS.cream,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SEC_HS.border,
    padding: 20,
    marginBottom: 16,
  },
  pointsBigText: {
    fontFamily: FONTS.consolas,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '700',
    color: SEC_HS.navy,
  },
  pointsConsolasNumberBig: {
    fontFamily: FONTS.consolas,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '700',
    color: SEC_HS.navy,
  },
  pointsConsolasNumber: {
    fontFamily: FONTS.consolas,
    fontWeight: '700',
  },
  pointsLabel: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: SEC_HS.muted,
    marginTop: 4,
  },
  pointsSubRow: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pointsSubDetail: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: SEC_HS.muted,
  },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 16,
    gap: 4,
  },
  tabButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabButtonActive: {
    borderBottomColor: '#2563EB',
  },
  tabText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    color: '#475569',
  },
  tabTextActive: {
    fontFamily: FONTS.medium,
    color: '#2563EB',
    fontWeight: '500',
  },
  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: SEC_HS.muted,
  },
  tabContentContainer: {
    paddingTop: 0,
  },
  houseList: {
    gap: 16,
    marginBottom: 16,
  },
  houseCard: {
    backgroundColor: SEC_HS.cream,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SEC_HS.border,
    padding: 16,
  },
  houseCardMine: {
    backgroundColor: SEC_HS.navyBg,
    borderColor: SEC_HS.navy,
  },
  houseCardSelected: {
    borderColor: SEC_HS.muted,
  },
  houseHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  houseLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  houseRank: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    fontWeight: '700',
    color: SEC_HS.muted,
    width: 20,
  },
  houseDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  houseName: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    fontWeight: '600',
    color: SEC_HS.text,
  },
  housePoints: {
    fontFamily: FONTS.consolas,
    fontSize: 14,
    fontWeight: '700',
    color: SEC_HS.text,
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: SEC_HS.warm,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  houseMembersText: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: SEC_HS.muted,
    marginTop: 8,
  },
  contributorsCard: {
    backgroundColor: SEC_HS.cream,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SEC_HS.border,
    padding: 20,
    marginBottom: 16,
  },
  contributorsTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    fontWeight: '600',
    color: SEC_HS.text,
    marginBottom: 12,
  },
  contributorsEmptyText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.muted,
  },
  contributorsList: {
    gap: 8,
  },
  contributorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  contributorLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  contributorRank: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.muted,
    marginRight: 8,
  },
  contributorName: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.text,
    flexShrink: 1,
  },
  contributorClass: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.muted,
  },
  contributorPoints: {
    fontFamily: FONTS.consolas,
    fontSize: 14,
    fontWeight: '600',
    color: SEC_HS.text,
  },
  historyCard: {
    backgroundColor: SEC_HS.cream,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SEC_HS.border,
    padding: 20,
    marginTop: 16,
    marginBottom: 20,
  },
  historyTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: SEC_HS.text,
    marginBottom: 12,
  },
  historyEmptyText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.muted,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: SEC_HS.border,
  },
  historyRowLast: {
    borderBottomWidth: 0,
  },
  historyItemTitle: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 18,
    color: SEC_HS.text,
  },
  historyPointsBadge: {
    fontFamily: FONTS.consolas,
    fontSize: 13,
    fontWeight: '700',
    color: SEC_HS.green,
    flexShrink: 0,
  },
  historyPointsBadgeNegative: {
    color: SEC_HS.red,
  },
  sectionSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.muted,
    marginBottom: 16,
  },
  classHeaderTitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.muted,
    marginBottom: 8,
  },
  classHeaderSub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: SEC_HS.muted,
    marginBottom: 16,
  },
  podiumSmallWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 24,
  },
  podiumSmallCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    minWidth: 120,
    alignItems: 'center',
  },
  podiumSmallCardMine: {
    borderWidth: 2,
    borderColor: '#2563EB',
  },
  podiumSmallMedal: {
    fontSize: 24,
  },
  podiumSmallName: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginTop: 4,
    textAlign: 'center',
  },
  podiumSmallPts: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '700',
    color: '#2563EB',
  },
  podiumContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 24,
  },
  podiumCol: {
    flex: 1,
    maxWidth: 140,
    alignItems: 'center',
  },
  medalIcon: {
    fontSize: 20,
    marginBottom: 4,
  },
  podiumStudentName: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  podiumPts: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: '#2563EB',
    marginBottom: 8,
  },
  podiumPedestal: {
    width: '100%',
    backgroundColor: '#E2E8F0',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  podiumPedestalMine: {
    backgroundColor: '#BFDBFE',
  },
  tableCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SEC_HS.border,
    overflow: 'hidden',
  },
  tableScrollContent: {
    flexGrow: 1,
  },
  tableInner: {
    minWidth: '100%',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: SEC_HS.border,
  },
  thCell: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
    color: SEC_HS.muted,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: SEC_HS.border,
  },
  tableRowLast: {
    borderBottomWidth: 0,
  },
  tableRowHighlight: {
    backgroundColor: SEC_HS.navyBg,
  },
  nameCellWrapper: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  nameRowInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tdNameText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    color: SEC_HS.text,
    flexShrink: 1,
  },
  youInlineText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: SEC_HS.navy,
  },
  categoryPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  categoryPillDiscipline: {
    backgroundColor: '#F3E8FF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryPillDisciplineText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    fontWeight: '500',
    color: '#6B21A8',
  },
  categoryPillLiteracy: {
    backgroundColor: '#CCFBF1',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryPillLiteracyText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    fontWeight: '500',
    color: '#115E59',
  },
  categoryPillHabits: {
    backgroundColor: '#DCFCE7',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryPillHabitsText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    fontWeight: '500',
    color: '#166534',
  },
  tdRank: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
    color: SEC_HS.muted,
  },
  tdClass: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: SEC_HS.muted,
  },
  tdHouse: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    fontWeight: '500',
  },
  tdPoints: {
    fontFamily: FONTS.consolas,
    fontSize: 14,
    fontWeight: '700',
    color: SEC_HS.text,
  },
  // Dedicated column layouts for Jenjang Table (5 columns)
  colJenjangRank: {
    width: 44,
  },
  colJenjangName: {
    flex: 1,
    minWidth: 145,
    paddingRight: 8,
  },
  colJenjangClass: {
    width: 84,
  },
  colJenjangHouse: {
    width: 92,
  },
  colJenjangPoints: {
    width: 56,
    textAlign: 'right',
  },
  // Dedicated column layouts for Class Table (4 columns)
  colClassRank: {
    width: 44,
  },
  colClassName: {
    flex: 1,
    minWidth: 165,
    paddingRight: 8,
  },
  colClassHouse: {
    width: 96,
  },
  colClassPoints: {
    width: 56,
    textAlign: 'right',
  },
});

export default LeaderboardScreen;
