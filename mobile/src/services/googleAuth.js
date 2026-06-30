// Native (Android/iOS): real Google Sign-In SDK.
// A matching googleAuth.web.js stub is used automatically on web, where the
// native module doesn't exist — web users sign in with email/password.
export { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
export const isGoogleAvailable = true;
