import React, { useState, useRef, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Dimensions,
  StatusBar as RNStatusBar,
} from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';

const SafeWebView = WebView as unknown as React.ComponentType<any>;

interface GoogleWebViewModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: (userData: any) => void;
  onError: (errorMessage: string) => void;
  resetGoogleSession?: boolean;
}

// Fixed physical screen dimensions to prevent ANY resize or shrink when soft keyboard appears
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('screen');

// Modern desktop/mobile Chrome User-Agent to prevent Google's "disallowed_useragent" 403 block in WebViews
const CHROME_USER_AGENT =
  Platform.OS === 'ios'
    ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    : 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.002) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const LOGIN_URL = 'https://learn.kreativaglobal.sch.id/login';
const GOOGLE_LOGOUT_URL = 'https://accounts.google.com/logout';

// Injected JavaScript:
// 1. Physically locks html & body to top: 0 so it CANNOT scroll down
// 2. Overwrites scrollIntoView and scrollTo to no-op
// 3. Intercepts session and route changes (Next.js SPA pushState + URL check)
const INJECTED_JAVASCRIPT = `
(function() {
  // 1. Overwrite browser scroll methods completely
  window.scrollTo = function() {};
  window.scrollBy = function() {};
  if (Element && Element.prototype) {
    Element.prototype.scrollIntoView = function() {};
  }

  // 2. Pin body to top: 0 via CSS on LMS page so layout cannot shift or jump
  function lockLayout() {
    var host = window.location.hostname || '';
    if (host !== 'learn.kreativaglobal.sch.id') return;
    var style = document.createElement('style');
    style.innerHTML = 'html, body { overflow: hidden !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 100% !important; height: 100% !important; margin: 0 !important; }';
    if (document.head) {
      document.head.appendChild(style);
    }
  }
  lockLayout();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', lockLayout);
  }

  // 3. Stop touch/focus from triggering viewport scroll on LMS page
  window.addEventListener('focusin', function(e) {
    if (window.location.hostname === 'learn.kreativaglobal.sch.id') {
      window.scrollTo(0, 0);
    }
  }, true);

  var authSent = false;
  function notifyAuthSuccess(payload) {
    if (authSent) return;
    authSent = true;
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'AUTH_SUCCESS_LIVE',
        payload: payload || null
      }));
    }
  }

  function notifyAuthError(msg) {
    if (authSent) return;
    authSent = true;
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'AUTH_ERROR',
        message: msg || 'Your account is not registered. Please contact your school administrator to get access.'
      }));
    }
  }

  function checkSession() {
    var host = window.location.hostname || '';
    if (host !== 'learn.kreativaglobal.sch.id') return;

    var href = window.location.href || '';
    var path = window.location.pathname || '';
    var search = window.location.search || '';

    // Error detection: Only AccessDenied means the email is rejected in database
    if (search.indexOf('error=AccessDenied') !== -1 || href.indexOf('error=AccessDenied') !== -1) {
      notifyAuthError('Your account is not registered. Please contact your school administrator to get access.');
      return;
    } else if (search.indexOf('error=') !== -1 || href.indexOf('error=') !== -1) {
      // Transient post-logout error (e.g. OAuthSignin / OAuthCallback): auto-recover without alarming user
      if (path.indexOf('/login') !== -1 && !authSent) {
        window.location.replace('/login');
      }
      return;
    }

    // STRICT Success detection: ONLY on authenticated portal routes (/dashboard, /student, /courses)
    // NEVER on /login or root /
    var isAuthRoute = (path.indexOf('/login') === -1 && path.indexOf('/api/auth') === -1) && (
      path.indexOf('/dashboard') !== -1 || 
      path.indexOf('/student') !== -1 || 
      path.indexOf('/courses') !== -1
    );

    if (isAuthRoute) {
      // Try fetching active profile from LMS API
      fetch('/api/auth/me', { credentials: 'include' })
        .then(function(res) {
          if (res.ok) return res.json();
          return fetch('/api/auth/session', { credentials: 'include' }).then(function(s) { return s.json(); });
        })
        .then(function(data) {
          notifyAuthSuccess(data);
        })
        .catch(function() {
          notifyAuthSuccess(null);
        });
      return;
    }
  }

  // Hook Next.js history pushState / replaceState for client-side navigation detection
  var origPushState = history.pushState;
  history.pushState = function() {
    origPushState.apply(this, arguments);
    checkSession();
  };
  var origReplaceState = history.replaceState;
  history.replaceState = function() {
    origReplaceState.apply(this, arguments);
    checkSession();
  };
  window.addEventListener('popstate', checkSession);

  // Periodic polling check every 350ms
  checkSession();
  setInterval(checkSession, 350);

  // Auto-click the Google sign-in button ONLY on the LMS web login page (learn.kreativaglobal.sch.id)
  var googleClicked = false;
  function autoClickGoogle() {
    if (googleClicked) return true;
    var host = window.location.hostname || '';
    if (host !== 'learn.kreativaglobal.sch.id') {
      return false;
    }

    var path = window.location.pathname || '';
    if (path === '/login' || path.indexOf('/login') === 0) {
      if (document.body) {
        document.body.style.opacity = '0';
        document.body.style.pointerEvents = 'none';
      }
      var buttons = document.querySelectorAll('button');
      for (var i = 0; i < buttons.length; i++) {
        var text = (buttons[i].textContent || '').toLowerCase();
        if (text.indexOf('google') !== -1 || buttons[i].querySelector('svg')) {
          googleClicked = true;
          // Stable 250ms delay to let Next.js hydrate event listeners
          setTimeout(function() {
            buttons[i].click();
          }, 250);
          return true;
        }
      }
    }
    return false;
  }

  var clickInterval = setInterval(function() {
    if (autoClickGoogle()) {
      clearInterval(clickInterval);
    }
  }, 100);
})();
true;
`;

export const GoogleWebViewModal: React.FC<GoogleWebViewModalProps> = ({
  visible,
  onClose,
  onSuccess,
  onError,
  resetGoogleSession = false,
}) => {
  const [loading, setLoading] = useState(true);
  const [isAtGoogle, setIsAtGoogle] = useState(false);
  const [isConnectingLMS, setIsConnectingLMS] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const webViewRef = useRef<any>(null);
  const authCompletedRef = useRef(false);
  const hasResetGoogleRef = useRef(false);
  const hasInjectedApiRef = useRef(false);
  const hasForcedSelectAccountRef = useRef(false);
  const errorRedirectCountRef = useRef(0);
  const insets = useSafeAreaInsets();

  // Force a fresh session on every open
  useEffect(() => {
    if (visible) {
      authCompletedRef.current = false;
      hasResetGoogleRef.current = false;
      hasInjectedApiRef.current = false;
      hasForcedSelectAccountRef.current = false;
      errorRedirectCountRef.current = 0;
      setIsAtGoogle(false);
      setIsConnectingLMS(false);
      setLoading(true);
      setSessionKey((prev) => prev + 1);
    }
  }, [visible]);

  // Fallback handler if live API fails or network drops
  const handleInstantSuccess = (payload?: any) => {
    if (authCompletedRef.current) return;
    authCompletedRef.current = true;

    const userObj = payload?.user || payload?.profile || payload || {};
    const detailedProfile = payload?.profile || {};
    const rawEmail = (userObj.email || detailedProfile.email || '').toLowerCase().trim();

    if (!rawEmail && !userObj.userId && !userObj.studentId && !detailedProfile.studentId) {
      onError('Unable to verify your student session. Please try signing in again.');
      return;
    }

    const resolvedUser = {
      userId: Number(userObj.userId || userObj.id || 0),
      studentId: Number(userObj.studentId || detailedProfile.studentId || 0),
      schoolId: Number(userObj.schoolId || 0),
      fullName: userObj.fullName || userObj.name || detailedProfile.fullName || '',
      email: rawEmail,
      role: (userObj.role || 'student') as 'student',
      token: payload?.accessToken || payload?.token || undefined,
      schoolName: detailedProfile.schoolName || userObj.schoolName || '',
      className: detailedProfile.className || userObj.className || null,
      house: detailedProfile.houseName || userObj.house || null,
      academicYearName: detailedProfile.academicYear || userObj.academicYearName || null,
    };

    console.log('[Auth Source] LOCAL FALLBACK');
    console.log('[Auth User Data]', JSON.stringify(resolvedUser, null, 2));
    console.log('[Auth] Connected to LMS via fallback');

    onSuccess(resolvedUser);
  };

  // Injects fetch('/api/auth/me') inside the authenticated web origin
  const injectFetchProfile = () => {
    if (hasInjectedApiRef.current || authCompletedRef.current) return;
    hasInjectedApiRef.current = true;
    setIsConnectingLMS(true);

    const script = `
      (function() {
        try {
          fetch('/api/auth/me', { credentials: 'include' })
            .then(function(r) {
              if (!r.ok) {
                return r.json().catch(function() { return {}; }).then(function(e) {
                  throw new Error(e.error || ('HTTP ' + r.status));
                });
              }
              return r.json();
            })
            .then(function(d) {
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  type: 'AUTH_SUCCESS_LIVE',
                  payload: d
                }));
              }
            })
            .catch(function(err) {
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  type: 'AUTH_SUCCESS_FALLBACK',
                  error: err.message || 'Fetch failed'
                }));
              }
            });
        } catch(e) {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'AUTH_SUCCESS_FALLBACK',
              error: e.message || 'Script error'
            }));
          }
        }
      })();
      true;
    `;
    webViewRef.current?.injectJavaScript(script);

    // Safety timeout in case fetch hangs indefinitely
    setTimeout(() => {
      if (!authCompletedRef.current) {
        handleInstantSuccess(null);
      }
    }, 12000);
  };

  // Intercept navigation requests BEFORE the page starts rendering
  const handleShouldStartLoadWithRequest = (request: any) => {
    const url = request.url || '';

    // Detect if we have transitioned to Google's official sign-in page
    if (url.includes('accounts.google.com')) {
      setIsAtGoogle(true);
      setIsConnectingLMS(false);

      // Force prompt=select_account at most ONCE per modal session on initial OAuth auth URL
      if (
        !hasForcedSelectAccountRef.current &&
        url.includes('/o/oauth2/v2/auth') &&
        !url.includes('prompt=select_account')
      ) {
        hasForcedSelectAccountRef.current = true;
        const separator = url.includes('?') ? '&' : '?';
        const forcedUrl = `${url}${separator}prompt=select_account`;
        webViewRef.current?.injectJavaScript(`
          window.location.href = '${forcedUrl}';
          true;
        `);
        return false;
      }
    }

    // Detect return to LMS domain after Google authentication
    if (
      url.includes('learn.kreativaglobal.sch.id/api/auth/callback/google') ||
      url.includes('learn.kreativaglobal.sch.id/dashboard') ||
      url.includes('learn.kreativaglobal.sch.id/student') ||
      url.includes('learn.kreativaglobal.sch.id/courses')
    ) {
      setIsConnectingLMS(true);
      setIsAtGoogle(false);
      // Allow navigation so NextAuth session cookies are set on the domain
      return true;
    }

    // If error detected: only AccessDenied means genuine unregistered account
    if (url.includes('error=AccessDenied')) {
      if (!authCompletedRef.current) {
        authCompletedRef.current = true;
        webViewRef.current?.injectJavaScript(`
          window.location.href = '${GOOGLE_LOGOUT_URL}';
          true;
        `);
        setTimeout(() => {
          onError(
            'Your account is not registered. Please contact your school administrator to get access.'
          );
        }, 600);
      }
      return false;
    } else if (url.includes('error=')) {
      // Transient post-logout OAuth error: auto-recover at most once to prevent infinite loops
      if (!authCompletedRef.current && errorRedirectCountRef.current < 1) {
        errorRedirectCountRef.current += 1;
        console.log('[Auth Action] Transient post-logout OAuth error in URL, auto-recovering once...');
        webViewRef.current?.injectJavaScript(`
          window.location.replace('${LOGIN_URL}');
          true;
        `);
      } else if (!authCompletedRef.current) {
        authCompletedRef.current = true;
        onError('Authentication failed. Please try signing in again.');
      }
      return false;
    }

    return true;
  };

  const handleNavigationStateChange = (navState: WebViewNavigation) => {
    const url = navState.url;

    // Detect transition to Google
    if (url.includes('accounts.google.com')) {
      setIsAtGoogle(true);
      setIsConnectingLMS(false);
    }

    // Trigger profile fetch when URL reaches authenticated routes
    if (
      url.includes('learn.kreativaglobal.sch.id/dashboard') ||
      url.includes('learn.kreativaglobal.sch.id/courses') ||
      url.includes('learn.kreativaglobal.sch.id/student')
    ) {
      setIsConnectingLMS(true);
      injectFetchProfile();
      return;
    }

    // Handle authentication error
    if (url.includes('error=AccessDenied')) {
      if (!authCompletedRef.current) {
        authCompletedRef.current = true;
        webViewRef.current?.injectJavaScript(`
          window.location.href = '${GOOGLE_LOGOUT_URL}';
          true;
        `);
        setTimeout(() => {
          onError(
            'Your account is not registered. Please contact your school administrator to get access.'
          );
        }, 600);
      }
    } else if (url.includes('error=')) {
      if (!authCompletedRef.current && errorRedirectCountRef.current < 1) {
        errorRedirectCountRef.current += 1;
        console.log('[Auth Action] Transient post-logout OAuth error in navigation, auto-recovering once...');
        webViewRef.current?.injectJavaScript(`
          window.location.replace('${LOGIN_URL}');
          true;
        `);
      }
    }
  };

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      const isLiveType = data.type === 'AUTH_SUCCESS_LIVE' || data.type === 'AUTH_SUCCESS';
      const payload = data.payload;
      const hasLivePayload = !!(payload && (payload.user || payload.profile || payload.userId || payload.studentId || payload.fullName));

      if (isLiveType && hasLivePayload) {
        const profile = payload?.profile || {};
        const userObj = payload?.user || payload || {};
        const rawEmail = (payload?.email || userObj.email || profile.email || '').toLowerCase().trim();

        if (!rawEmail && !userObj.userId && !userObj.studentId && !profile.studentId) {
          onError('Unable to verify your student session. Please try signing in again.');
          return;
        }

        const resolvedUser = {
          userId: Number(profile.userId || payload?.userId || userObj.userId || userObj.id || 0),
          studentId: Number(profile.studentId || payload?.studentId || userObj.studentId || 0),
          schoolId: Number(payload?.schoolId || userObj.schoolId || profile.schoolId || 0),
          fullName: String(profile.fullName || payload?.fullName || userObj.fullName || userObj.name || ''),
          email: rawEmail,
          role: (payload?.role || userObj.role || 'student') as 'student',
          token: payload?.token || payload?.accessToken || undefined,
          schoolName: String(profile.schoolName || userObj.schoolName || ''),
          className: profile.className || userObj.className || null,
          house: profile.houseName || userObj.house || null,
          academicYearName: profile.academicYear || userObj.academicYearName || null,
        };

        console.log('[Auth Source] LIVE DATABASE (Status 200)');
        console.log('[Auth User Data]', JSON.stringify(resolvedUser, null, 2));
        console.log('[Auth] Connected to LMS successfully!');

        authCompletedRef.current = true;
        onSuccess(resolvedUser);
      } else if (data.type === 'AUTH_SUCCESS_FALLBACK' || !hasLivePayload) {
        console.log('[Auth Source] FALLBACK TRIGGERED (' + (data.error || 'No live payload') + ')');
        handleInstantSuccess(data.payload);
      } else if (data.type === 'AUTH_ERROR') {
        authCompletedRef.current = true;
        onError(
          data.message ||
            'Your account is not registered. Please contact your school administrator to get access.'
        );
      }
    } catch {
      // Ignore unparseable third-party messages
    }
  };

  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) : 44
  );
  const bottomInset = insets.bottom;
  const initialUri = LOGIN_URL;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={[styles.fixedContainer, { paddingTop: topInset, paddingBottom: bottomInset }]}>
        {/* Top bar above WebView so Google's header never clips behind status bar / notch */}
        <View style={styles.modalTopBar}>
          <TouchableOpacity
            style={styles.floatingCloseButton}
            onPress={onClose}
            hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            activeOpacity={0.7}
            accessibilityLabel="Close sign-in window"
          >
            <X size={20} color="#334155" />
          </TouchableOpacity>
        </View>

        {/* Loading Indicator Bar when already on Google */}
        {loading && isAtGoogle && (
          <View style={[styles.loadingContainer, { top: topInset + 44 }]}>
            <ActivityIndicator size="small" color="#4F089F" />
            <Text style={styles.loadingText}>Memuat Google...</Text>
          </View>
        )}

        {/* Seamless connecting overlay: Shown before Google page loads or when returning from Google to verify profile */}
        {(!isAtGoogle || isConnectingLMS) && (
          <View style={[styles.connectingOverlay, { top: topInset + 44, bottom: bottomInset, left: 0, right: 0, zIndex: 100 }]}>
            <ActivityIndicator size="large" color="#4F089F" />
            <Text style={styles.connectingTitle}>
              {isConnectingLMS ? 'Menghubungkan ke Akun Siswa...' : 'Menghubungkan ke Google...'}
            </Text>
            <Text style={styles.connectingSubtitle}>
              {isConnectingLMS ? 'Memverifikasi profil dari sistem sekolah' : 'Memuat halaman akun Google'}
            </Text>
          </View>
        )}

        {/* WebView inside safe-area container */}
        {visible && (
          <SafeWebView
            key={`fixed_screen_${sessionKey}`}
            ref={webViewRef}
            source={{ uri: initialUri }}
            userAgent={CHROME_USER_AGENT}
            originWhitelist={['*']}
            injectedJavaScriptBeforeContentLoaded={INJECTED_JAVASCRIPT}
            injectedJavaScript={INJECTED_JAVASCRIPT}
            onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
            onNavigationStateChange={handleNavigationStateChange}
            onMessage={handleMessage}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            scrollEnabled={true}
            nestedScrollEnabled={true}
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            overScrollMode="never"
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            bounces={false}
            sharedCookiesEnabled={true}
            thirdPartyCookiesEnabled={true}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            style={styles.fixedWebView}
          />
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  fixedContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  modalTopBar: {
    height: 44,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  fixedWebView: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  floatingCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 8,
    backgroundColor: '#F8FAFC',
    gap: 8,
    zIndex: 100,
  },
  loadingText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  connectingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  },
  connectingTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1E293B',
    marginTop: 18,
    fontFamily: 'Cabin-SemiBold',
  },
  connectingSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 6,
    fontFamily: 'AlbertSans-Regular',
  },
});

export default GoogleWebViewModal;
