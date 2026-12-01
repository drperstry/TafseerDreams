import { FeedList } from "@/components/feed";

/** Admin review queue for the public feed (oldest first). */
export default function AdminFeedReview() {
  return <FeedList status="pending" />;
}
