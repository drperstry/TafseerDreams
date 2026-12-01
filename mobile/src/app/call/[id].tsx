// Live voice call. The screen lives in components/CallScreen(.web).tsx so the web build only
// bundles livekit-client (and only into this route's chunk), never the React Native SDK.
export { default } from "@/components/CallScreen";
