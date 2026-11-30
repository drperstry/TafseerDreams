import { router } from "expo-router";

/** Route a tapped notification to the right screen. */
export function routeFromNotificationData(data: Record<string, any> | undefined) {
  if (!data) return;
  switch (data.type) {
    case "message":
      return router.push(`/chat/${data.conversation_id}`);
    case "call":
      return router.push(`/call/${data.conversation_id}`);
    case "order":
      return data.conversation_id ? router.push(`/chat/${data.conversation_id}`) : router.push("/orders");
    case "offer":
      return router.push(`/mofaser/${data.mofaser_id}?offer=${data.offer_id}`);
    case "story":
      return router.push(`/stories/${data.story_id}`);
    case "complaint":
      return router.push(`/complaints/${data.complaint_id}`);
    case "bank_transfer":
      return router.push("/admin/orders");
    default:
      return router.push("/notifications");
  }
}
