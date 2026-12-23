import { Suspense } from "react";
import { ChatToLead } from "@/features/chat-to-lead/components/ChatToLead";

export default function ChatToLeadPage() {
  return (
    <Suspense>
      <ChatToLead />
    </Suspense>
  );
}
