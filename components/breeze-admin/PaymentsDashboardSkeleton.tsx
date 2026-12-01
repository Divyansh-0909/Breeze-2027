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
    <div className="mx-auto w-full max-w-[1400px] px-3 py-4 sm:px-8 sm:py-6">
      <div className="space-y-4 sm:space-y-5">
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
          className="admin-squircle-card flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3 py-2.5 sm:gap-x-6 sm:gap-y-3 sm:px-4 sm:py-3"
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
        <div className="grid grid-cols-1 gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)] lg:items-stretch">
          {/* Left Panel: Payment Queue */}
          <div className="min-w-0 lg:relative lg:min-h-[calc(100vh-14.5rem)]">
            <section
              className="admin-squircle-panel flex flex-col p-3 sm:p-5 lg:absolute lg:inset-0"
              style={{ background: "#141414", border: "1px solid #1e1e1e" }}
            >
              {/* Queue header + tabs */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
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

              {/* Combobox + Recheck + Send queued emails toolbar */}
              <div className="mt-3.5 flex shrink-0 flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Bone className="admin-squircle-sm h-[32px] w-[220px] bg-neutral-800/45 sm:w-[260px]" />
                  <Bone className="admin-squircle-sm h-[32px] w-24 bg-neutral-800/45" />
                </div>
                <Bone className="admin-squircle-sm h-[32px] w-36 bg-neutral-800/45" />
              </div>

              {/* Inner minimal queue table */}
              <div
                className="admin-squircle-card mt-4 flex min-h-0 flex-1 flex-col overflow-hidden"
                style={{ border: "1px solid #1e1e1e", background: "#0d0d0d" }}
              >
                {/* Header row */}
                <div
                  className="grid grid-cols-[1.4fr_1fr_1.1fr_0.6fr_0.45fr] gap-3 px-4 py-2.5"
                  style={{
                    background: "#141414",
                    borderBottom: "1px solid #1e1e1e",
                  }}
                >
                  <Bone className="h-2.5 w-16" />
                  <Bone className="h-2.5 w-16" />
                  <Bone className="h-2.5 w-16" />
                  <Bone className="ml-auto h-2.5 w-14" />
                  <Bone className="ml-auto h-2.5 w-12" />
                </div>

                {/* Minimal 2-line order rows + single icon button */}
                {[
                  { ref: 112, name: 88, acc: 108, status: 112 },
                  { ref: 104, name: 96, acc: 96, status: 98 },
                  { ref: 118, name: 76, acc: 104, status: 106 },
                  { ref: 108, name: 92, acc: 92, status: 94 },
                  { ref: 114, name: 84, acc: 100, status: 110 },
                ].map((row, i) => (
                  <div
                    key={i}
                    className="grid grid-cols-[1.4fr_1fr_1.1fr_0.6fr_0.45fr] items-center gap-3 px-4 py-3"
                    style={{ borderBottom: "1px solid #1a1a1a" }}
                  >
                    <div>
                      <div
                        className="h-3.5 animate-pulse rounded bg-neutral-800/70"
                        style={{ width: `${row.name}px` }}
                      />
                      <div
                        className="mt-1.5 h-3 animate-pulse rounded bg-neutral-800/45"
                        style={{ width: `${row.ref}px` }}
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
                    </div>
                    <div className="flex justify-end">
                      <Bone className="h-3.5 w-11 bg-neutral-800/65" />
                    </div>
                    <div className="flex justify-end">
                      <Bone className="admin-squircle-sm h-8 w-8 bg-neutral-800/50" />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-auto flex shrink-0 items-center justify-between pt-3">
                <Bone className="h-3 w-32 bg-neutral-800/40" />
                <Bone className="h-3 w-24 bg-neutral-800/35" />
              </div>
            </section>
          </div>

          {/* Right Column: 2 Stacked Panels */}
          <div className="flex min-w-0 flex-col gap-3 sm:gap-5">
            {/* Top Right Panel: Receiving Accounts (collapsed active card) */}
            <section
              className="admin-squircle-panel min-w-0 p-3 sm:p-5"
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
                className="admin-squircle-card mt-3.5 space-y-2.5 p-2.5 sm:p-3.5"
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

            {/* Bottom Right Panel: Import Statement (full inline form) */}
            <section
              className="admin-squircle-panel flex-1 min-w-0 p-3 sm:p-5"
              style={{ background: "#141414", border: "1px solid #1e1e1e" }}
            >
              <Bone className="h-[18px] w-44" />
              <Bone className="mt-1.5 h-3 w-64 max-w-full bg-neutral-800/45" />

              <div className="mt-4 space-y-3">
                <div className="space-y-1.5">
                  <Bone className="h-3 w-28 bg-neutral-800/50" />
                  <Bone className="admin-squircle-sm h-9 w-full bg-neutral-800/40" />
                </div>
                <div className="space-y-1.5">
                  <Bone className="h-3 w-20 bg-neutral-800/50" />
                  <Bone className="admin-squircle-sm h-9 w-full bg-neutral-800/40" />
                </div>
                <Bone className="admin-squircle-sm h-[32px] w-40 bg-neutral-800/65" />
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
