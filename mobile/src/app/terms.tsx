import { LegalDoc } from "@/components/LegalDoc";

// Public route (/terms): outside the protected groups so stores and the web can link it.
export default function Terms() {
  return <LegalDoc kind="terms" />;
}
