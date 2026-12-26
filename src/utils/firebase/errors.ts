export function formatAuthError(err: any): string {
  if (!err) return 'An unexpected error occurred.';

  const code = err.code || '';
  const msg = err.message || '';

  if (code === 'auth/configuration-not-found' || msg.includes('auth/configuration-not-found') || msg.includes('CONFIGURATION_NOT_FOUND')) {
    return "Firebase Authentication is not enabled in your Firebase project. In your Firebase Console (mentora-932c5), navigate to 'Build' > 'Authentication', click 'Get started', and enable 'Email/Password' under the 'Sign-in method' tab.";
  }

  if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
    return "This sign-in method is disabled. Please enable 'Email/Password' or 'Google' in Firebase Console > Authentication > Sign-in method.";
  }

  if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
    const domain = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `This domain (${domain}) is not authorized for OAuth. Add '${domain}' in Firebase Console > Authentication > Settings > Authorized domains.`;
  }

  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || msg.includes('invalid-credential')) {
    return "Invalid email or password. Please verify your credentials or create an account if you haven't registered yet.";
  }

  if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
    return "An account with this email already exists. Please sign in instead.";
  }

  if (code === 'auth/weak-password' || msg.includes('weak-password')) {
    return "Password is too weak. Please use at least 6 characters.";
  }

  if (code === 'auth/invalid-email' || code === 'auth/missing-email' || msg.includes('invalid-email')) {
    return "Please enter a valid email address.";
  }

  if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
    return "Too many attempts. Please wait a moment before requesting another email.";
  }

  if (
    code === 'auth/expired-action-code' ||
    code === 'auth/invalid-action-code' ||
    msg.includes('expired-action-code') ||
    msg.includes('invalid-action-code')
  ) {
    return "This password reset link is invalid or has expired. Please request a new one.";
  }

  if (code === 'auth/api-key-not-valid' || msg.includes('api-key-not-valid') || msg.includes('API_KEY_NOT_VALID')) {
    return "Firebase API key is missing or invalid. In your production hosting (e.g., Vercel), ensure NEXT_PUBLIC_FIREBASE_API_KEY is configured in Project Settings > Environment Variables, then redeploy.";
  }

  if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
    return "Sign-in popup was closed before completing authentication.";
  }

  return msg || 'Authentication failed. Please try again.';
}
