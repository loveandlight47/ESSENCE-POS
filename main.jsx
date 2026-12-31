import React, { useEffect, useMemo, useState } from "react";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { LayoutDashboard, ShoppingCart, ReceiptText, Users, Scissors, Download, Plus, Trash2, Printer, Search, Pencil, X, Check, Wallet, Percent, CalendarDays, RotateCcw, FileSpreadsheet } from "lucide-react";
import { supabase } from "./supabase";
const VAT_RATE = 0.075, DEFAULT_COMMISSION = 30;
const KEYS = { sales: "essence-pos-v2-sales", staff: "essence-pos-v2-staff", services: "essence-pos-v2-services" };
const money = n => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(n) || 0);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
function read(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function csvDownload(rows) {
  const csv = rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF"+csv], {type:"text/csv;charset=utf-8"});
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = "essence-salon-sales.csv"; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function App() {
  const [page,setPage] = useState("New Sale");
  const isStaffPortal =
  window.location.pathname === "/staff" ||
  new URLSearchParams(window.location.search).get("portal") === "staff";
  const [staffSession, setStaffSession] = useState("");
  const [staffUsername, setStaffUsername] = useState("");
const [staffPin, setStaffPin] = useState("");
const [staffProfile, setStaffProfile] = useState(null);
const [staffLoginError, setStaffLoginError] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
const [managerPassword, setManagerPassword] = useState("");
const [managerAuthError, setManagerAuthError] = useState("");
const [newStaffName, setNewStaffName] = useState("");
const [newStaffUsername, setNewStaffUsername] = useState("");
const [newStaffPin, setNewStaffPin] = useState("");
const [newStaffCommission, setNewStaffCommission] = useState("30");
const [staffCreateMessage, setStaffCreateMessage] = useState("");
const [staffCreateError, setStaffCreateError] = useState("");
const [managerUnlocked,setManagerUnlocked] = useState(false);
const [managementTab,setManagementTab] = useState("Dashboard");
  const [sales,setSales] = useState(()=>read(KEYS.sales,[]));
  const [commissionDebug, setCommissionDebug] = useState(null);
  const [staff,setStaff] = useState([]);
  const [services,setServices] = useState(()=>read(KEYS.services,[]).map(s=>({...s,id:s.id||uid(),price:Number(s.price)||0})));
  const [notice,setNotice] = useState(""), [search,setSearch] = useState(""), [dateFilter,setDateFilter] = useState(today());
  const saveSales=v=>{setSales(v);localStorage.setItem(KEYS.sales,JSON.stringify(v));};
  const saveStaff=v=>{setStaff(v);localStorage.setItem(KEYS.staff,JSON.stringify(v));};
  const saveServices=v=>{setServices(v);localStorage.setItem(KEYS.services,JSON.stringify(v));};
  
const handleDeleteSale = async (saleId, password) => {
  if (!managerEmail.trim()) {
    throw new Error("Manager email is missing. Please sign in again.");
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: managerEmail.trim(),
    password
  });

  if (error) {
    throw new Error("Incorrect manager password. Sale was not deleted.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("staff_profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  if (profileError || profile?.role !== "manager") {
    throw new Error("Manager authorisation failed. Sale was not deleted.");
  }

  const { error: deleteError } = await supabase
    .from("pos_sales")
    .delete()
    .eq("id", saleId);

  if (deleteError) {
    console.error("SALE DELETION ERROR:", deleteError);
    throw new Error("Could not delete sale: " + deleteError.message);
  }

  saveSales(sales.filter(s => s.id !== saleId));
  flash("Sale deleted successfully.");
  return true;
};
  
const completeSale = async (s) => {
  try {
    const { data: { session }, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (!session?.access_token) {
      throw new Error("Manager session expired. Please sign in again.");
    }

    const { data: saleRow, error: saleError } = await supabase
      .from("pos_sales")
      .insert({
        receipt_no: s.receiptNo,
sale_date: s.date,
settlement_time: s.settlementTime,
customer_name: s.customerName,
        payment_method: s.paymentMethod,
        subtotal: s.subtotal,
        discount: s.discount,
        vat: s.vat,
        total: s.total,
        commission: s.commission
      })
      .select("id")
      .single();

    if (saleError) throw saleError;

    const saleItems = s.items.map(i => ({
  sale_id: saleRow.id,
  staff_id: i.staffId,
  staff_name: i.staffName,
  service_name: i.serviceName,
  quantity: i.quantity,
  unit_price: i.unitPrice,
  commission_rate: i.commissionRate,
  commission_amount: i.commissionAmount
}));

    const { error: itemsError } = await supabase
      .from("pos_sale_items")
      .insert(saleItems);

    if (itemsError) {
      await supabase
        .from("pos_sales")
        .delete()
        .eq("id", saleRow.id);

      throw itemsError;
    }

    saveSales([{ ...s, id: saleRow.id }, ...sales]);
    flash("Sale saved: " + s.receiptNo);
    setPage("Sales History");

  } catch (error) {
    console.error("SALE SAVE ERROR:", error);
    alert(error.message || "Unable to save sale. Please try again.");
  }
};

  useEffect(() => {
  let active = true;

  const loadStaff = async () => {
    const { data: { session }, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError || !session) return;

    const { data, error } = await supabase
      .from("staff_profiles")
      .select("id, display_name, commission_rate, is_active")
      .eq("role", "staff")
      .order("display_name");

    if (!active) return;

    if (error) {
      console.error("Could not load staff:", error);
      setStaffCreateError("Could not load staff accounts from Supabase.");
      return;
    }

    const loadedStaff = (data || []).map(person => ({
      id: person.id,
      name: person.display_name,
      commissionRate: Number(person.commission_rate ?? 30),
      active: person.is_active !== false
    }));

    setStaff(loadedStaff);
    localStorage.setItem(KEYS.staff, JSON.stringify(loadedStaff));
  };

  loadStaff();

  return () => {
    active = false;
  };
}, [managerUnlocked]);
  
useEffect(() => {
  let active = true;

  
const loadSales = async () => {
  const { data: { session }, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    console.error("Could not check manager session:", sessionError);
    return;
  }

  if (!session) return;

  const { data: salesData, error: salesError } = await supabase
    .from("pos_sales")
    .select("*")
    .order("created_at", { ascending: false });

  if (!active) return;

  if (salesError) {
    console.error("Could not load sales:", salesError);
    return;
  }

  let itemsData = [];
const pageSize = 1000;

for (let from = 0; ; from += pageSize) {
  const { data: page, error: itemsError } = await supabase
    .from("pos_sale_items")
    .select("*")
    .range(from, from + pageSize - 1);

  if (!active) return;

  if (itemsError) {
    console.error("Could not load sale items:", itemsError);
    return;
  }

  itemsData.push(...(page || []));

  if (!page || page.length < pageSize) break;
}
const { data: staffData, error: staffError } = await supabase
  .from("staff_profiles")
  .select("id, display_name");

if (!active) return;

if (staffError) {
  console.error("Could not load staff names:", staffError);
  return;
}

const staffById = Object.fromEntries(
  (staffData || []).map(person => [
    person.id,
    person.display_name
  ])
);
  const loadedSales = (salesData || []).map(s => ({
    id: s.id,
    receiptNo: s.receipt_no,
    date: s.sale_date,
    settlementTime: s.settlement_time,
    customerName: s.customer_name,
    paymentMethod: s.payment_method,
    subtotal: Number(s.subtotal || 0),
    discount: Number(s.discount || 0),
    vat: Number(s.vat || 0),
    total: Number(s.total || 0),
    commission: Number(s.commission || 0),
    status: "Paid",
    items: (itemsData || [])
      .filter(i => i.sale_id === s.id)
      .map(i => ({
  id: i.id,
  staffId: i.staff_id,
  staffName: i.staff_name || staffById[i.staff_id] || "—",
  serviceName: i.service_name,
        quantity: Number(i.quantity || 1),
        unitPrice: Number(i.unit_price || 0),
        commissionRate: Number(i.commission_rate || 0),
        commissionAmount: Number(i.commission_amount || 0)
      }))
  }));
setCommissionDebug({
  salesCount: loadedSales.length,
  latestSaleDate: loadedSales[0]?.date || "No sales found",
  latestSaleItems: loadedSales[0]?.items || []
});
  setSales(loadedSales);
  localStorage.setItem(KEYS.sales, JSON.stringify(loadedSales));
};


  loadSales();

  return () => {
    active = false;
  };
}, [managerUnlocked]);


const handleStaffLogin = async (event) => {
  event.preventDefault();
  setStaffLoginError("");

  try {
    const { data, error } = await supabase.functions.invoke(
      "Staff-login",
      {
        body: {
          username: staffUsername.trim().toLowerCase(),
          pin: staffPin,
        },
      }
    );

    if (error) {
      console.error("Staff login request failed:", error);
      throw new Error(error.message || "Staff login request failed.");
    }

    if (!data?.token || !data?.staff) {
      throw new Error(
        data?.error || "Login response is missing staff details."
      );
    }

    setStaffSession(data.token);
    setStaffProfile(data.staff);
    setStaffPin("");
    setStaffLoginError("");

  } catch (error) {
    console.error("STAFF LOGIN ERROR:", error);
    setStaffLoginError(
      error.message || "Unable to sign in. Please try again."
    );
  }
};

const handleManagerSignIn = async (e) => {
  e.preventDefault();
  setManagerAuthError("");

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: managerEmail.trim(),
      password: managerPassword,
    });

    if (error) throw error;

    const { data: profile, error: profileError } = await supabase
      .from("staff_profiles")
      .select("role")
      .eq("id", data.user.id)
      .single();

    if (profileError) throw profileError;

    if (profile.role !== "manager") {
      await supabase.auth.signOut();
      throw new Error("This account is not authorised for management.");
    }

    setManagerPassword("");
    setManagerUnlocked(true);
    setPage("Management");
  } catch (error) {
    setManagerAuthError(
      error.message || "Manager sign-in failed. Please try again."
    );
  }
};

const handleCreateStaff = async (event) => {
  event.preventDefault();
  setStaffCreateMessage("");
  setStaffCreateError("");

  const displayName = newStaffName.trim();
  const username = newStaffUsername.trim().toLowerCase();
  const pin = newStaffPin;
  const commission = Number(newStaffCommission);

  if (!displayName) {
    setStaffCreateError("Enter the staff member's name.");
    return;
  }

  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    setStaffCreateError("Username must contain 3–30 lowercase letters, numbers or underscores.");
    return;
  }

  if (!/^\d{6}$/.test(pin)) {
    setStaffCreateError("PIN must contain exactly six digits.");
    return;
  }

  if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
    setStaffCreateError("Commission must be between 0 and 100.");
    return;
  }

  if (staff.some(p => p.username?.toLowerCase() === username)) {
    setStaffCreateError("That username is already in the POS staff list.");
    return;
  }

  try {
    const {
      data: { session },
      error: sessionError
    } = await supabase.auth.getSession();

    if (sessionError) throw new Error(sessionError.message);

    if (!session?.access_token) {
      throw new Error("Manager session expired. Please sign in again.");
    }

    const projectUrl = supabase.supabaseUrl;
    const anonKey = supabase.supabaseKey;

    if (!projectUrl || !anonKey) {
      throw new Error("Supabase configuration is missing.");
    }

    const response = await fetch(
      `${projectUrl.replace(/\/$/, "")}/functions/v1/Staff-provision`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": anonKey,
          "Authorization": `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          display_name: displayName,
          username,
          pin,
          commission_rate: commission
        })
      }
    );

    const responseText = await response.text();
    let result = {};

    try {
      result = responseText ? JSON.parse(responseText) : {};
    } catch {
      throw new Error("Supabase returned an unreadable response.");
    }

    if (!response.ok || result.success !== true || !result.staff?.id) {
      throw new Error(
        result.error || `Staff account creation failed (HTTP ${response.status}).`
      );
    }

    const newStaff = {
  id: result.staff.id,
  name: result.staff.display_name,
  commissionRate: Number(result.staff.commission_rate ?? commission),
  username: result.staff.username,
  active: true
};

    saveStaff([...staff, newStaff]);

    setStaffCreateMessage(
      `${displayName}'s login account has been created and added to POS.`
    );

    setNewStaffName("");
    setNewStaffUsername("");
    setNewStaffPin("");
    setNewStaffCommission("30");

  } catch (error) {
    console.error("STAFF ACCOUNT CREATION ERROR:", error);
    setStaffCreateError(error.message || "Unable to create staff account.");
  }
};
const handleStaffStatusChange = async (person) => {
  if (!managerUnlocked) {
    alert("Manager access is required to change staff status.");
    return;
  }

  const newStatus = person.active === false;

  const action = newStatus ? "reactivate" : "deactivate";

  if (!window.confirm(
    `Are you sure you want to ${action} ${person.name}?`
  )) {
    return;
  }

  try {
    const { data, error } = await supabase.functions.invoke(
      "staff-status",
      {
        body: {
          staff_id: person.id,
          is_active: newStatus
        }
      }
    );

    if (error) {
      let message = error.message || "Staff status update failed.";

      try {
        const response = await error.context.json();
        if (response?.error) message = response.error;
      } catch {}

      throw new Error(message);
    }

    if (!data?.success) {
      throw new Error(data?.error || "Staff status update failed.");
    }

    const updatedStaff = staff.map(p =>
      p.id === person.id
        ? { ...p, active: newStatus }
        : p
    );

    saveStaff(updatedStaff);

    flash(
      newStatus
        ? `${person.name} has been reactivated.`
        : `${person.name} has been deactivated.`
    );

  } catch (error) {
    console.error("STAFF STATUS ERROR:", error);
    alert(error.message || "Could not change staff status.");
  }
};

const flash=t=>{setNotice(t);window.setTimeout(()=>setNotice(""),2500);};
  const todaySales=sales.filter(s=>s.date===today());
  const filtered=useMemo(()=>sales.filter(s=>[s.receiptNo,s.customerName,s.paymentMethod,...(s.items||[]).map(i=>i.serviceName+" "+i.staffName)].join(" ").toLowerCase().includes(search.toLowerCase())&&(!dateFilter||s.date===dateFilter)),[sales,search,dateFilter]);
  const exportSales=list=>csvDownload([["Receipt","Date","Customer","Services","Staff","Subtotal","Discount","VAT","Total","Commission","Payment"],...list.map(s=>[s.receiptNo,s.date,s.customerName,(s.items||[]).map(i=>`${i.serviceName} x${i.quantity}`).join("; "),(s.items||[]).map(i=>i.staffName).join("; "),s.subtotal,s.discount,s.vat,s.total,s.commission,s.paymentMethod])]);
  const nav=[["Management",LayoutDashboard],["New Sale",ShoppingCart],["Sales History",ReceiptText],["Services",Scissors]];
  
if (staffSession && staffProfile) {
  return (
    <StaffPortal
      staffSession={staffSession}
      staffProfile={staffProfile}
      onLogout={async () => {
        try {
          await supabase.functions.invoke("staff-logout", {
            body: {},
            headers: { "x-staff-session": staffSession }
          });
        } catch (error) {
          console.error("Staff logout error:", error);
        } finally {
          setStaffSession("");
          setStaffProfile(null);
          setStaffUsername("");
          setStaffPin("");
          if (isStaffPortal) {
  setPage("Staff Login");
} else {
  setPage("New Sale");
}
        }
      }}
    />
  );
}
if (isStaffPortal && !staffSession) {
  return (
    <div className="shell">
      <main className="main">
        <Panel
          title="Essence Staff Login"
          subtitle="Sign in with your personal username and six-digit PIN."
        >
          <form onSubmit={handleStaffLogin}>
            <Field label="Username">
              <input
                autoComplete="username"
                value={staffUsername}
                onChange={e => setStaffUsername(e.target.value)}
                required
              />
            </Field>

            <Field label="Six-digit PIN">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                autoComplete="current-password"
                value={staffPin}
                onChange={e =>
                  setStaffPin(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                required
              />
            </Field>

            {staffLoginError && (
              <p role="alert">{staffLoginError}</p>
            )}

            <button className="btn primary" type="submit">
              Sign in
            </button>
          </form>
        </Panel>
      </main>
    </div>
  );
}
if (page === "Management" && !managerUnlocked) {
  return (
    <div className="shell">
      <main className="main">
        <Panel title="Manager Sign In" subtitle="Sign in to access management.">
          <form onSubmit={handleManagerSignIn}>
            <Field label="Manager email">
              <input
                type="email"
                autoComplete="username"
                value={managerEmail}
                onChange={e => setManagerEmail(e.target.value)}
                required
              />
            </Field>

            <Field label="Manager password">
              <input
                type="password"
                autoComplete="current-password"
                value={managerPassword}
                onChange={e => setManagerPassword(e.target.value)}
                required
              />
            </Field>

            {managerAuthError && <p role="alert">{managerAuthError}</p>}

            <button className="btn primary" type="submit">
              Sign in as Manager
            </button>

            <button
              className="btn"
              type="button"
              onClick={() => setPage("New Sale")}
            >
              Back to POS
            </button>
          </form>
        </Panel>
      </main>
    </div>
  );
}

  return <div className="shell"><aside className="sidebar"><div className="brand"><span className="brandmark">E</span><div><b>ESSENCE</b><small>UNISEX SALON & SPA</small></div></div><nav>
  {nav.map(([n,I])=>(
    <button
      key={n}
      className={page===n?"nav active":"nav"}
      onClick={()=>{
  if (n === "Management") {
    if (staffSession) {
      alert("Management access is reserved for managers.");
      return;
    }
    setPage("Management");
  } else {
    setPage(n);
  }
}}
    >
      <I size={18}/>
      {n}
    </button>
  ))}
</nav><small className="sidefoot">Salon POS · VAT 7.5%</small></aside>
  <main className="main"><header className="top"><div><h1>{page}</h1><p>Essence Unisex Salon & Spa</p></div><span className="date"><CalendarDays size={16}/>{today()}</span></header>{notice&&<div className="notice">{notice}</div>}
  
{page==="Management"&&managerUnlocked&&<>
  <div className="actions">
    <button className="btn" onClick={()=>setManagementTab("Dashboard")}>Dashboard</button>
    <button className="btn" onClick={()=>setManagementTab("Staff & Commission")}>Staff & Commission</button>
    <button className="btn" onClick={()=>setManagementTab("Monthly Reports")}>Monthly Reports</button>
    <button className="btn" onClick={()=>{setManagerUnlocked(false);setPage("New Sale");}}>Lock Management</button>
  </div>
  {managementTab==="Dashboard"&&<Dashboard sales={sales} staff={staff} todaySales={todaySales} newSale={()=>setPage("New Sale")} exportAll={()=>exportSales(sales)}/>}
  {managementTab==="Staff & Commission"&&
  <Staff
    staff={staff}
    sales={sales}
    onStatusChange={handleStaffStatusChange}
  />
}
  {managementTab==="Staff & Commission" && managerUnlocked && (
  <Panel
    title="Create Staff Login Account"
    subtitle="Create a username and six-digit PIN for a staff member."
  >
    <form onSubmit={handleCreateStaff}>
      <Field label="Staff full name">
        <input
          value={newStaffName}
          onChange={e => setNewStaffName(e.target.value)}
          required
        />
      </Field>

      <Field label="Username">
        <input
          value={newStaffUsername}
          onChange={e =>
            setNewStaffUsername(
              e.target.value.toLowerCase().trim()
            )
          }
          autoComplete="off"
          required
        />
      </Field>

      <Field label="Six-digit PIN">
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          pattern="[0-9]{6}"
          value={newStaffPin}
          onChange={e =>
            setNewStaffPin(
              e.target.value.replace(/\D/g, "").slice(0, 6)
            )
          }
          autoComplete="new-password"
          required
        />
      </Field>

      <Field label="Commission (%)">
        <input
          type="number"
          min="0"
          max="100"
          step="0.01"
          value={newStaffCommission}
          onChange={e => setNewStaffCommission(e.target.value)}
          required
        />
      </Field>

      {staffCreateError && (
        <p role="alert">{staffCreateError}</p>
      )}

      {staffCreateMessage && (
        <p role="status">{staffCreateMessage}</p>
      )}

      <button className="btn primary" type="submit">
        Create Staff Account
      </button>
    </form>
  </Panel>
)}
 {managementTab==="Monthly Reports"&&<MonthlyReports sales={sales} staff={staff}/>}
</>}

 {page==="New Sale"&&<NewSale staff={staff} services={services} cancel={()=>setPage("Sales History")} complete={completeSale}/>}
  {page==="Sales History"&&<History sales={filtered} search={search} setSearch={setSearch} date={dateFilter} setDate={setDateFilter} exportIt={()=>exportSales(filtered)} remove={handleDeleteSale}/>}
  {page==="Services"&&<Services services={services} save={saveServices} flash={flash}/>}
  <footer>Essence Salon POS · Export your sales regularly for backup.</footer></main></div>;
}
function StaffPortal({ staffSession, staffProfile, onLogout }) {
  const [sales, setSales] = useState([]);
  
const [bookingSurcharges, setBookingSurcharges] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(
    new Date().getFullYear() + "-" +
    String(new Date().getMonth() + 1).padStart(2, "0")
  );

  useEffect(() => {
    let active = true;

    const loadMySales = async () => {
      setLoading(true);
      setError("");

      try {
        const { data, error } = await supabase.functions.invoke(
          "staff-my-sales",
          {
            body: {},
            headers: {
              "x-staff-session": staffSession
            }
          }
        );

        if (error) throw error;

        if (data?.success === false) {
          throw new Error(data.error || "Could not load your sales.");
        }

        const rows = Array.isArray(data)
          ? data
          : data?.sales || data?.items || data?.data || [];

        if (!Array.isArray(rows)) {
          throw new Error("The sales response has an unexpected format.");
        }

        const staffSales = rows.flatMap(sale =>
  (sale.items || []).map(item => ({
    ...item,
    sale_date: sale.sale_date,
    date: sale.sale_date,
    receipt_no: sale.receipt_no,
    customer_name: sale.customer_name,
    payment_method: sale.payment_method,
    sale_subtotal: Number(sale.subtotal || 0),
    sale_discount: Number(sale.discount || 0)
  }))
);

if (active) {
  setSales(staffSales);
  setBookingSurcharges(
    Array.isArray(data?.bookingSurcharges)
      ? data.bookingSurcharges
      : []
  );
}
      } catch (err) {
        console.error("MY SALES ERROR:", err);
        if (active) {
          setError(err.message || "Unable to load your sales.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadMySales();

    return () => {
      active = false;
    };
  }, [staffSession]);

  const getSale = item =>
    item.pos_sales || item.sale || item.sales || item;

  const getDate = item => {
    const sale = getSale(item);
    return sale.sale_date || sale.date || item.sale_date || "";
  };

  const getAmount = item =>
    Number(item.unit_price || item.amount || 0) *
    Number(item.quantity || 1);
  
  const getDiscountedAmount = item => {
  const amount = getAmount(item);
  const subtotal = Number(item.sale_subtotal || 0);
  const discount = Number(item.sale_discount || 0);

  const allocatedDiscount = subtotal > 0
    ? discount * amount / subtotal
    : 0;

  return Math.max(0, amount - allocatedDiscount);
};

  const getCommission = item => {
  const amountAfterDiscount = getDiscountedAmount(item);
  const amountAfterVat = amountAfterDiscount * 0.925;

  const rate =
    Number(item.commission_rate) ||
    Number(staffProfile.commission_rate) ||
    Number(staffProfile.commissionRate) ||
    30;

  return amountAfterVat * rate / 100;
};

  const monthlySales = sales.filter(item =>
    String(getDate(item)).startsWith(month)
  );
const groupedMonthlySales = Object.values(
  monthlySales.reduce((groups, item) => {
    const date = String(getDate(item)).slice(0, 10);

    if (!groups[date]) {
      groups[date] = {
        date,
        items: []
      };
    }

    groups[date].items.push(item);
    return groups;
  }, {})
).sort((a, b) => b.date.localeCompare(a.date));
  const totalSales = monthlySales.reduce(
  (sum, item) => sum + (getDiscountedAmount(item) * 0.925),
  0
);
const dailySales = sales.filter(item =>
  String(getDate(item)).slice(0, 10) === today()
);

const dailyTotalSales = dailySales.reduce(
  (sum, item) => sum + (getDiscountedAmount(item) * 0.925),
  0
);

const dailyCommission = dailySales.reduce(
  (sum, item) => sum + getCommission(item),
  0
);
  const totalCommission = monthlySales.reduce(
  (sum, item) => sum + getCommission(item),
  0
);

const allSales = sales.reduce(
  (sum, item) => sum + (getDiscountedAmount(item) * 0.925),
  0
);

const allCommission = sales.reduce(
  (sum, item) => sum + getCommission(item),
  0
);
const monthlyBookingSurcharges = bookingSurcharges.filter(
  item => String(item.booking_date || "").startsWith(month)
);

const monthlySurchargeTotal = monthlyBookingSurcharges.reduce(
  (sum, item) => sum + Number(item.amount || 0),
  0
);

const netMonthlyCommission = totalCommission - monthlySurchargeTotal;
  return (
    <div className="shell">
      <main className="main">
        <header className="top">
          <div>
            <h1>My Staff Portal</h1>
            <p>Essence Unisex Salon & Spa</p>
          </div>
          <button className="btn" onClick={onLogout}>
            Log out
          </button>
        </header>

        <Panel
          title={`Welcome, ${staffProfile.display_name || staffProfile.name || "Staff"}`}
          subtitle={`Your commission rate: ${staffProfile.commission_rate ?? staffProfile.commissionRate ?? 30}%`}
        >
          <div className="metrics">
  <Metric
    icon={ReceiptText}
    label="Today's Service Sales"
    value={money(dailyTotalSales)}
  />
  <Metric
    icon={Wallet}
    label="Today's Commission"
    value={money(dailyCommission)}
  />
</div>
        </Panel>

        <Panel
          title="My Monthly Summary"
          subtitle="Your sales and commission for the selected month."
        >
          <div className="filters">
            <Field label="Select month">
              <input
                type="month"
                value={month}
                onChange={e => setMonth(e.target.value)}
              />
            </Field>
          </div>

          <div className="metrics">
            <Metric
              label="Monthly Service Sales"
              value={money(totalSales)}
            />
            <Metric
  label="Commission Before Deductions"
  value={money(totalCommission)}
/>
<Metric
  label="Booking Surcharges"
  value={money(monthlySurchargeTotal)}
/>
<Metric
  label="Net Commission"
  value={money(netMonthlyCommission)}
/>
            <Metric
              label="Services Recorded"
              value={monthlySales.length}
            />
          </div>
        </Panel>
<Panel
  title="My Booking Surcharges"
  subtitle="Your booking deductions and the reasons recorded by management."
>
  <div className="metrics">
    <Metric
      label="Total Booking Surcharges This Month"
      value={money(monthlySurchargeTotal)}
    />
  </div>

  {bookingSurcharges.length === 0 ? (
    <p>No booking surcharges recorded.</p>
  ) : (
    <Table headers={["Booking Date", "Reason", "Amount"]}>
      {bookingSurcharges.map(item => (
        <tr key={item.id}>
          <td>{item.booking_date}</td>
          <td>{item.reason}</td>
          <td>{money(item.amount)}</td>
        </tr>
      ))}
    </Table>
  )}
</Panel>
        <Panel
          title="My Sales History"
          subtitle="Only transactions credited to your staff account."
        >
          {loading && <p>Loading your sales...</p>}

          {error && (
            <p className="error" role="alert">{error}</p>
          )}

          {!loading && !error && (
            <Table headers={[
              "Date",
              "Receipt",
              "Service",
              "Qty",
              "Amount",
              "Commission"
            ]}>
              {groupedMonthlySales.map(day => (
  <React.Fragment key={day.date}>
    <tr>
      <td colSpan="6" style={{
        background: "#edf2ed",
        fontWeight: "bold"
      }}>
        {day.date}
      </td>
    </tr>

    {day.items.map((item, index) => {
      const sale = getSale(item);

      return (
        <tr key={item.id || `${day.date}-${index}`}>
          <td>{getDate(item)}</td>
          <td>{sale.receipt_no || sale.receiptNo || "—"}</td>
          <td>{item.service_name || item.serviceName || "Service"}</td>
          <td>{item.quantity || 1}</td>
          <td>{money(getAmount(item) * 0.925)}</td>
          <td>{money(getCommission(item))}</td>
        </tr>
      );
    })}
  </React.Fragment>
))}

              {!monthlySales.length && (
                <tr>
                  <td colSpan="6" className="empty">
                    No sales recorded for this month.
                  </td>
                </tr>
              )}
            </Table>
          )}
        </Panel>
      </main>
    </div>
  );
}
function Panel({title,subtitle,children}){return <section className="panel"><div className="panelhead"><div><h2>{title}</h2><p>{subtitle}</p></div></div>{children}</section>}
function Field({label,children}){return <label className="field"><span>{label}</span>{children}</label>}
function Metric({icon:I,label,value}){return <div className="metric">{I&&<span className="metricicon"><I size={19}/></span>}<div><small>{label}</small><b>{value}</b></div></div>}
function Table({headers,children}){return <div className="tablewrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>}
function Dashboard({sales,staff,todaySales,newSale,exportAll}) {
 const rev=sales.reduce((a,s)=>a+Number(s.total||0),0), vat=sales.reduce((a,s)=>a+Number(s.vat||0),0), comm=sales.reduce((a,s)=>a+Number(s.commission||0),0);
 const perf=staff.map(p=>{const lines=sales.flatMap(s=>s.items||[]).filter(i=>i.staffId===p.id);return {...p,sales:lines.reduce((a,i)=>a+Number(i.unitPrice)*Number(i.quantity),0),commission:lines.reduce((a,i)=>a+Number(i.commissionAmount??(i.unitPrice*i.quantity*i.commissionRate/100)),0)}}).sort((a,b)=>b.sales-a.sales);
 return <><div className="actions"><button className="btn primary" onClick={newSale}><Plus size={16}/> New Sale</button><button className="btn" onClick={exportAll}><Download size={16}/> Export CSV</button></div><div className="metrics"><Metric icon={Wallet} label="Today's Revenue" value={money(todaySales.reduce((a,s)=>a+s.total,0))}/><Metric icon={ReceiptText} label="Today's Transactions" value={todaySales.length}/><Metric icon={Percent} label="Today's VAT" value={money(todaySales.reduce((a,s)=>a+s.vat,0))}/><Metric icon={Users} label="Today's Commission" value={money(todaySales.reduce((a,s)=>a+s.commission,0))}/></div><div className="metrics three"><Metric label="All-time Revenue" value={money(rev)}/><Metric label="All-time VAT" value={money(vat)}/><Metric label="All-time Commission" value={money(comm)}/></div>
 <Panel title="Staff Performance" subtitle="Service sales and estimated commissions"><Table headers={["Staff","Rate","Sales","Commission"]}>{perf.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.commissionRate}%</td><td>{money(p.sales)}</td><td>{money(p.commission)}</td></tr>)}{!perf.length&&<tr><td colSpan="4" className="empty">Add staff members to view performance.</td></tr>}</Table></Panel>
 <Panel title="Recent Sales" subtitle="Latest transactions"><Table headers={["Receipt","Date","Customer","Total"]}>{sales.slice(0,5).map(s=><tr key={s.id}><td>{s.receiptNo}</td><td>{s.date}</td><td>{s.customerName}</td><td>{money(s.total)}</td></tr>)}{!sales.length&&<tr><td colSpan="4" className="empty">No sales recorded yet.</td></tr>}</Table></Panel></>;
}
function NewSale({staff,services,cancel,complete}) {
 const [customer,setCustomer]=useState(""),[payment,setPayment]=useState("Cash"),[discount,setDiscount]=useState("0"),[notes,setNotes]=useState(""),[serviceSearch,setServiceSearch]=useState(""),[serviceId,setServiceId]=useState(""),[staffId,setStaffId]=useState(""),[qty,setQty]=useState("1"),[items,setItems]=useState([]);
 const activeStaff = staff.filter(person => person.active !== false);
  const matchingServices = services.filter(s => s.name.toLowerCase().includes(serviceSearch.toLowerCase()));
const service = services.find(s => s.id === serviceId);
const person = activeStaff.find(s => s.id === staffId);
 const subtotal=items.reduce((a,i)=>a+i.unitPrice*i.quantity,0), disc=Math.min(subtotal,Math.max(0,Number(discount)||0)), taxable=Math.max(0,subtotal-disc), vat=taxable*VAT_RATE,total=taxable;
 const commission=items.reduce((a,i)=>{
  const line=i.unitPrice*i.quantity;
  const allocated=subtotal?disc*line/subtotal:0;
  const taxable=Math.max(0,line-allocated);
  const afterVat=taxable-(taxable*VAT_RATE);
  return a+(afterVat*i.commissionRate/100);
},0);
 const salonBalance = Math.max(0, taxable - vat - commission);
 const add=()=>{if(!service||!person)return alert("Select a service and staff member.");setItems(v=>[...v,{id:uid(),serviceId:service.id,serviceName:service.name,staffId:person.id,staffName:person.name,quantity:Math.max(1,Math.floor(Number(qty)||1)),unitPrice:Number(service.price),commissionRate:Number(person.commissionRate)}]);setServiceId("");setServiceSearch("");setStaffId("");setQty("1");};
 const submit=e=>{
  e.preventDefault();
  if(!items.length)return alert("Add at least one service.");

  const now = new Date();
  const receiptNo = "ESS-" + Date.now().toString().slice(-8);

  complete({
    id:uid(),
    receiptNo,
    date:today(),
    settlementTime:now.toLocaleTimeString("en-NG", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }),
    customerName:customer.trim()||"Walk-in Customer",paymentMethod:payment,notes,items:items.map(i=>({...i,commissionAmount:Math.max(0,i.unitPrice*i.quantity-(subtotal?disc*i.unitPrice*i.quantity/subtotal:0))*i.commissionRate/100})),subtotal,discount:disc,vat,total,commission,status:"Paid"});};
 return <Panel title="New POS Transaction" subtitle="Add multiple services to one sale."><form onSubmit={submit}><div className="formgrid"><Field label="Customer name"><input value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Walk-in Customer"/></Field><Field label="Payment method"><select value={payment} onChange={e=>setPayment(e.target.value)}>{["Cash","Bank Transfer","Card","POS Terminal","Other"].map(x=><option key={x}>{x}</option>)}</select></Field></div><h3>Add a service</h3><div className="formgrid four"><Field label="Search service">
  <input
    type="text"
    value={serviceSearch}
    onChange={e => {
      setServiceSearch(e.target.value);
      setServiceId("");
    }}
    placeholder="Type service name..."
  />
  <select value={serviceId} onChange={e=>setServiceId(e.target.value)}>
    <option value="">Select service</option>
    {matchingServices.map(s=>(
      <option key={s.id} value={s.id}>
        {s.name} — {money(s.price)}
      </option>
    ))}
  </select>
</Field><Field label="Staff member"><select value={staffId} onChange={e=>setStaffId(e.target.value)}><option value="">Select staff</option>{activeStaff.map(p=>(
  <option key={p.id} value={p.id}>
    {p.name} ({p.commissionRate}%)
  </option>
))}</select></Field><Field label="Quantity"><input type="number" min="1" value={qty} onChange={e=>setQty(e.target.value)}/></Field><Field label="Auto-filled price"><div className="price">{money(service?.price||0)}</div></Field></div><button type="button" className="btn" onClick={add}><Plus size={16}/> Add to cart</button>
 <div className="tablewrap cart"><Table headers={["Service","Staff","Price","Qty","Amount",""]}>{items.map(i=><tr key={i.id}><td>{i.serviceName}</td><td>{i.staffName}</td><td>{money(i.unitPrice)}</td><td><input className="qty" type="number" min="1" value={i.quantity} onChange={e=>setItems(v=>v.map(x=>x.id===i.id?{...x,quantity:Math.max(1,Number(e.target.value)||1)}:x))}/></td><td>{money(i.unitPrice*i.quantity)}</td><td><button type="button" className="iconbtn danger" onClick={()=>setItems(v=>v.filter(x=>x.id!==i.id))}><Trash2 size={15}/></button></td></tr>)}{!items.length&&<tr><td colSpan="6" className="empty">Cart is empty.</td></tr>}</Table></div>
 <div className="checkout"><div className="stack"><Field label="Discount (₦)"><input type="number" min="0" max={subtotal} step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></Field><Field label="Notes"><textarea rows="3" value={notes} onChange={e=>setNotes(e.target.value)}/></Field></div><div className="totals"><div><span>Subtotal</span><b>{money(subtotal)}</b></div><div><span>Discount</span><b>-{money(disc)}</b></div>
<div><span>VAT deducted (7.5%)</span><b>-{money(vat)}</b></div>
<div><span>Staff commission deducted</span><b>-{money(commission)}</b></div>
<div className="grand"><span>Customer pays</span><b>{money(total)}</b></div>
</div></div><div className="actions end"><button type="button" className="btn" onClick={cancel}>Cancel</button><button className="btn primary" type="submit"><Check size={16}/> Complete Sale</button></div></form></Panel>;
}

function History({sales,search,setSearch,date,setDate,exportIt,remove}) {
  const [receipt,setReceipt] = useState(null);
  const [pendingDelete,setPendingDelete] = useState(null);
  const [managerPassword,setManagerPassword] = useState("");
  const [deleteError,setDeleteError] = useState("");
  const [deleting,setDeleting] = useState(false);
  const dailyTotals = Object.values(
  sales.reduce((groups, sale) => {
    const day = String(sale.date || "").slice(0, 10);

    if (!groups[day]) {
      groups[day] = {
        date: day,
        total: 0,
        transactions: 0
      };
    }

    groups[day].total += Number(sale.total || 0);
    groups[day].transactions += 1;

    return groups;
  }, {})
).sort((a, b) => b.date.localeCompare(a.date));

  const confirmDelete = async (event) => {
    event.preventDefault();
    setDeleteError("");

    if (!managerPassword) {
      setDeleteError("Enter the manager password.");
      return;
    }

    setDeleting(true);

    try {
      const success = await remove(pendingDelete.id, managerPassword);

      if (success) {
        setPendingDelete(null);
        setManagerPassword("");
      } else {
        setDeleteError("Sale was not deleted. Please try again.");
      }
    } catch (error) {
      setDeleteError(error.message || "Unable to delete sale.");
    } finally {
      setDeleting(false);
    }
  };

  return <>
    <Panel title="Sales History" subtitle="Search, review, print receipts, and export transactions.">
      <div className="filters">
        <label className="search">
          <Search size={16}/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search receipt, customer, service or staff"/>
        </label>
        <Field label="Date">
          <input type="date" value={date} onChange={e=>setDate(e.target.value)}/>
        </Field>
        <button className="btn" onClick={()=>{setSearch("");setDate("");}}>
          <RotateCcw size={15}/> Reset
        </button>
        <button className="btn" onClick={exportIt}>
          <Download size={15}/> Export CSV
        </button>
      </div>
      
<div style={{marginBottom: "24px"}}>
  <h3>Daily Sales Summary</h3>

  <Table headers={["Date","Total Daily Sales","Transactions"]}>
    {dailyTotals.map(day => (
      <tr key={day.date}>
        <td>{day.date}</td>
        <td>{money(day.total)}</td>
        <td>{day.transactions}</td>
      </tr>
    ))}

    {!dailyTotals.length && (
      <tr>
        <td colSpan="3" className="empty">
          No daily sales available.
        </td>
      </tr>
    )}
  </Table>
</div>
      <Table headers={["Receipt","Date","Customer","Total","Payment","Actions"]}>
        {sales.map(s=><tr key={s.id}>
          <td>{s.receiptNo}</td>
          <td>{s.date}</td>
          <td>{s.customerName}</td>
          <td>{money(s.total)}</td>
          <td>{s.paymentMethod}</td>
          <td>
            <div className="inline">
              <button className="iconbtn" onClick={()=>setReceipt(s)} title="Receipt">
                <ReceiptText size={15}/>
              </button>
              <button
                className="iconbtn danger"
                onClick={()=>{
                  setPendingDelete(s);
                  setManagerPassword("");
                  setDeleteError("");
                }}
                title="Delete"
              >
                <Trash2 size={15}/>
              </button>
            </div>
          </td>
        </tr>)}
        {!sales.length&&<tr><td colSpan="6" className="empty">No sales match these filters.</td></tr>}
      </Table>
    </Panel>

    {receipt&&<ReceiptModal sale={receipt} close={()=>setReceipt(null)}/>}

    {pendingDelete&&
      <div className="overlay">
        <section className="receipt">
          <h2>Manager authorisation</h2>
          <p>
            Enter the manager password to permanently delete receipt
            <b> {pendingDelete.receiptNo}</b>.
          </p>

          <form onSubmit={confirmDelete}>
            <Field label="Manager password">
              <input
                type="password"
                value={managerPassword}
                onChange={e=>setManagerPassword(e.target.value)}
                placeholder="Enter manager password"
                autoComplete="current-password"
                required
              />
            </Field>

            {deleteError&&<p className="error">{deleteError}</p>}

            <div className="actions end">
              <button
                type="button"
                className="btn"
                disabled={deleting}
                onClick={()=>{
                  setPendingDelete(null);
                  setManagerPassword("");
                  setDeleteError("");
                }}
              >
                Cancel
              </button>
              <button className="btn danger" type="submit" disabled={deleting}>
                {deleting ? "Verifying..." : "Verify and delete"}
              </button>
            </div>
          </form>
        </section>
      </div>
    }
  </>;
}

function Services({services,save,flash}) {
 const [name,setName]=useState(""),[price,setPrice]=useState(""),[editing,setEditing]=useState(null);
 const reset=()=>{setName("");setPrice("");setEditing(null);};
 const submit=e=>{e.preventDefault();if(!name.trim()||price===""||!Number.isFinite(Number(price))||Number(price)<0)return alert("Enter a service name and valid price.");save(editing?services.map(s=>s.id===editing?{...s,name:name.trim(),price:Number(price)}:s):[...services,{id:uid(),name:name.trim(),price:Number(price)}]);flash(editing?"Service updated.":"Service added.");reset();};
 return <Panel title="Service Catalogue" subtitle="Manage service names and prices."><form className="formgrid editor" onSubmit={submit}><Field label="Service name"><input required value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Braiding"/></Field><Field label="Price (₦)"><input required type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></Field><div className="editactions"><button className="btn primary"><Plus size={15}/>{editing?"Save changes":"Add service"}</button>{editing&&<button type="button" className="btn" onClick={reset}><X size={15}/> Cancel</button>}</div></form><Table headers={["Service","Price","Actions"]}>{services.map(s=><tr key={s.id}><td>{s.name}</td><td>{money(s.price)}</td><td><div className="inline"><button className="iconbtn" onClick={()=>{setEditing(s.id);setName(s.name);setPrice(String(s.price));}}><Pencil size={15}/></button><button className="iconbtn danger" onClick={()=>{if(confirm(`Delete ${s.name}? Existing sales stay recorded.`)){save(services.filter(x=>x.id!==s.id));flash("Service deleted.");}}}><Trash2 size={15}/></button></div></td></tr>)}{!services.length&&<tr><td colSpan="3" className="empty">Add your first service above.</td></tr>}</Table></Panel>;
}
function Staff({ staff, sales, onStatusChange }) {
  const [busyId, setBusyId] = useState("");
  const [bookingSurcharges, setBookingSurcharges] = useState([]);
const [surchargeLoading, setSurchargeLoading] = useState(true);
  const [surchargeStaffId, setSurchargeStaffId] = useState("");
const [surchargeAmount, setSurchargeAmount] = useState("");
const [surchargeReason, setSurchargeReason] = useState("");
const [surchargeDate, setSurchargeDate] = useState(
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10)
);
const [surchargeSaving, setSurchargeSaving] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(
  new Date().toISOString().slice(0, 7)
);
  const [selectedYear, setSelectedYear] = useState(
  String(new Date().getFullYear())
);
  useEffect(() => {
  let active = true;

  const loadBookingSurcharges = async () => {
    setSurchargeLoading(true);

    const { data, error } = await supabase
      .from("staff_booking_surcharges")
      .select("*")
      .order("booking_date", { ascending: false });

    if (!active) return;

    if (error) {
      console.error("Could not load booking surcharges:", error);
      setSurchargeLoading(false);
      return;
    }

    setBookingSurcharges(data || []);
    setSurchargeLoading(false);
  };

  loadBookingSurcharges();

  return () => {
    active = false;
  };
}, []);
console.log("STAFF COMMISSION CHECK:", {
  selectedMonth,
  salesCount: sales.length,
  latestSaleDate: sales[0]?.date,
  latestSaleItems: sales[0]?.items
});
  const annualRevenue = person =>
  sales
    .filter(sale =>
      String(sale.date || "").startsWith(selectedYear)
    )
    .reduce(
      (sum, sale) =>
        sum +
        (sale.items || [])
          .filter(item => item.staffId === person.id)
          .reduce((total, item) => {
            const amount =
              Number(item.unitPrice || 0) *
              Number(item.quantity || 0);

            const allocatedDiscount =
              Number(sale.subtotal || 0) > 0
                ? Number(sale.discount || 0) *
                  amount /
                  Number(sale.subtotal)
                : 0;

            const afterDiscount = Math.max(
              0,
              amount - allocatedDiscount
            );

            return total + afterDiscount * 0.925;
          }, 0),
      0
    );
  const commissionTotal = (person, monthOnly = false) =>
  sales.reduce((sum, sale) => {
    const saleDate = String(sale.date || "");

    if (monthOnly && !saleDate.startsWith(selectedMonth)) {
      return sum;
    }

    const items = (sale.items || []).filter(
      item => item.staffId === person.id
    );

    const saleSubtotal = Number(sale.subtotal || 0);
    const discount = Number(sale.discount || 0);

    return sum + items.reduce((total, item) => {
      const amount =
        Number(item.unitPrice || 0) *
        Number(item.quantity || 1);

      const allocatedDiscount = saleSubtotal > 0
        ? discount * amount / saleSubtotal
        : 0;

      const afterDiscount = Math.max(
        0,
        amount - allocatedDiscount
      );

      const afterVat = afterDiscount * 0.925;

      const rate = Number(item.commissionRate) > 0
  ? Number(item.commissionRate)
  : Number(person.commissionRate || 30);

      return total + afterVat * rate / 100;
    }, 0);
  }, 0);
  const bookingSurchargeTotal = (person, monthOnly = false) =>
  bookingSurcharges
    .filter(item =>
      item.staff_id === person.id &&
      (
        !monthOnly ||
        String(item.booking_date || "").startsWith(selectedMonth)
      )
    )
    .reduce(
      (sum, item) => sum + Number(item.amount || 0),
      0
    );
  const netCommissionTotal = (person, monthOnly = false) =>
  commissionTotal(person, monthOnly) -
  bookingSurchargeTotal(person, monthOnly);
  const annualCommissionTotal = person =>
  sales
    .filter(sale =>
      String(sale.date || "").startsWith(selectedYear)
    )
    .reduce(
      (sum, sale) =>
        sum +
        (sale.items || [])
          .filter(item => item.staffId === person.id)
          .reduce((total, item) => {
            const line =
              Number(item.unitPrice || 0) *
              Number(item.quantity || 0);

            const allocatedDiscount =
              Number(sale.subtotal || 0) > 0
                ? Number(sale.discount || 0) *
                  line /
                  Number(sale.subtotal)
                : 0;

            const afterDiscount = Math.max(
              0,
              line - allocatedDiscount
            );

            const afterVat = afterDiscount * 0.925;

            const rate =
              Number(item.commissionRate) > 0
                ? Number(item.commissionRate)
                : Number(person.commissionRate || 30);

            return total + afterVat * rate / 100;
          }, 0),
      0
    );

const annualNetCommissionTotal = person =>
  annualCommissionTotal(person) -
  bookingSurcharges
    .filter(item =>
      item.staff_id === person.id &&
      String(item.booking_date || "").startsWith(selectedYear)
    )
    .reduce(
      (sum, item) => sum + Number(item.amount || 0),
      0
    );
  const changeStatus = async person => {
    setBusyId(person.id);

    try {
      await onStatusChange(person);
    } finally {
      setBusyId("");
    }
  };
const saveBookingSurcharge = async () => {
  const amount = Number(surchargeAmount);

  if (!surchargeStaffId) {
    alert("Please select a staff member.");
    return;
  }

  if (!amount || amount <= 0) {
    alert("Please enter a valid surcharge amount.");
    return;
  }

  if (!surchargeReason.trim()) {
    alert("Please enter the reason for the booking surcharge.");
    return;
  }

  setSurchargeSaving(true);

  try {
    const { data, error } = await supabase
      .from("staff_booking_surcharges")
      .insert({
        staff_id: surchargeStaffId,
        amount,
        reason: surchargeReason.trim(),
        booking_date: surchargeDate
      })
      .select()
      .single();

    if (error) throw error;

    setBookingSurcharges(previous => [data, ...previous]);
    setSurchargeStaffId("");
    setSurchargeAmount("");
    setSurchargeReason("");

    alert("Booking surcharge saved successfully.");
  } catch (error) {
    console.error("BOOKING SURCHARGE ERROR:", error);
    alert(error.message || "Could not save booking surcharge.");
  } finally {
    setSurchargeSaving(false);
  }
};
  return (
    <Panel
      title="Staff & Commission"
      subtitle="Manage staff account status and view historical service sales. Inactive staff remain in your records."
    >
      <div style={{
  border: "1px solid #ddd",
  borderRadius: "10px",
  padding: "16px",
  marginBottom: "20px"
}}>
  <h3>Record Booking Surcharge</h3>

  <div className="filters">
    <Field label="Select staff member">
      <select
        value={surchargeStaffId}
        onChange={e => setSurchargeStaffId(e.target.value)}
      >
        <option value="">Choose staff member</option>
        {staff.map(person => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </select>
    </Field>

    <Field label="Booking date">
      <input
        type="date"
        value={surchargeDate}
        onChange={e => setSurchargeDate(e.target.value)}
      />
    </Field>

    <Field label="Surcharge amount (₦)">
      <input
        type="number"
        min="1"
        step="0.01"
        value={surchargeAmount}
        onChange={e => setSurchargeAmount(e.target.value)}
        placeholder="Enter amount"
      />
    </Field>

    <Field label="Reason for deduction">
      <input
        type="text"
        value={surchargeReason}
        onChange={e => setSurchargeReason(e.target.value)}
        placeholder="Explain the booking deduction"
      />
    </Field>
  </div>

  <button
    type="button"
    className="btn primary"
    disabled={surchargeSaving}
    onClick={saveBookingSurcharge}
  >
    {surchargeSaving ? "Saving..." : "Save Booking Surcharge"}
  </button>
</div>
      <div className="filters">
  <Field label="Select commission month">
    <input
      type="month"
      value={selectedMonth}
      onChange={e => setSelectedMonth(e.target.value)}
    />
  </Field>

  <Field label="Select annual report year">
    <select
      value={selectedYear}
      onChange={e => setSelectedYear(e.target.value)}
    >
      {Array.from(
        { length: 6 },
        (_, i) => new Date().getFullYear() - i
      ).map(year => (
        <option key={year} value={String(year)}>
          {year}
        </option>
      ))}
    </select>
  </Field>
</div>

      <Table headers={[
  "Staff member",
  "Commission rate",
  "Annual service sales",
"Net monthly commission",
"Net annual commission",
  "Status",
  "Action"
]}>
        {staff.map(person => {
          const isActive = person.active !== false;

          return (
            <tr key={person.id}>
              <td>{person.name}</td>
              <td>{person.commissionRate}%</td>
              <td>{money(annualRevenue(person))}</td>
<td>{money(netCommissionTotal(person, true))}</td>
<td>{money(annualNetCommissionTotal(person))}</td>

              <td>
                <span className={isActive ? "status-active" : "status-inactive"}>
                  {isActive ? "Active" : "Inactive"}
                </span>
              </td>
              <td>
                <button
                  type="button"
                  className={isActive ? "btn danger" : "btn primary"}
                  disabled={busyId === person.id}
                  onClick={() => changeStatus(person)}
                >
                  {busyId === person.id
                    ? "Updating..."
                    : isActive
                      ? "Deactivate"
                      : "Reactivate"}
                </button>
              </td>
            </tr>
          );
        })}

        {!staff.length && (
          <tr>
            <td colSpan="7" className="empty">
              No staff accounts found. Create a staff login account below.
            </td>
          </tr>
        )}
      </Table>
    </Panel>
  );
}
function ReceiptModal({sale,close}) {
 return <div className="overlay"><section className="receipt"><div className="receipthead"><h2>ESSENCE</h2><b>UNISEX SALON & SPA</b><p>SALES RECEIPT</p></div><div className="receiptmeta"><div><span>Receipt</span><b>{sale.receiptNo}</b></div><div><span>Date</span><b>{sale.date}</b></div><div>
  <span>Time of Settlement</span>
  <b>{sale.settlementTime || "—"}</b>
</div><div><span>Customer</span><b>{sale.customerName}</b></div><div><span>Payment</span><b>{sale.paymentMethod}</b></div></div><Table headers={["Service / Staff","Qty","Amount"]}>{(sale.items||[]).map((i,n)=><tr key={i.id||n}><td>{i.serviceName}<small className="staffsub">{i.staffName}</small></td><td>{i.quantity}</td><td>{money(i.unitPrice*i.quantity)}</td></tr>)}</Table><div className="totals"><div><span>Subtotal</span><b>{money(sale.subtotal)}</b></div><div><span>Discount</span><b>-{money(sale.discount)}</b></div><div className="grand"><span>Total paid</span><b>{money(sale.total)}</b></div></div><p className="thanks">Thank you for choosing Essence!</p><div className="actions end no-print"><button className="btn" onClick={close}>Close</button><button className="btn primary" onClick={()=>window.print()}><Printer size={15}/> Print receipt</button></div></section></div>;
}

function MonthlyReports({sales,staff}) {
 const currentMonth = new Date().getFullYear()+"-"+String(new Date().getMonth()+1).padStart(2,"0");
 const [month,setMonth] = useState(currentMonth);
 const filtered = sales.filter(s => (s.date||"").startsWith(month));
 const sum = key => filtered.reduce((a,s)=>a+Number(s[key]||0),0);
 const totalSales = sum("total");
 const vat = sum("vat");
 const commission = sum("commission");
 const salonBalance = filtered.reduce((a,s)=>a+Math.max(0,Number(s.total||0)-Number(s.vat||0)-Number(s.commission||0)),0);
 const exportReport = () => {
 
  const rows = [
   ["Essence Salon & Spa Monthly Report",month],
   ["Receipt","Date","Customer","Sales","Discount","VAT","Commission","Salon Balance"],
   ...filtered.map(s=>[
    s.receiptNo,s.date,s.customerName,s.total,s.discount,s.vat,s.commission,
    Math.max(0,Number(s.total||0)-Number(s.vat||0)-Number(s.commission||0))
   ])
  ];

  const csv = rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\n");
  const blob = new Blob([csv],{type:"text/csv;charset=utf-8;"});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "Essence-Monthly-Report-"+month+".csv";
  link.click();
  URL.revokeObjectURL(url);
 };

 
const staffTotals = staff.map(p => {
  let salesTotal = 0, commissionTotal = 0;

  filtered.forEach(s => {
    (s.items || [])
      .filter(i => i.staffId === p.id)
      .forEach(i => {
        const line =
          Number(i.unitPrice || 0) *
          Number(i.quantity || 0);

        const saleSubtotal = Number(s.subtotal || 0);
        const saleDiscount = Number(s.discount || 0);

        const discountShare = saleSubtotal > 0
          ? saleDiscount * line / saleSubtotal
          : 0;

        const discountedLine = Math.max(
          0,
          line - discountShare
        );

        // Service sales after allocated discount
        salesTotal += discountedLine;

        // Preserve the existing stored commission calculation
        const commissionBeforeVat = Number(
          i.commissionAmount ??
          (
            discountedLine *
            Number(i.commissionRate || p.commissionRate || 0) / 100
          )
        );

        commissionTotal += commissionBeforeVat * 0.925;
      });
  });

  return { ...p, salesTotal, commissionTotal };
});


 return <Panel title="Monthly Reports" subtitle="Review monthly sales, deductions and staff performance.">
  <div className="filters">
   <Field label="Report month"><input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></Field>
   <button className="btn primary" onClick={exportReport}><Download size={15}/> Export monthly CSV</button>
  </div>
  <div className="stats">
   <div className="stat"><span>Total sales collected</span><strong>{money(totalSales)}</strong></div>
   <div className="stat"><span>VAT deducted (7.5%)</span><strong>{money(vat)}</strong></div>
   <div className="stat"><span>Staff commission</span><strong>{money(commission)}</strong></div>
   <div className="stat"><span>Salon balance</span><strong>{money(salonBalance)}</strong></div>
  </div>
  <Panel title="Sales transactions" subtitle={month}>
   <Table headers={["Receipt","Date","Customer","Sales","Discount","VAT","Commission","Salon balance"]}>
    {filtered.map(s=><tr key={s.id}>
     <td>{s.receiptNo}</td><td>{s.date}</td><td>{s.customerName}</td>
     <td>{money(s.total)}</td><td>{money(s.discount)}</td><td>{money(s.vat)}</td>
     <td>{money(s.commission)}</td>
     <td>{money(Math.max(0,Number(s.total||0)-Number(s.vat||0)-Number(s.commission||0)))}</td>
    </tr>)}
    {!filtered.length&&<tr><td colSpan="8" className="empty">No sales recorded for this month.</td></tr>}
   </Table>
  </Panel>
  <Panel title="Staff performance" subtitle="Service sales and commission earned during the selected month.">
   <Table headers={["Staff member","Commission rate","Service sales","Commission earned"]}>
    {staffTotals.map(p=><tr key={p.id}>
     <td>{p.name}</td><td>{p.commissionRate}%</td>
     <td>{money(p.salesTotal)}</td><td>{money(p.commissionTotal)}</td>
    </tr>)}
    {!staffTotals.length&&<tr><td colSpan="4" className="empty">No staff members added yet.</td></tr>}
   </Table>
  </Panel>
 </Panel>;
}
createRoot(document.getElementById("root")).render(<React.StrictMode><App/></React.StrictMode>);
