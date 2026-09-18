import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { getUnreadCount, getMe } from '../services/api';
import haptics from '../utils/haptics';
import { getToken, clearToken } from '../utils/tokenStore';
import { registerForPush, onNotificationTap, getInitialNotificationData } from '../utils/push';
import { connectSocket } from '../services/socket';

import SplashScreen from '../screens/SplashScreen';
import OnboardingScreen from '../screens/OnboardingScreen';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import InterestsScreen from '../screens/InterestsScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import WorldMapScreen from '../screens/WorldMapScreen';
import TrendingScreen from '../screens/TrendingScreen';
import RecordDreamScreen from '../screens/RecordDreamScreen';
import RedditFeedScreen from '../screens/RedditFeedScreen';
import CreatePostScreen from '../screens/CreatePostScreen';
import PostDetailScreen from '../screens/PostDetailScreen';
import TopDreamsScreen from '../screens/TopDreamsScreen';
import SavedScreen from '../screens/SavedScreen';
import MessageRequestsScreen from '../screens/MessageRequestsScreen';
import MatchesScreen from '../screens/MatchesScreen';
import HelpSupportScreen from '../screens/HelpSupportScreen';
import FaqScreen from '../screens/FaqScreen';
import FeedbackScreen from '../screens/FeedbackScreen';
import AboutScreen from '../screens/AboutScreen';
import MessagesScreen from '../screens/MessagesScreen';
import ChatScreen from '../screens/ChatScreen';
import ProfileScreen from '../screens/ProfileScreen';
import DreamResultScreen from '../screens/DreamResultScreen';
import CompleteProfileScreen from '../screens/CompleteProfileScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import DreamReportScreen from '../screens/DreamReportScreen';
import SearchScreen from '../screens/SearchScreen';
import FollowListScreen from '../screens/FollowListScreen';
import CoinStoreScreen from '../screens/CoinStoreScreen';
import TransactionHistoryScreen from '../screens/TransactionHistoryScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import SettingsScreen from '../screens/SettingsScreen';
import AccountSecurityScreen from '../screens/AccountSecurityScreen';
import UserProfileScreen from '../screens/UserProfileScreen';
import ConnectionsScreen from '../screens/ConnectionsScreen';
import AdminHomeScreen from '../screens/admin/AdminHomeScreen';
import ManagementHomeScreen from '../screens/management/ManagementHomeScreen';
import SupportScreen from '../screens/SupportScreen';

import { setNavigationRef } from '../services/api';
import { colors, borderRadius } from '../utils/theme';

const Stack = createStackNavigator();
const Tab   = createBottomTabNavigator();

// ── Header right: bell + profile ──────────────────────────────────────────
const HeaderRight = ({ navigation }) => {
  const [unread, setUnread] = useState(0);
  const timerRef = useRef(null);

  const fetchCount = async () => {
    try {
      const token = await getToken();
      if (!token) return;
      const { data } = await getUnreadCount();
      setUnread(data.count || 0);
    } catch (_) {}
  };

  useEffect(() => {
    fetchCount();
    timerRef.current = setInterval(fetchCount, 30000); // poll every 30s
    const unsub = navigation.addListener('focus', fetchCount);
    return () => { clearInterval(timerRef.current); unsub(); };
  }, []);

  return (
    <View style={nav.headerRight}>
      <TouchableOpacity style={nav.headerBtn} onPress={() => navigation.navigate('Notifications')} activeOpacity={0.8}>
        <Ionicons name="notifications-outline" size={24} color={colors.accent} />
        {unread > 0 && (
          <View style={nav.bellBadge}>
            <Text style={nav.bellBadgeTxt}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
};

// ── Centre record tab button ───────────────────────────────────────────────
const RecordTabButton = ({ children, onPress }) => {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const handlePress = () => {
    haptics.medium();
    scale.value = withSpring(0.88, {}, () => { scale.value = withSpring(1); });
    onPress();
  };
  return (
    <TouchableOpacity onPress={handlePress} style={nav.recordOuter} activeOpacity={0.9}>
      <Animated.View style={[nav.recordInner, animStyle]}>
        <LinearGradient
          colors={['#a855f7', '#7c3aed', '#ec4899']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={nav.recordGrad}
        >
          <Ionicons name="mic" size={26} color="#fff" />
        </LinearGradient>
      </Animated.View>
    </TouchableOpacity>
  );
};

// ── Tab icon helper ────────────────────────────────────────────────────────
const TAB_ICONS = {
  Feed:     ['play-circle',    'play-circle-outline'],
  Map:      ['earth',          'earth-outline'],
  Record:   ['mic',            'mic-outline'],
  Messages: ['chatbubbles',    'chatbubbles-outline'],
  Profile:  ['person',         'person-outline'],
};

function MainTabs({ navigation: rootNav }) {
  useEffect(() => {
    // Register this device for push + open the real-time socket.
    registerForPush();
    connectSocket();
    // Pull the freshest profile so server-side changes (e.g. an admin editing
    // this user's username/email) show up, and force logout if banned.
    (async () => {
      try {
        const { data } = await getMe();
        if (data?.user) {
          if (data.user.account_status && data.user.account_status !== 'active') {
            await clearToken(); await AsyncStorage.removeItem('user');
            rootNav?.reset?.({ index: 0, routes: [{ name: 'Login' }] });
            return;
          }
          const raw = await AsyncStorage.getItem('user');
          const prev = raw ? JSON.parse(raw) : {};
          await AsyncStorage.setItem('user', JSON.stringify({ ...prev, ...data.user }));
        }
      } catch (_) {}
    })();
    // Deep-link a tapped notification to the exact screen its payload points to.
    const routeFromPush = (data) => {
      if (!data || !rootNav) return;
      try {
        const t = data.type;
        if ((t === 'like' || t === 'comment') && data.dreamId) {
          rootNav.navigate('PostDetail', { postId: data.dreamId });
        } else if (t === 'dm' && data.from) {
          rootNav.navigate('Chat', { match: { matched_user_id: data.from, matched_username: data.fromName || '', matched_symbols: [] } });
        } else if (t === 'support') {
          rootNav.navigate('Support');
        } else if (t === 'weekly_report') {
          rootNav.navigate('DreamReport');
        } else if (t === 'reminder') {
          // Straight into Record. The whole point of the morning reminder is to
          // catch a dream before it fades — landing on Notifications instead
          // would cost the seconds the dream is still there for.
          rootNav.navigate('MainTabs', { screen: 'Record' });
        } else {
          rootNav.navigate('Notifications'); // follow / announcement / campaign / fallback
        }
      } catch (_) {}
    };
    const unsub = onNotificationTap(routeFromPush);
    // Also handle a tap that cold-started the app from a killed state.
    getInitialNotificationData().then((d) => { if (d) routeFromPush(d); });
    return unsub;
  }, []);

  return (
    <Tab.Navigator
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={({ route, navigation }) => ({
        headerShown: true,
        headerStyle: { backgroundColor: colors.background, elevation: 0, shadowOpacity: 0 },
        headerTintColor: colors.text,
        headerRight: () => <HeaderRight navigation={rootNav || navigation} />,
        headerRightContainerStyle: { paddingRight: 8 },
        tabBarStyle: nav.tabBar,
        tabBarShowLabel: false,
        tabBarActiveTintColor: '#c4b5fd',
        tabBarInactiveTintColor: '#6b6b8a',
        tabBarBackground: () => (
          <View style={StyleSheet.absoluteFill}>
            <LinearGradient
              colors={['rgba(20,12,40,0.96)', 'rgba(8,7,16,0.99)']}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['transparent', 'rgba(139,92,246,0.5)', 'transparent']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={nav.tabTopLine}
            />
          </View>
        ),
        tabBarIcon: ({ focused, color }) => {
          const [active, inactive] = TAB_ICONS[route.name] || ['ellipse', 'ellipse-outline'];
          return (
            <View style={[nav.iconWrap, focused && nav.iconWrapActive]}>
              <Ionicons name={focused ? active : inactive} size={22} color={color} />
              {focused && <View style={nav.activeDot} />}
            </View>
          );
        },
      })}
    >
      <Tab.Screen name="Feed"     component={RedditFeedScreen}  options={{ title: 'Dream Feed', headerShown: false }} />
      <Tab.Screen name="Map"      component={WorldMapScreen}    options={{ title: 'Dream Map' }} />
      <Tab.Screen
        name="Record"
        component={RecordDreamScreen}
        options={{
          title: 'Record',
          // The screen draws its own header ("Speak your dream before it
          // fades"), so the stack header stacked a second, redundant "Record"
          // bar above it. Feed and Profile already opt out for the same reason;
          // Map and Messages keep theirs because the bar IS their only title.
          headerShown: false,
          tabBarButton: (props) => <RecordTabButton {...props} />,
        }}
      />
      <Tab.Screen name="Messages" component={MessagesScreen}    options={{ title: 'Messages' }} />
      <Tab.Screen name="Profile"  component={ProfileScreen}     options={{ title: 'Profile', headerShown: false }} />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  return (
    <NavigationContainer
      ref={(nav) => setNavigationRef(nav)}
      theme={{
        dark: true,
        colors: {
          primary: '#8b5cf6',
          background: colors.background,
          card: colors.background,
          text: colors.text,
          border: 'transparent',
          notification: '#8b5cf6',
        },
      }}
    >
      <Stack.Navigator screenOptions={{ headerShown: false, cardStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="Splash"      component={SplashScreen} />
        <Stack.Screen name="Onboarding"  component={OnboardingScreen} />
        <Stack.Screen name="Login"       component={LoginScreen} />
        <Stack.Screen name="Register"    component={RegisterScreen}   options={{ headerShown: false }} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Interests"   component={InterestsScreen}  options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="MainTabs"    component={MainTabs} />
        <Stack.Screen name="Profile"     component={ProfileScreen}    options={{ headerShown: false }} />
        <Stack.Screen name="Chat"        component={ChatScreen}       options={{ headerShown: false }} />
        <Stack.Screen name="DreamResult"      component={DreamResultScreen}     options={{ headerShown: false }} />
        <Stack.Screen name="CompleteProfile"   component={CompleteProfileScreen}   options={{ headerShown: false }} />
        <Stack.Screen name="Notifications"     component={NotificationsScreen}     options={{ headerShown: false }} />
        <Stack.Screen name="DreamReport"       component={DreamReportScreen}       options={{ headerShown: false }} />
        <Stack.Screen name="Search"            component={SearchScreen}            options={{ headerShown: false }} />
        <Stack.Screen name="FollowList"        component={FollowListScreen}        options={{ headerShown: false }} />
        <Stack.Screen name="CoinStore"         component={CoinStoreScreen}         options={{ headerShown: false }} />
        <Stack.Screen name="TransactionHistory" component={TransactionHistoryScreen} options={{ headerShown: false }} />
        <Stack.Screen name="EditProfile"       component={EditProfileScreen}       options={{ headerShown: false }} />
        <Stack.Screen name="Settings"          component={SettingsScreen}          options={{ headerShown: false }} />
        <Stack.Screen name="AccountSecurity"   component={AccountSecurityScreen}    options={{ headerShown: false }} />
        <Stack.Screen name="UserProfile"       component={UserProfileScreen}       options={{ headerShown: false }} />
        <Stack.Screen name="Connections"       component={ConnectionsScreen}       options={{ headerShown: false }} />
        <Stack.Screen name="AdminHome"          component={AdminHomeScreen}         options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="ManagementHome"     component={ManagementHomeScreen}    options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="Support"            component={SupportScreen}           options={{ headerShown: false }} />
        <Stack.Screen name="CreatePost"         component={CreatePostScreen}        options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="PostDetail"         component={PostDetailScreen}        options={{ headerShown: false }} />
        <Stack.Screen name="TopDreams"          component={TopDreamsScreen}         options={{ headerShown: false }} />
        <Stack.Screen name="Saved"              component={SavedScreen}             options={{ headerShown: false }} />
        <Stack.Screen name="MessageRequests"    component={MessageRequestsScreen}   options={{ headerShown: false }} />
        <Stack.Screen name="Matches"            component={MatchesScreen}           options={{ headerShown: false }} />
        <Stack.Screen name="HelpSupport"        component={HelpSupportScreen}       options={{ headerShown: false }} />
        <Stack.Screen name="Faq"                component={FaqScreen}               options={{ headerShown: false }} />
        <Stack.Screen name="Feedback"           component={FeedbackScreen}          options={{ headerShown: false }} />
        <Stack.Screen name="About"              component={AboutScreen}             options={{ headerShown: false }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const nav = StyleSheet.create({
  tabBar: {
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    elevation: 0,
    height: Platform.OS === 'ios' ? 86 : 64,
    paddingTop: Platform.OS === 'ios' ? 12 : 6,
    paddingBottom: Platform.OS === 'ios' ? 22 : 10,
  },
  tabTopLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
  iconWrap: {
    width: 46,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  iconWrapActive: {
    backgroundColor: 'rgba(139,92,246,0.16)',
  },
  activeDot: {
    position: 'absolute',
    bottom: -3,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#c4b5fd',
    shadowColor: '#a78bfa',
    shadowOpacity: 1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  recordOuter: {
    top: -18,
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#a855f7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.9,
    shadowRadius: 16,
    elevation: 14,
    borderWidth: 2.5,
    borderColor: 'rgba(196,181,253,0.7)',
  },
  recordGrad: {
    width: '100%',
    height: '100%',
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  headerBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 6,
    right: 4,
    backgroundColor: '#ec4899',
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  bellBadgeTxt: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '900',
  },
});
