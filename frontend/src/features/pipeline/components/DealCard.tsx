"use client";

import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  defaultAnimateLayoutChanges,
  useSortable,
  type AnimateLayoutChanges,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "motion/react";
import {
  ArrowRight,
  Calendar,
  ExternalLink,
  MoreHorizontal,
  Trophy,
  XCircle,
} from "lucide-react";
import type { PipelineDealCard, PipelineStageColumn } from "@/types/pipeline";
import { formatMoney, formatShortDate, getInitials } from "../api";

interface DealCardProps {
  deal: PipelineDealCard;
  stages: PipelineStageColumn[];
  onOpen: (dealId: string) => void;
  onMoveRequest: (deal: PipelineDealCard, targetStageId: string) => void;
  isOverlay?: boolean;
}

const animateLayoutChanges: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true });

function DealCardComponent({
  deal,
  stages,
  onOpen,
  onMoveRequest,
  isOverlay = false,
}: DealCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: deal.id,
    data: { type: "deal", deal, stageId: deal.stage_id },
    disabled: isOverlay || menuOpen,
    animateLayoutChanges,
    transition: {
      duration: 200,
      easing: "cubic-bezier(0.2, 0, 0, 1)",
    },
  });

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }
    function handleScrollOrResize() {
      setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [menuOpen]);

  const toggleMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 192;
      const estimatedHeight = 260;
      const left = Math.max(
        8,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
      );
      if (window.innerHeight - rect.bottom >= estimatedHeight) {
        setMenuPos({ top: rect.bottom + 6, left });
      } else {
        setMenuPos({ bottom: window.innerHeight - rect.top + 6, left });
      }
    } else {
      setMenuPos({ top: 16, left: 16 });
    }
    setMenuOpen(true);
  };

  const style = isOverlay
    ? undefined
    : {
        transform: CSS.Translate.toString(transform),
        transition,
      };

  const openStages = stages.filter(
    (s) => s.stage_type === "open" && s.id !== deal.stage_id,
  );
  const wonStage = stages.find((s) => s.stage_type === "won");
  const lostStage = stages.find((s) => s.stage_type === "lost");

  return (
    <article
      ref={isOverlay ? undefined : setNodeRef}
      style={style}
      data-testid={`deal-card-${deal.id}`}
      {...(isOverlay ? {} : attributes)}
      {...(isOverlay ? {} : listeners)}
      onClick={() => {
        if (!menuOpen && !isOverlay) {
          onOpen(deal.id);
        }
      }}
      className={`group relative cursor-grab rounded-lg px-3 py-2.5 transition-all duration-200 select-none active:cursor-grabbing ${
        isDragging
          ? "border border-transparent bg-transparent shadow-none"
          : isOverlay
            ? "border border-slate-200/80 bg-white shadow-[0_22px_38px_-10px_rgba(18,41,54,0.28),0_8px_16px_-6px_rgba(18,41,54,0.14)]"
            : "border border-transparent bg-white shadow-[0_1px_1px_rgba(18,41,54,0.16),0_0_1px_rgba(18,41,54,0.12)] hover:border-slate-300 hover:shadow-[0_4px_10px_rgba(18,41,54,0.12)]"
      }`}
    >
      {isDragging ? (
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
          className="pointer-events-none absolute inset-0 rounded-lg bg-ink/10"
        />
      ) : null}
      <div className={isDragging ? "opacity-0" : undefined}>
        {/* Optional thin label pill for stale deals */}
        {deal.is_rotting ? (
          <div className="mb-1.5 flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-1 w-8 rounded-full bg-amber-400"
            />
          </div>
        ) : null}

        {/* Row 1: Title + contextual ⋯ menu */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-[13px] leading-snug font-semibold tracking-tight text-slate-900 transition-colors group-hover:text-blue-700">
            {deal.title}
          </h3>

          {!isOverlay ? (
            <div
              className="relative shrink-0"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                ref={buttonRef}
                type="button"
                aria-label={`Actions for ${deal.title}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={toggleMenu}
                className={`rounded-md p-1 text-slate-400 transition-all hover:bg-slate-100 hover:text-slate-900 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  menuOpen
                    ? "bg-slate-100 text-slate-700 opacity-100"
                    : "opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                }`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {menuOpen && menuPos && typeof document !== "undefined"
                ? createPortal(
                    <div
                      ref={menuRef}
                      role="menu"
                      style={menuPos}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="fixed z-50 w-48 rounded-xl border border-slate-200 bg-white py-1 text-xs shadow-xl"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpen(deal.id);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                        View & edit details
                      </button>

                      {openStages.length > 0 ? (
                        <>
                          <div className="my-1 border-t border-slate-100" />
                          <p className="px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                            Move to stage
                          </p>
                          {openStages.map((stage) => (
                            <button
                              key={stage.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuOpen(false);
                                onMoveRequest(deal, stage.id);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                            >
                              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                              <span className="truncate">{stage.name}</span>
                            </button>
                          ))}
                        </>
                      ) : null}

                      {wonStage || lostStage ? (
                        <div className="my-1 border-t border-slate-100" />
                      ) : null}

                      {wonStage && deal.status !== "won" ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            onMoveRequest(deal, wonStage.id);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-medium text-emerald-700 hover:bg-emerald-50"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          Mark Won
                        </button>
                      ) : null}

                      {lostStage && deal.status !== "lost" ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            onMoveRequest(deal, lostStage.id);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Mark Lost
                        </button>
                      ) : null}
                    </div>,
                    document.body,
                  )
                : null}
            </div>
          ) : null}
        </div>

        {/* Row 2: Customer · Company */}
        {deal.customer || deal.company ? (
          <p className="mt-1 truncate text-xs text-slate-500">
            {[deal.customer, deal.company].filter(Boolean).join(" · ")}
          </p>
        ) : null}

        {/* Row 3: Value + micro-badges + 24px circular owner avatar */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold tabular-nums text-slate-900">
            {formatMoney(deal.amount, deal.currency)}
          </span>

          <div className="flex items-center gap-1.5">
            {deal.is_rotting ? (
              <span
                title={`Stale for ${deal.days_in_stage} days`}
                className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-amber-800"
              >
                {deal.days_in_stage}d
              </span>
            ) : deal.expected_close_date ? (
              <span
                title={`Expected close: ${formatShortDate(deal.expected_close_date)}`}
                className="inline-flex items-center gap-1 rounded bg-slate-100/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-slate-500"
              >
                <Calendar className="h-2.5 w-2.5" />
                {formatShortDate(deal.expected_close_date).replace(/ \d{4}$/, "")}
              </span>
            ) : (
              <span className="text-[10px] tabular-nums text-slate-400">
                {deal.days_in_stage === 0 ? "Today" : `${deal.days_in_stage}d`}
              </span>
            )}

            <span
              title={deal.owner ?? "Unassigned"}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900/5 text-[10px] font-semibold text-slate-700"
            >
              {getInitials(deal.owner)}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

export const DealCard = memo(DealCardComponent);
