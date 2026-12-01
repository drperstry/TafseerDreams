// App path for a notification's `data`, sent as `url` in web push payloads.
// Mirror of mobile/src/lib/notification-path.ts (tests/notification-path.test.ts keeps them in sync).
export function notificationPath(data: Record<string, unknown> | null | undefined): string {
  switch (data?.type) {
    case "message":
      return `/chat/${data.conversation_id}`;
    case "call":
      return `/call/${data.conversation_id}`;
    case "order":
      return data.conversation_id ? `/chat/${data.conversation_id}` : "/orders";
    case "offer":
      return `/mofaser/${data.mofaser_id}?offer=${data.offer_id}`;
    case "public_dream":
      return `/feed/${data.post_id}`;
    case "story":
      return `/stories/${data.story_id}`;
    case "complaint":
      return `/complaints/${data.complaint_id}`;
    case "reassign":
      return `/order/new?reassign=${data.order_id}`;
    case "bank_transfer":
      return "/admin/orders";
    case "report":
      return "/admin/users?tab=reports";
    default:
      return "/notifications";
  }
}
