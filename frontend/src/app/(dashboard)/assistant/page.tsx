import { Suspense } from "react";
import { Assistant } from "@/features/chatbot/components/Assistant";

export default function AssistantPage() {
  return (
    <Suspense>
      <Assistant />
    </Suspense>
  );
}
