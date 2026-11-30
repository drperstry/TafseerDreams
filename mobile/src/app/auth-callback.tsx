import { Redirect } from "expo-router";

/** Landing route for the Google sign-in redirect (tafseer://auth-callback) if the OS opens the app with it. */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
