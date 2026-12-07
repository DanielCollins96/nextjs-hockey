// Loads and configures Amplify on demand. See lib/amplify-client.js.
let pending;

export function loadAmplify() {
  if (!pending) {
    pending = import("./amplify-client").catch((error) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

// Amplify keeps the Cognito session under keys starting with this prefix: in
// cookies when configured with ssr: true, in localStorage otherwise. With neither
// present nobody is signed in, and the auth context can skip loading Amplify.
const SESSION_PREFIX = "CognitoIdentityServiceProvider.";

export function hasStoredSession() {
  if (typeof window === "undefined") return false;
  try {
    if (document.cookie.split(/;\s*/).some((part) => part.startsWith(SESSION_PREFIX))) {
      return true;
    }
    for (let index = 0; index < window.localStorage.length; index += 1) {
      if (window.localStorage.key(index)?.startsWith(SESSION_PREFIX)) return true;
    }
  } catch {
    // Storage can be blocked (private mode, sandboxed frames): assume a session
    // might exist and let Amplify decide.
    return true;
  }
  return false;
}
