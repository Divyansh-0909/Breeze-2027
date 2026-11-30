"use client";

function Bone({ className }: { className: string }) {
  return (
    <div
      className={`animate-pulse rounded bg-neutral-800/60 ${className}`}
      aria-hidden="true"
    />
  );
}

export default function PaymentsDashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-8">
      <div className="space-y-5">
        {/* Header skeleton */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Bone className="h-[22px] w-48" />
            <Bone className="mt-1.5 h-[14px] w-72 max-w-full" />
          </div>
          <Bone className="admin-squircle-sm h-[34px] w-[78px] bg-neutral-800/50" />
        </div>

        {/* Stats strip skeleton */}
        <div
          className="admin-squircle-card flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3"
          style={{ background: "#141414", border: "1px solid #1e1e1e" }}
        >
          <div>
            <Bone className="h-2.5 w-24" />
            <Bone className="mt-1.5 h-5 w-32" />
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <Bone className="h-2.5 w-14" />
            <Bone className="mt-1.5 h-6 w-10" />
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <Bone className="h-2.5 w-20" />
            <Bone className="mt-1.5 h-6 w-10" />
          </div>
          <div className="hidden h-8 w-px bg-[#1e1e1e] sm:block" />
          <div>
            <Bone className="h-2.5 w-16" />
            <Bone className="mt-1.5 h-6 w-10" />
          </div>
        </div>

        {/* Bento Grid Skeleton */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)] lg:items-stretch">
          {/* Left Panel: Payment Queue */}
          <section
            className="admin-squircle-panel flex min-w-0 flex-col p-5"
            style={{ background: "#141414", border: "1px solid #1e1e1e" }}
          >
            {/* Queue header + tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Bone className="h-[18px] w-32" />
              <div
                className="admin-squircle-sm flex items-center gap-1 p-0.5"
                style={{ background: "#0f0f0f", border: "1px solid #1e1e1e" }}
              >
                {[44, 58, 52, 62].map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 px-3 py-1.5"
                  >
                    <div
                      className="h-3 animate-pulse rounded bg-neutral-800/50"
                      style={{ width: `${w - 16}px` }}
                    />
                    <Bone className="h-4 w-5 rounded-full bg-neutral-800/40" />
                  </div>
                ))}
              </div>
            </div>

            {/* Action buttons row */}
            <div className="mt-3.5 flex flex-wrap gap-2">
              <Bone className="admin-squircle-sm h-[32px] w-40 bg-neutral-800/45" />
              <Bone className="admin-squircle-sm h-[32px] w-36 bg-neutral-800/45" />
            </div>

            {/* Inner queue table matching Transactions page style */}
            <div
              className="admin-squircle-card mt-4 overflow-hidden"
              style={{ border: "1px solid #1e1e1e", background: "#0d0d0d" }}
            >
              {/* Header row */}
              <div
                className="grid grid-cols-[1.35fr_0.95fr_1.35fr_0.65fr_0.7fr] gap-3 px-4 py-2.5"
                style={{
                  background: "#141414",
                  borderBottom: "1px solid #1e1e1e",
                }}
              >
                <Bone className="h-2.5 w-20" />
                <Bone className="h-2.5 w-16" />
                <Bone className="h-2.5 w-24" />
                <Bone className="ml-auto h-2.5 w-14" />
                <Bone className="ml-auto h-2.5 w-14" />
              </div>

              {/* Order rows */}
              {[
                { ref: 112, name: 88, email: 132, acc: 108, status: 112, utr: 86 },
                { ref: 104, name: 96, email: 118, acc: 96, status: 98, utr: 78 },
                { ref: 118, name: 76, email: 126, acc: 104, status: 106, utr: 92 },
                { ref: 108, name: 92, email: 112, acc: 92, status: 94, utr: 80 },
                { ref: 114, name: 84, email: 124, acc: 100, status: 110, utr: 84 },
              ].map((row, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[1.35fr_0.95fr_1.35fr_0.65fr_0.7fr] items-start gap-3 px-4 py-3.5"
                  style={{ borderBottom: "1px solid #1a1a1a" }}
                >
                  <div>
                    <div
                      className="h-3.5 animate-pulse rounded bg-neutral-800/70"
                      style={{ width: `${row.ref}px` }}
                    />
                    <div
                      className="mt-1.5 h-3 animate-pulse rounded bg-neutral-800/45"
                      style={{ width: `${row.name}px` }}
                    />
                    <div
                      className="mt-1 h-2.5 animate-pulse rounded bg-neutral-800/35"
                      style={{ width: `${row.email}px` }}
                    />
                  </div>
                  <div>
                    <div
                      className="h-3 animate-pulse rounded bg-neutral-800/50"
                      style={{ width: `${row.acc}px` }}
                    />
                  </div>
                  <div>
                    <div
                      className="h-5 animate-pulse rounded-full bg-neutral-800/60"
                      style={{ width: `${row.status}px` }}
                    />
                    <div
                      className="mt-2 h-2.5 animate-pulse rounded bg-neutral-800/40"
                      style={{ width: `${row.utr}px` }}
                    />
                    <Bone className="mt-1.5 h-2.5 w-24 bg-neutral-800/30" />
                  </div>
                  <div className="flex justify-end">
                    <Bone className="h-3.5 w-11 bg-neutral-800/65" />
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <Bone className="h-3 w-16 bg-neutral-800/50" />
                    <Bone className="h-3 w-20 bg-neutral-800/40" />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-auto flex items-center justify-between pt-3">
              <Bone className="h-3 w-32 bg-neutral-800/40" />
              <Bone className="h-3 w-24 bg-neutral-800/35" />
            </div>
          </section>

          {/* Right Column: 2 Stacked Panels */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* Top Right Panel: Receiving Accounts (collapsed active card) */}
            <section
              className="admin-squircle-panel min-w-0 p-5"
              style={{ background: "#141414", border: "1px solid #1e1e1e" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Bone className="h-[18px] w-36" />
                <div className="flex items-center gap-1.5">
                  <Bone className="admin-squircle-sm h-[30px] w-28 bg-neutral-800/45" />
                  <Bone className="admin-squircle-sm h-[30px] w-[30px] bg-neutral-800/45" />
                </div>
              </div>

              <div
                className="admin-squircle-card mt-3.5 space-y-2.5 p-3.5"
                style={{
                  background: "#0f0f0f",
                  border: "1px solid #222",
                }}
              >
                {/* Top row: Label + order count | Active + Note badges */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bone className="h-3.5 w-32 bg-neutral-800/70" />
                    <Bone className="h-4 w-14 rounded-full bg-neutral-800/45" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Bone className="h-5 w-16 rounded-full bg-neutral-800/55" />
                    <Bone className="h-5 w-24 rounded-full bg-neutral-800/45" />
                  </div>
                </div>

                {/* Bottom row: Identity lines + Horizontal action buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="space-y-1.5">
                    <Bone className="h-3 w-36 bg-neutral-800/55" />
                    <Bone className="h-2.5 w-44 bg-neutral-800/40" />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Bone className="admin-squircle-sm h-[30px] w-32 bg-neutral-800/65" />
                    <Bone className="admin-squircle-sm h-[30px] w-28 bg-neutral-800/45" />
                  </div>
                </div>
              </div>
            </section>

            {/* Bottom Right Panel: Import Statement (collapsed single-button card) */}
            <section
              className="admin-squircle-panel flex flex-1 min-w-0 flex-col justify-between gap-4 p-5"
              style={{ background: "#141414", border: "1px solid #1e1e1e" }}
            >
              <div>
                <Bone className="h-[18px] w-44" />
                <Bone className="mt-1.5 h-3 w-64 max-w-full bg-neutral-800/45" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Bone className="admin-squircle-sm h-[32px] w-44 bg-neutral-800/65" />
                <Bone className="h-3 w-24 bg-neutral-800/40" />
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
