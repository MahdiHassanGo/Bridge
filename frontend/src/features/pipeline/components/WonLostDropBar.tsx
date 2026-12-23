"use client";

import { useDroppable } from "@dnd-kit/core";
import { AnimatePresence, motion } from "motion/react";
import { Trophy, XCircle } from "lucide-react";
import type { PipelineStageColumn } from "@/types/pipeline";

interface WonLostDropBarProps {
  visible: boolean;
  wonStage?: PipelineStageColumn;
  lostStage?: PipelineStageColumn;
}

function DropZone({
  stage,
  variant,
}: {
  stage: PipelineStageColumn;
  variant: "won" | "lost";
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
    data: { type: "stage", stage },
  });

  const isWon = variant === "won";
  return (
    <div
      ref={setNodeRef}
      data-testid={`drop-zone-${variant}`}
      className={`pointer-events-auto flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-3.5 text-sm font-semibold shadow-xl backdrop-blur-md transition-all duration-200 ${
        isWon
          ? isOver
            ? "scale-[1.04] border-emerald-500 bg-emerald-600 text-white shadow-emerald-200/80"
            : "border-emerald-400/90 bg-emerald-50/95 text-emerald-800"
          : isOver
            ? "scale-[1.04] border-rose-500 bg-rose-600 text-white shadow-rose-200/80"
            : "border-rose-400/90 bg-rose-50/95 text-rose-800"
      }`}
    >
      {isWon ? <Trophy className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
      <span>{isWon ? "Drop to mark Won" : "Drop to mark Lost"}</span>
    </div>
  );
}

export function WonLostDropBar({
  visible,
  wonStage,
  lostStage,
}: WonLostDropBarProps) {
  const shouldShow = visible && Boolean(wonStage || lostStage);

  return (
    <AnimatePresence>
      {shouldShow ? (
        <motion.div
          key="won-lost-drop-bar"
          aria-label="Close deal drop zones"
          initial={{ opacity: 0, y: 28, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 450, damping: 30 }}
          className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4"
        >
          <div className="flex w-full max-w-xl gap-3">
            {lostStage ? <DropZone stage={lostStage} variant="lost" /> : null}
            {wonStage ? <DropZone stage={wonStage} variant="won" /> : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
