import { Platform } from "react-native";
import { Landing } from "@/components/Landing";
import { SignIn } from "@/components/SignIn";

/** Signed-out `/`: the public landing page on the web, sign-in straight away in the apps. */
export default function Home() {
  return Platform.OS === "web" ? <Landing /> : <SignIn />;
}
