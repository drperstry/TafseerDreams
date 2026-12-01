import { router } from "expo-router";

/** Route a tapped notification to the right screen (navigate: no duplicate if it is already open). */
export function routeFromNotificationData(data: Record<string, any> | undefined) {
  if (!data) return;
  switch (data.type) {
    case "message":
      return router.navigate(`/chat/${data.conversation_id}`);
    case "call":
      return router.navigate(`/call/${data.conversation_id}`);
    case "order":
      return data.conversation_id ? router.navigate(`/chat/${data.conversation_id}`) : router.navigate("/orders");
    case "offer":
      return router.navigate(`/mofaser/${data.mofaser_id}?offer=${data.offer_id}`);
    case "public_dream":
      return router.navigate(`/feed/${data.post_id}`);
    case "story":
      return router.navigate(`/stories/${data.story_id}`);
    case "complaint":
      return router.navigate(`/complaints/${data.complaint_id}`);
    case "bank_transfer":
      return router.navigate("/admin/orders");
    default:
      return router.navigate("/notifications");
  }
}
