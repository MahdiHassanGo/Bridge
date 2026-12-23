import { Suspense } from "react";
import LostDashboard from "@/features/lost-deals/Dashboard";

export default function LostDealsPage() {
  return (
    <Suspense fallback={<p>Loading reports?</p>}>
      <LostDashboard />
    </Suspense>
  );
}
