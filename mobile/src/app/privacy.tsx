import { LegalDoc } from "@/components/LegalDoc";

// Public route (/privacy): outside the protected groups so stores and the web can link it.
export default function Privacy() {
  return <LegalDoc kind="privacy" />;
}
