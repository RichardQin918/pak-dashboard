"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabaseClient";

type UserRole = "admin" | "manufacturer";

type OrderStatus = "open" | "claimed" | "in_production" | "completed" | "pending_payment";


type Profile = {
  id: string;
  role: UserRole;
  full_name: string | null;
  company_name: string | null;
};

type Order = {
  id: string;
  external_id: string | null;
  title: string;
  brand: string;
  description: string;
  packaging_type: string | null;
  dimensions: string | null;
  material: string | null;
  finish: string | null;
  quantity: number | null;
  target_production_date: string | null;
  brief_url: string | null;
  notes_for_manufacturers: string | null;
  status: OrderStatus;
  created_at: string;
  claimed_by_manufacturer: {
    id: string;
    company_name: string | null;
  } | null;
  latest_payment_status: "pending" | "authorized" | "captured" | "refunded" | "failed" | null;
};

const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin – Brand Owner",
  manufacturer: "Manufacturer – Packaging Partner",
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  open: "Open for bids",
  claimed: "Claimed",
  in_production: "In production",
  completed: "Completed",
  pending_payment: "Pending payment",
};

export default function Dashboard() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<UserRole>("admin");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [authView, setAuthView] = useState<"sign-in" | "sign-up">("sign-in");
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);

  const [form, setForm] = useState({
    title: "",
    brand: "",
    description: "",
    packagingType: "",
    dimensions: "",
    material: "",
    finish: "",
    quantity: "",
    deadline: "",
    attachmentsUrl: "",
    notes: "",
  });

  const [filterStatus, setFilterStatus] = useState<OrderStatus | "all">("all");

  // Derived role label from profile if available
  useEffect(() => {
    if (profile) {
      setRole(profile.role);
    }
  }, [profile]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setLoading(false);
        return;
      }

      let profileRow = (await supabase
        .from("profiles")
        .select("id, role, full_name, company_name")
        .eq("id", session.user.id)
        .maybeSingle()).data;

      if (!profileRow && session.user.id) {
        await supabase.rpc("ensure_my_profile");
        profileRow = (await supabase
          .from("profiles")
          .select("id, role, full_name, company_name")
          .eq("id", session.user.id)
          .maybeSingle()).data;
      }

      if (profileRow) {
        setProfile(profileRow as Profile);
      }

      const { data: ordersData } = await supabase
        .from("orders")
        .select(
          `
          id,
          external_id,
          title,
          brand,
          description,
          packaging_type,
          dimensions,
          material,
          finish,
          quantity,
          target_production_date,
          brief_url,
          notes_for_manufacturers,
          status,
          created_at,
          claimed_by_manufacturer:profiles!orders_claimed_by_manufacturer_id_fkey (
            id,
            company_name
          )
        `,
        )
        .order("created_at", { ascending: false });

      if (ordersData) {
        setOrders(ordersData as unknown as Order[]);
      }

      setLoading(false);
    };

    load();
  }, []);

  const filteredOrders = useMemo(() => {
    if (filterStatus === "all") return orders;
    return orders.filter((o) => o.status === filterStatus);
  }, [orders, filterStatus]);

  const resetForm = () => {
    setForm({
      title: "",
      brand: "",
      description: "",
      packagingType: "",
      dimensions: "",
      material: "",
      finish: "",
      quantity: "",
      deadline: "",
      attachmentsUrl: "",
      notes: "",
    });
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || profile.role !== "admin") {
      alert("You must be signed in as an admin to create orders.");
      return;
    }
    if (!form.title.trim() || !form.brand.trim() || !form.description.trim()) {
      alert("Please fill at least Title, Brand, and Description.");
      return;
    }

    const { error } = await supabase.from("orders").insert({
      created_by_admin_id: profile.id,
      title: form.title.trim(),
      brand: form.brand.trim(),
      description: form.description.trim(),
      packaging_type: form.packagingType.trim() || null,
      dimensions: form.dimensions.trim() || null,
      material: form.material.trim() || null,
      finish: form.finish.trim() || null,
      quantity: form.quantity ? Number(form.quantity) : null,
      target_production_date: form.deadline || null,
      brief_url: form.attachmentsUrl.trim() || null,
      notes_for_manufacturers: form.notes.trim() || null,
    });

    if (error) {
      console.error(error);
      alert("Failed to create order.");
      return;
    }

    // Reload orders
    const { data: ordersData } = await supabase
      .from("orders")
      .select(
        `
        id,
        external_id,
        title,
        brand,
        description,
        packaging_type,
        dimensions,
        material,
        finish,
        quantity,
        target_production_date,
        brief_url,
        notes_for_manufacturers,
        status,
        created_at,
        claimed_by_manufacturer:profiles!orders_claimed_by_manufacturer_id_fkey (
          id,
          company_name
        )
      `,
      )
      .order("created_at", { ascending: false });

    if (ordersData) {
      setOrders(ordersData as unknown as Order[]);
    }

    resetForm();
  };

  const updateOrderStatus = async (id: string, status: OrderStatus) => {
    const payload: Record<string, unknown> = { status };

    if (status === "claimed") {
      if (!profile || profile.role !== "manufacturer") {
        alert("You must be signed in as a manufacturer to claim orders.");
        return;
      }
      payload.claimed_by_manufacturer_id = profile.id;
    }

    const { error } = await supabase.from("orders").update(payload).eq("id", id);
    if (error) {
      console.error(error);
      alert("Failed to update order.");
      return;
    }

    const { data: ordersData } = await supabase
      .from("orders")
      .select(
        `
        id,
        external_id,
        title,
        brand,
        description,
        packaging_type,
        dimensions,
        material,
        finish,
        quantity,
        target_production_date,
        brief_url,
        notes_for_manufacturers,
        status,
        created_at,
        claimed_by_manufacturer:profiles!orders_claimed_by_manufacturer_id_fkey (
          id,
          company_name
        )
      `,
      )
      .order("created_at", { ascending: false });

    if (ordersData) {
      setOrders(ordersData as unknown as Order[]);
    }
  };

  const handleClaim = async (orderId: string) => {
    await updateOrderStatus(orderId, "claimed");
  };

  const handleStartProduction = async (orderId: string) => {
    await updateOrderStatus(orderId, "in_production");
  };

  const handleComplete = async (orderId: string) => {
    await updateOrderStatus(orderId, "completed");
  };

  const openCount = orders.filter((o) => o.status === "open").length;
  const activeProductionCount = orders.filter((o) => o.status === "in_production").length;
  const completedCount = orders.filter((o) => o.status === "completed").length;

  const handleAuth = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const email = String(formData.get("email") || "");
    const password = String(formData.get("password") || "");
    const role = String(formData.get("role") || "manufacturer") as UserRole;
    const companyName = String(formData.get("company_name") || "");

    if (!email || !password) {
      alert("Email and password are required.");
      return;
    }

    if (authView === "sign-up") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role,
            company_name: companyName || undefined,
            full_name: formData.get("full_name") ? String(formData.get("full_name")) : undefined,
          },
        },
      });
      if (error || !data.user) {
        console.error(error);
        alert(error?.message ?? "Sign up failed.");
        return;
      }
      // Profile is created by DB trigger (handle_new_user) from auth.users.
      // Optionally sync from client if trigger didn't run (e.g. older projects):
      await supabase.from("profiles").upsert({
        id: data.user.id,
        role,
        company_name: companyName || null,
      }, { onConflict: "id" });
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user) {
        console.error(error);
        alert("Sign in failed.");
        return;
      }
    }

    // Reload whole page state after auth
    window.location.reload();
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    window.location.reload();
  };

  const handleAdminPay = async (order: Order) => {
    if (order.latest_payment_status === "pending") return;
  
    // 1) Create payment row
    const { error: payError } = await supabase.from("payments").insert({
      order_id: order.id,
      status: "pending",
      amount: 1000, // demo
      currency: "USD",
      provider: "mock",
    });
    if (payError) { console.error(payError); alert("Failed to start payment."); return; }
  
    // 2) Update order status in DB so it persists across reloads
    const { error: orderError } = await supabase
      .from("orders")
      .update({ status: "pending_payment" })
      .eq("id", order.id);
    if (orderError) { console.error(orderError); }
  
    // 3) Open mock payment page
    window.open(
      `https://httpbin.org/get?orderId=${encodeURIComponent(order.id)}`,
      "_blank"
    );
  
    // 4) Reload orders
    const { data: ordersData } = await supabase
      .from("orders")
      .select(/* same fields incl. latest_payment_status */)
      .order("created_at", { ascending: false });
  
    if (ordersData) setOrders(ordersData as unknown as Order[]);
  };

  return (
    <div className="min-h-screen bg-slate-950 bg-[radial-gradient(circle_at_top,_#1e293b,_transparent_60%),radial-gradient(circle_at_bottom,_#020617,_transparent_60%)] text-slate-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pb-16 pt-8 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900/80 px-3 py-1 text-xs font-medium text-slate-300">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Live packaging jobs hub
            </div>
            <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              PakDashboard
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-300">
              A shared workspace where brand teams create detailed packaging design briefs and
              manufacturers claim, produce, and close them out.
            </p>
          </div>
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3 shadow-lg shadow-slate-950/40 sm:max-w-xs">
            {profile ? (
              <div className="flex items-center gap-3">
                <div className="flex flex-col">
                  <p className="text-xs font-medium text-slate-200">
                    {profile.full_name || "Signed in user"}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {ROLE_LABELS[profile.role]}
                  </p>
                  {profile.role === "manufacturer" && (
                    <p className="mt-1 text-[11px] text-slate-300">
                      {profile.company_name || "No company set"}
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  {profile.role === "admin" && (
                    <button
                      type="button"
                      onClick={() => setOrderModalOpen(true)}
                      className="rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-semibold text-slate-950 shadow-sm shadow-emerald-500/40 hover:bg-emerald-300"
                    >
                      New order
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="rounded-full bg-slate-800 px-3 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthView("sign-in");
                    setAuthModalOpen(true);
                  }}
                  className="rounded-full border border-slate-600 px-3 py-1 text-[11px] text-slate-100 hover:bg-slate-800"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthView("sign-up");
                    setAuthModalOpen(true);
                  }}
                  className="rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-semibold text-slate-950 shadow-sm shadow-emerald-500/40 hover:bg-emerald-300"
                >
                  Sign up
                </button>
              </div>
            )}
          </div>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          <SummaryCard label="Open briefs" value={openCount} accent="emerald" />
          <SummaryCard label="In production" value={activeProductionCount} accent="sky" />
          <SummaryCard label="Completed jobs" value={completedCount} accent="violet" />
        </section>

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
            Loading workspace…
          </div>
        ) : (
          <main className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            {role === "admin" ? (
              <section className="space-y-4">
                <h2 className="text-sm font-medium text-slate-200">Create packaging order</h2>
                <p className="text-xs text-slate-400">
                  Capture all design and production requirements up front so manufacturers can quote
                  and produce with confidence.
                </p>
                <button
                  type="button"
                  onClick={() => setOrderModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-emerald-400 px-4 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/40 transition hover:bg-emerald-300"
                >
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-900" />
                  Open order form
                </button>
              </section>
            ) : (
            <section className="space-y-4">
              <h2 className="text-sm font-medium text-slate-200">Open orders to claim</h2>
              <p className="text-xs text-slate-400">
                Filter by status and claim briefs that match your capabilities. Your company name
                is attached to claimed jobs.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <StatusFilterPill
                  label="All"
                  active={filterStatus === "all"}
                  onClick={() => setFilterStatus("all")}
                />
                <StatusFilterPill
                  label="Open"
                  status="open"
                  active={filterStatus === "open"}
                  onClick={() => setFilterStatus("open")}
                />
                <StatusFilterPill
                  label="Claimed"
                  status="claimed"
                  active={filterStatus === "claimed"}
                  onClick={() => setFilterStatus("claimed")}
                />
                <StatusFilterPill
                  label="In production"
                  status="in_production"
                  active={filterStatus === "in_production"}
                  onClick={() => setFilterStatus("in_production")}
                />
                <StatusFilterPill
                  label="Completed"
                  status="completed"
                  active={filterStatus === "completed"}
                  onClick={() => setFilterStatus("completed")}
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg shadow-slate-950/40">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-200">
                      {profile?.company_name || "Your company"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Appears as the producer on claimed jobs.
                    </p>
                  </div>
                  <div className="rounded-full bg-slate-950 px-3 py-1 text-[11px] text-slate-300">
                    {orders.filter((o) => o.claimed_by_manufacturer?.id === profile?.id).length} jobs
                    claimed
                  </div>
                </div>
              </div>
            </section>
            )}

            <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-slate-200">
                {role === "admin" ? "All packaging orders" : "Order feed"}
              </h2>
              <span className="rounded-full bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300">
                {orders.length} total
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusFilterPill
                label="All"
                active={filterStatus === "all"}
                onClick={() => setFilterStatus("all")}
              />
              <StatusFilterPill
                label="Open"
                status="open"
                active={filterStatus === "open"}
                onClick={() => setFilterStatus("open")}
              />
              <StatusFilterPill
                label="Claimed"
                status="claimed"
                active={filterStatus === "claimed"}
                onClick={() => setFilterStatus("claimed")}
              />
              <StatusFilterPill
                label="In production"
                status="in_production"
                active={filterStatus === "in_production"}
                onClick={() => setFilterStatus("in_production")}
              />
              <StatusFilterPill
                label="Completed"
                status="completed"
                active={filterStatus === "completed"}
                onClick={() => setFilterStatus("completed")}
              />
            </div>

            <div className="grid max-h-[640px] gap-3 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
              {filteredOrders.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-900/60 px-4 py-8 text-center text-xs text-slate-400">
                  <p>No orders match this filter yet.</p>
                  <p className="text-[11px] text-slate-500">
                    Create a new brief as admin or adjust the status filter.
                  </p>
                </div>
              )}

              {filteredOrders.map((order) => {
                  const isPendingPayment = order.latest_payment_status === "pending";
                  return (
                  <article
                    key={order.id}
                    className="group flex flex-col gap-2 rounded-xl border border-slate-800 bg-gradient-to-br from-slate-900/90 via-slate-900/80 to-slate-950/90 p-4 text-xs shadow-lg shadow-slate-950/60 transition hover:border-slate-600 hover:shadow-slate-900"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-slate-950 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-slate-200">
                            {order.external_id || order.id.slice(0, 8)}
                          </span>
                          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300">
                            {order.brand}
                          </span>
                        </div>
                        <h3 className="text-sm font-medium text-slate-50">{order.title}</h3>
                      </div>
                      {/* <StatusBadge status={order.status} /> */}
                      <StatusBadge
                        status={
                          isPendingPayment && order.status === "completed"
                            ? "in_production" // or reuse an existing badge style
                            : order.status
                        }
                      />
                      {isPendingPayment && (
                        <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">
                          Pending payment
                          </span>
                        )}

                      </div>
  
                    <p className="mt-1 line-clamp-3 text-[11px] text-slate-300">
                      {order.description}
                    </p>
  
                    <dl className="mt-2 grid gap-1 text-[11px] text-slate-300 sm:grid-cols-3">
                      <div className="flex flex-col">
                        <dt className="text-[10px] uppercase tracking-wide text-slate-500">
                          Packaging
                        </dt>
                        <dd>{order.packaging_type}</dd>
                      </div>
                      <div className="flex flex-col">
                        <dt className="text-[10px] uppercase tracking-wide text-slate-500">
                          Material / finish
                        </dt>
                        <dd>
                          {order.material} · {order.finish}
                        </dd>
                      </div>
                      <div className="flex flex-col">
                        <dt className="text-[10px] uppercase tracking-wide text-slate-500">
                          Qty & target date
                        </dt>
                        <dd>
                          {(order.quantity ?? 0).toLocaleString() || "TBD"} pcs ·{" "}
                          {order.target_production_date ?? "TBD"}
                        </dd>
                      </div>
                    </dl>
  
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        {order.claimed_by_manufacturer ? (
                          <>
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-sky-400" />
                            {order.claimed_by_manufacturer?.company_name || "Assigned manufacturer"}
                          </span>
                            <span>
                              {order.status === "completed"
                                ? "completed this job"
                                : "is currently assigned"}
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            Awaiting manufacturer
                          </span>
                        )}
                        {order.brief_url && (
                          <a
                            href={order.brief_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-sky-300 underline-offset-2 hover:underline"
                          >
                            View brief
                          </a>
                        )}
                      </div>
  
                      <div className="flex flex-wrap items-center gap-1.5">
                      {role === "admin" &&
                        order.status === "completed" &&
                        order.latest_payment_status !== "pending" ? (
                        <button
                          type="button"
                          onClick={() => handleAdminPay(order)}
                          className="rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-semibold text-slate-950 shadow-sm hover:bg-emerald-300"
                        >
                          Pay now
                        </button>
                        ) : role === "admin" && order.status !== "completed" ? (
                          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
                            {STATUS_LABELS[order.status]}
                          </span>
                        ) : null}
  
                        {role === "manufacturer" && profile && (
                          <>
                            {order.status === "open" && (
                              <button
                                type="button"
                                onClick={() => handleClaim(order.id)}
                                className="rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-semibold text-slate-950 shadow-sm shadow-emerald-500/40 transition hover:bg-emerald-300"
                              >
                                Claim job
                              </button>
                            )}
                            {order.status === "claimed" &&
                              order.claimed_by_manufacturer?.id === profile.id && (
                                <button
                                  type="button"
                                  onClick={() => handleStartProduction(order.id)}
                                  className="rounded-full bg-sky-400 px-3 py-1 text-[11px] font-semibold text-slate-950 shadow-sm shadow-sky-500/40 transition hover:bg-sky-300"
                                >
                                  Mark as in production
                                </button>
                              )}
                            {order.status === "in_production" &&
                              order.claimed_by_manufacturer?.id === profile.id && (
                                <button
                                  type="button"
                                  onClick={() => handleComplete(order.id)}
                                  className="rounded-full bg-violet-400 px-3 py-1 text-[11px] font-semibold text-slate-950 shadow-sm shadow-violet-500/40 transition hover:bg-violet-300"
                                >
                                  Mark as completed
                                </button>
                              )}
                          </>
                        )}
                      </div>
                    </div>
  
                    {order.notes_for_manufacturers && (
                      <div className="mt-2 rounded-lg bg-slate-950/60 p-2 text-[11px] text-slate-300">
                        <span className="font-medium text-slate-200">Notes for producers: </span>
                        {order.notes_for_manufacturers}
                      </div>
                    )}
                  </article>
                )
              }
              )}
            </div>
            </section>
          </main>
        )}

        {/* Auth modal */}
        <Modal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          title={authView === "sign-in" ? "Sign in" : "Create account"}
        >
          <form onSubmit={handleAuth} className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-200">
                {authView === "sign-in" ? "Sign in to PakDashboard" : "Create your workspace account"}
              </span>
              <button
                type="button"
                onClick={() =>
                  setAuthView((v) => (v === "sign-in" ? "sign-up" : "sign-in"))
                }
                className="text-[11px] text-sky-300 hover:underline"
              >
                {authView === "sign-in" ? "Need an account?" : "Have an account?"}
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-200">
                Email
              </label>
              <input
                name="email"
                type="email"
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/40"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-200">
                Password
              </label>
              <input
                name="password"
                type="password"
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/40"
              />
            </div>
            {authView === "sign-up" && (
              <>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-200">
                    Role
                  </label>
                  <select
                    name="role"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/40"
                  >
                    <option value="admin">Admin – Brand owner</option>
                    <option value="manufacturer">
                      Manufacturer – Packaging partner
                    </option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-200">
                    Company name (for manufacturers)
                  </label>
                  <input
                    name="company_name"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/40"
                  />
                </div>
              </>
            )}
            <button
              type="submit"
              className="mt-1 w-full rounded-full bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/40 hover:bg-emerald-300"
            >
              {authView === "sign-in" ? "Continue" : "Create account"}
            </button>
            <p className="text-[10px] text-slate-500">
              Accounts are stored in Supabase auth; roles live in the
              `profiles` table.
            </p>
          </form>
        </Modal>

        {/* Admin order creation modal */}
        <Modal
          open={orderModalOpen}
          onClose={() => setOrderModalOpen(false)}
          title="New packaging order"
        >
          <form
            onSubmit={async (e) => {
              await handleCreateOrder(e);
              if (profile && profile.role === "admin") {
                setOrderModalOpen(false);
              }
            }}
            className="space-y-4 text-xs"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Project title"
                required
                placeholder="e.g. Holiday gift box for tea"
                value={form.title}
                onChange={(value) => setForm((f) => ({ ...f, title: value }))}
              />
              <Field
                label="Brand"
                required
                placeholder="e.g. Willow Leaf Tea Co."
                value={form.brand}
                onChange={(value) => setForm((f) => ({ ...f, brand: value }))}
              />
            </div>

            <Field
              label="Packaging type"
              placeholder="e.g. Rigid box with insert, stand-up pouch, glass bottle"
              value={form.packagingType}
              onChange={(value) => setForm((f) => ({ ...f, packagingType: value }))}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Approx. dimensions"
                placeholder="e.g. 220 × 140 × 80 mm"
                value={form.dimensions}
                onChange={(value) => setForm((f) => ({ ...f, dimensions: value }))}
              />
              <Field
                label="Material"
                placeholder="e.g. FSC kraft, PET/ALU/PE, frosted glass"
                value={form.material}
                onChange={(value) => setForm((f) => ({ ...f, material: value }))}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
              <Field
                label="Finish / print"
                placeholder="e.g. Soft-touch, hot foil, spot UV, emboss"
                value={form.finish}
                onChange={(value) => setForm((f) => ({ ...f, finish: value }))}
              />
              <Field
                label="Quantity"
                type="number"
                placeholder="e.g. 10,000"
                value={form.quantity}
                onChange={(value) => setForm((f) => ({ ...f, quantity: value }))}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Target production date"
                type="date"
                value={form.deadline}
                onChange={(value) => setForm((f) => ({ ...f, deadline: value }))}
              />
              <Field
                label="Link to brief / assets"
                placeholder="Paste Figma, PDF, or folder link"
                value={form.attachmentsUrl}
                onChange={(value) => setForm((f) => ({ ...f, attachmentsUrl: value }))}
              />
            </div>

            <TextAreaField
              label="Project background & constraints"
              required
              placeholder="Where will this be sold? Any regulatory, sustainability, or logistics constraints?"
              value={form.description}
              onChange={(value) => setForm((f) => ({ ...f, description: value }))}
            />

            <TextAreaField
              label="Notes to manufacturers (optional)"
              placeholder="Preferred regions, certifications, sample expectations, etc."
              value={form.notes}
              onChange={(value) => setForm((f) => ({ ...f, notes: value }))}
            />

            <div className="flex items-center justify-between gap-3 pt-2">
              <p className="text-[11px] text-slate-400">
                New orders appear instantly in the shared feed for manufacturers.
              </p>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-full bg-emerald-400 px-4 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/40 transition hover:bg-emerald-300"
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-900" />
                Publish order
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </div>
  );
}

type SummaryCardProps = {
  label: string;
  value: number;
  accent: "emerald" | "sky" | "violet";
};

function SummaryCard({ label, value, accent }: SummaryCardProps) {
  const accentClasses: Record<SummaryCardProps["accent"], string> = {
    emerald:
      "border-emerald-500/40 bg-gradient-to-br from-emerald-500/10 via-slate-900/80 to-slate-950",
    sky: "border-sky-500/40 bg-gradient-to-br from-sky-500/10 via-slate-900/80 to-slate-950",
    violet:
      "border-violet-500/40 bg-gradient-to-br from-violet-500/10 via-slate-900/80 to-slate-950",
  };

  return (
    <div
      className={`flex flex-col justify-between gap-2 rounded-2xl border px-4 py-3 text-xs shadow-lg shadow-slate-950/60 ${accentClasses[accent]}`}
    >
      <span className="text-[11px] font-medium uppercase tracking-wide text-slate-300">
        {label}
      </span>
      <div className="flex items-end justify-between">
        <span className="text-2xl font-semibold text-slate-50">{value}</span>
      </div>
    </div>
  );
}

type StatusBadgeProps = {
  status: OrderStatus;
};

function StatusBadge({ status }: StatusBadgeProps) {
  const config: Record<OrderStatus, { label: string; className: string }> = {
    open: {
      label: "Open",
      className: "bg-emerald-500/10 text-emerald-300 border-emerald-500/40",
    },
    claimed: {
      label: "Claimed",
      className: "bg-sky-500/10 text-sky-300 border-sky-500/40",
    },
    in_production: {
      label: "In production",
      className: "bg-amber-500/10 text-amber-300 border-amber-500/40",
    },
    completed: {
      label: "Completed",
      className: "bg-violet-500/10 text-violet-300 border-violet-500/40",
    },
    pending_payment: {
      label: "Pending payment",
      className: "bg-amber-500/10 text-amber-300 border-amber-500/40",
    },
  };

  const { label, className } = config[status];

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${className}`}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "number" | "date";
  required?: boolean;
};

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  required,
}: FieldProps) {
  return (
    <label className="space-y-1">
      <span className="flex items-center gap-1 text-[11px] font-medium text-slate-200">
        {label}
        {required && <span className="text-emerald-300">*</span>}
      </span>
      <input
        type={type}
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none ring-0 ring-emerald-400/0 transition focus:border-emerald-400/70 focus:ring-2"
      />
    </label>
  );
}

type TextAreaFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
};

function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  required,
}: TextAreaFieldProps) {
  return (
    <label className="space-y-1">
      <span className="flex items-center gap-1 text-[11px] font-medium text-slate-200">
        {label}
        {required && <span className="text-emerald-300">*</span>}
      </span>
      <textarea
        rows={4}
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none ring-0 ring-emerald-400/0 transition focus:border-emerald-400/70 focus:ring-2"
      />
    </label>
  );
}

type StatusFilterPillProps = {
  label: string;
  active: boolean;
  status?: OrderStatus;
  onClick: () => void;
};

function StatusFilterPill({ label, active, status, onClick }: StatusFilterPillProps) {
  const colorMap: Partial<Record<OrderStatus, string>> = {
    open: "bg-emerald-500/10 text-emerald-300 border-emerald-500/40",
    claimed: "bg-sky-500/10 text-sky-300 border-sky-500/40",
    in_production: "bg-amber-500/10 text-amber-300 border-amber-500/40",
    completed: "bg-violet-500/10 text-violet-300 border-violet-500/40",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-[11px] transition ${
        active
          ? colorMap[status ?? "open"] ??
            "border-slate-500/60 bg-slate-800/80 text-slate-100"
          : "border-slate-700 bg-slate-900/60 text-slate-300 hover:border-slate-500 hover:bg-slate-800"
      }`}
    >
      {label}
    </button>
  );
}

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
};

function Modal({ open, onClose, title, children }: ModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 py-8">
      <div className="relative w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-950 p-4 shadow-2xl shadow-black/70">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
          >
            Close
          </button>
        </div>
        <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">{children}</div>
      </div>
    </div>
  );
}
