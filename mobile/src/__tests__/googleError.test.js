import { googleSignInError, CANCELLED } from '../utils/googleError';

// Mirrors the shape @react-native-google-signin exports.
const statusCodes = {
  SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
  IN_PROGRESS: 'IN_PROGRESS',
  PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
};

describe('googleSignInError', () => {
  it('stays silent when the person backed out', () => {
    expect(googleSignInError({ code: 'SIGN_IN_CANCELLED' }, statusCodes)).toBe(CANCELLED);
    expect(googleSignInError({ code: 'IN_PROGRESS' }, statusCodes)).toBe(CANCELLED);
  });

  // The whole reason this helper exists: a signing-certificate mismatch used to
  // read the same as any other failure, so it went undiagnosed for days.
  it('names a signing-certificate mismatch instead of blaming the person', () => {
    const named = googleSignInError({ code: 'DEVELOPER_ERROR' }, statusCodes);
    const numeric = googleSignInError({ code: 10 }, statusCodes);
    expect(named).toMatch(/isn’t set up for this version/);
    expect(numeric).toBe(named);                      // same cause, same message
    expect(named).toMatch(/email and password/);      // and a way forward
  });

  it('explains missing Play Services', () => {
    expect(googleSignInError({ code: 'PLAY_SERVICES_NOT_AVAILABLE' }, statusCodes))
      .toMatch(/Play Services/);
  });

  it('tells someone with no account to create one', () => {
    expect(googleSignInError({ response: { status: 404 } }, statusCodes)).toMatch(/create one first/);
  });

  it('prefers what the server said', () => {
    expect(googleSignInError({ response: { data: { error: 'That account is suspended.' } } }, statusCodes))
      .toBe('That account is suspended.');
  });

  it('carries the code when it does not recognise the failure', () => {
    expect(googleSignInError({ code: 'SOMETHING_NEW' }, statusCodes)).toMatch(/\(SOMETHING_NEW\)/);
  });

  it('survives an error with nothing useful on it', () => {
    expect(typeof googleSignInError(undefined, statusCodes)).toBe('string');
    expect(googleSignInError({}, statusCodes)).not.toMatch(/undefined|null/);
  });
});
