import { useLocalSearchParams } from "expo-router";
import { StoriesList } from "@/components/stories";

export default function MofaserStories() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StoriesList mofaserId={id} />;
}
