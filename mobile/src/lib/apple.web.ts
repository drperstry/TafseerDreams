/** Web: Sign in with Apple is offered on iOS only (native sheet); the button is hidden here. */
export async function appleSignInAvailable(): Promise<boolean> {
  return false;
}

export async function signInWithApple(): Promise<boolean> {
  throw new Error("Sign in with Apple is available in the iOS app");
}
