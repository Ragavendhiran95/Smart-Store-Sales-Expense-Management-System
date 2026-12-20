import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, LineChart, Line } from 'recharts';

const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const shiftDate = (date, days) => { const d = new Date(`${date}T12:00:00+05:30`); d.setDate(d.getDate() + days); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); };
const currency = n => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tabs = [ ['daily','Daily Report'], ['monthly','Monthly Report'], ['yearly','Yearly Report'], ['collections','Payment Collection'], ['outstanding','Pending Balance'], ['customers','Customer Outstanding'], ['staff','Staff-wise Collection'] ];
const methodNames = { cash: 'Cash', upi: 'UPI', card: 'Card', other: 'Other' };

export default function Reports() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('daily');
  const [startDate, setStartDate] = useState(todayIST());
  const [endDate, setEndDate] = useState(todayIST());
  const [method, setMethod] = useState('');
  const [ledger, setLedger] = useState(null);
  const [outstanding, setOutstanding] = useState(null);
  const [staffRows, setStaffRows] = useState([]);
  const [customerRows, setCustomerRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!startDate || !endDate || startDate > endDate) { setError('Please select a valid date range.'); return; }
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ startDate, endDate }); if (method) params.set('method', method);
      const [ledgerRes, outstandingRes, staffRes, customerRes] = await Promise.all([
        axios.get(`/api/reports/ledger?${params}`), axios.get('/api/reports/customers-outstanding'),
        axios.get('/api/reports/staff'), axios.get('/api/sales/customers/summary')
      ]);
      setLedger(ledgerRes.data); setOutstanding(outstandingRes.data); setStaffRows(staffRes.data || []); setCustomerRows(customerRes.data.customers || []);
    } catch (e) { setError(e.response?.data?.message || 'Could not load reports. Check the backend connection and try again.'); }
    finally { setLoading(false); }
  }, [startDate, endDate, method]);
  useEffect(() => { load(); }, [load]);

  const transactions = ledger?.transactions || [];
  const grouped = useMemo(() => {
    const map = new Map();
    transactions.forEach(t => { const k = t.date; if (!map.has(k)) map.set(k, { date: k, cash: 0, upi: 0, card: 0, other: 0, total: 0, count: 0 }); const r = map.get(k); r[t.method] += Number(t.amount || 0); r.total += Number(t.amount || 0); r.count += 1; });
    if (startDate && endDate && startDate <= endDate) { for (let d = startDate; d <= endDate; d = shiftDate(d, 1)) if (!map.has(d)) map.set(d, { date:d,cash:0,upi:0,card:0,other:0,total:0,count:0 }); }
    return [...map.values()].sort((a,b) => a.date.localeCompare(b.date));
  }, [transactions, startDate, endDate]);
  const monthGroups = useMemo(() => {
    const map = new Map(); grouped.forEach(d => { const k = d.date.slice(0,7); if (!map.has(k)) map.set(k,{ month:k,cash:0,upi:0,card:0,other:0,total:0,count:0 }); const r=map.get(k); ['cash','upi','card','other','total','count'].forEach(key=>r[key]+=d[key]); }); return [...map.values()];
  }, [grouped]);
  const totals = ledger?.totals || { cash:0, upi:0, card:0, other:0, transactions:0 };
  const collected = totals.cash + totals.upi + totals.card + totals.other;

  const exportCsv = () => {
    const rows = [['Date','Bill Number','Customer ID','Customer','Mobile','Payment Method','Amount Received','Bill Amount','Bill Balance','Staff'], ...transactions.map(t => [t.date,t.saleNumber,t.customerCode,t.customerName,t.customerPhone,methodNames[t.method],t.amount,t.billAmount,t.billBalance,t.staffName])];
    const csv = rows.map(row => row.map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(',')).join('\r\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=`smart-store-${tab}-${startDate}-to-${endDate}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const setPreset = name => { const today = todayIST(); if (name==='today') {setStartDate(today);setEndDate(today);} else if(name==='yesterday'){const y=shiftDate(today,-1);setStartDate(y);setEndDate(y);} else if(name==='week'){setStartDate(shiftDate(today,-6));setEndDate(today);} else if(name==='month'){setStartDate(`${today.slice(0,7)}-01`);setEndDate(today);} else if(name==='previous'){const d=new Date(`${today}T12:00:00+05:30`);d.setMonth(d.getMonth()-1);const first=new Date(d.getFullYear(),d.getMonth(),1);const last=new Date(d.getFullYear(),d.getMonth()+1,0);setStartDate(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(first));setEndDate(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(last));} else if(name==='year'){setStartDate(`${today.slice(0,4)}-01-01`);setEndDate(today);} };
  const card = (label,value,color,sub) => <div className="col-6 col-xl-3" key={label}><div className="card p-3 h-100" style={{borderLeft:`4px solid ${color}`}}><div className="text-muted small">{label}</div><div className="fs-5 fw-bold mt-1">{value}</div>{sub && <small className="text-muted">{sub}</small>}</div></div>;
  const pageTitle = tabs.find(t=>t[0]===tab)?.[1];

  return <div className="reports-page">
    <div className="page-header d-flex flex-wrap justify-content-between align-items-start gap-2"><div><h4>Reports &amp; Analytics</h4><p className="text-muted mb-0">Daily, monthly and yearly collections, payment history and outstanding balances.</p></div><div className="d-flex gap-2"><button className="btn btn-outline-primary btn-sm" onClick={exportCsv} disabled={!transactions.length}>Export CSV (Excel compatible)</button><button className="btn btn-outline-secondary btn-sm" onClick={()=>window.print()}>Print / Save PDF</button></div></div>
    <div className="d-flex flex-wrap gap-2 mb-3">{tabs.map(([key,label])=><button key={key} className={`btn btn-sm ${tab===key?'btn-primary':'btn-outline-primary'}`} onClick={()=>setTab(key)}>{label}</button>)}</div>
    <div className="card p-3 mb-3"><div className="row g-2 align-items-end"><div className="col-6 col-md-3"><label className="form-label small">From Date (IST)</label><input className="form-control" type="date" value={startDate} onChange={e=>setStartDate(e.target.value)}/></div><div className="col-6 col-md-3"><label className="form-label small">To Date (IST)</label><input className="form-control" type="date" value={endDate} onChange={e=>setEndDate(e.target.value)}/></div><div className="col-6 col-md-2"><label className="form-label small">Payment Method</label><select className="form-select" value={method} onChange={e=>setMethod(e.target.value)}><option value="">All methods</option><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="other">Other</option></select></div><div className="col-6 col-md-4 d-flex flex-wrap gap-1"><button className="btn btn-outline-secondary btn-sm" onClick={()=>setPreset('today')}>Today</button><button className="btn btn-outline-secondary btn-sm" onClick={()=>setPreset('yesterday')}>Yesterday</button><button className="btn btn-outline-secondary btn-sm" onClick={()=>setPreset('week')}>7 days</button><button className="btn btn-outline-secondary btn-sm" onClick={()=>setPreset('month')}>This month</button><button className="btn btn-outline-secondary btn-sm" onClick={()=>setPreset('previous')}>Last month</button><button className="btn btn-outline-secondary btn-sm" onClick={()=>setPreset('year')}>This year</button></div></div><div className="mt-2"><button className="btn btn-primary btn-sm" onClick={load} disabled={loading}>{loading?'Loading…':'Apply Filters'}</button></div></div>
    {error && <div className="alert alert-danger">{error}</div>}{loading && <div className="text-center py-4"><div className="spinner-border text-primary"/></div>}
    {!loading && ledger && <>
      <div className="mb-3"><h5 className="mb-0">{pageTitle}</h5><small className="text-muted">{startDate} to {endDate} · Asia/Kolkata</small></div>
      {['daily','monthly','yearly','collections'].includes(tab) && <>
        <div className="row g-3 mb-3">{card('Cash Collection',currency(totals.cash),'#16834a')}{card('UPI Collection',currency(totals.upi),'#1976d2')}{card('Card Collection',currency(totals.card),'#7b4bc4')}{card('Other Collection',currency(totals.other),'#64748b')}{card('Total Amount Collected',currency(collected),'#16834a',`${totals.transactions} successful payment transactions`)}{card('New Pending on Bills',currency(ledger.newPending),'#e58a16')}{card('Received Against Older Bills',currency(ledger.pendingReceived),'#1976d2')}{card('Current Outstanding',currency(ledger.currentOutstanding),'#dc3545',`${ledger.customersWithBalance} customers with balance`)}{card('Expenses in Period',currency(ledger.expenses),'#64748b')}</div>
        <div className="card table-card mb-3"><div className="card-header d-flex justify-content-between"><span>{tab==='yearly'?'Month-wise Collection':tab==='monthly'?'Day-wise Collection':'Daily Payment Transactions'}</span><small className="text-muted">{transactions.length} payments</small></div><div className="card-body">{(tab==='monthly'||tab==='yearly') && <div style={{width:'100%',height:280}}><ResponsiveContainer><BarChart data={tab==='yearly'?monthGroups:grouped}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey={tab==='yearly'?'month':'date'} tick={{fontSize:10}}/><YAxis/><Tooltip formatter={v=>currency(v)}/><Legend/><Bar dataKey="cash" name="Cash" fill="#16834a"/><Bar dataKey="upi" name="UPI" fill="#1976d2"/><Bar dataKey="card" name="Card" fill="#7b4bc4"/><Bar dataKey="other" name="Other" fill="#f59e0b"/></BarChart></ResponsiveContainer></div>}
          <div className="table-responsive"><table className="table table-sm table-hover align-middle"><thead><tr>{tab==='yearly'?<><th>Month</th><th>Payments</th><th>Cash</th><th>UPI</th><th>Card</th><th>Total Collection</th></>:tab==='monthly'?<><th>Date</th><th>Payments</th><th>Cash</th><th>UPI</th><th>Card</th><th>Total Collection</th></>:<><th>Date &amp; Time</th><th>Bill Number</th><th>Customer</th><th>Mobile</th><th>Method</th><th>Received</th><th>Staff</th><th>Action</th></>}</tr></thead><tbody>{tab==='yearly'?monthGroups.map(r=><tr key={r.month}><td><button className="btn btn-link btn-sm p-0" onClick={()=>{setStartDate(`${r.month}-01`);setEndDate(`${r.month}-${new Date(Number(r.month.slice(0,4)),Number(r.month.slice(5),0)).getDate()}`);setTab('monthly')}}>{r.month}</button></td><td>{r.count}</td><td>{currency(r.cash)}</td><td>{currency(r.upi)}</td><td>{currency(r.card)}</td><td className="fw-bold">{currency(r.total)}</td></tr>):tab==='monthly'?grouped.map(r=><tr key={r.date}><td><button className="btn btn-link btn-sm p-0" onClick={()=>{setStartDate(r.date);setEndDate(r.date);setTab('daily')}}>{r.date}</button></td><td>{r.count}</td><td>{currency(r.cash)}</td><td>{currency(r.upi)}</td><td>{currency(r.card)}</td><td className="fw-bold">{currency(r.total)}</td></tr>):transactions.map(t=><tr key={t._id}><td><small>{new Date(t.paidAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</small></td><td>{t.saleNumber}</td><td>{t.customerName}</td><td>{t.customerPhone||'—'}</td><td><span className="badge bg-light text-dark">{methodNames[t.method]}</span></td><td className="text-success fw-semibold">{currency(t.amount)}</td><td>{t.staffName}</td><td><button className="btn btn-outline-primary btn-sm" onClick={()=>navigate(`/sales/customer/${t.customerId}`)} disabled={!t.customerId}>Customer</button></td></tr>)}</tbody></table>{transactions.length===0&&<div className="text-center text-muted p-4">No successful payment transactions for this period.</div>}</div>
        </div></div>
      </>}
      {tab==='outstanding' && <div className="row g-3 mb-3">{card('Opening Outstanding','Not reconstructable from legacy records','#64748b','No historical payment allocation ledger exists yet')}{card('New Pending Amount',currency(ledger.newPending),'#e58a16')}{card('Received Against Older Bills',currency(ledger.pendingReceived),'#1976d2')}{card('Current Outstanding',currency(ledger.currentOutstanding),'#dc3545')}{card('Customers with Pending',outstanding?.totalCustomers||0,'#1976d2')}</div>}
      {(tab==='outstanding'||tab==='customers') && <div className="card table-card mb-3"><div className="card-header">Customer Outstanding Balances <span className="float-end">Total: {currency(outstanding?.totalOutstanding)}</span></div><div className="table-responsive"><table className="table table-hover mb-0"><thead><tr><th>Customer ID</th><th>Name</th><th>Mobile</th><th>Total Billed</th><th>Total Paid</th><th>Outstanding</th><th>Pending Bills</th><th>Action</th></tr></thead><tbody>{(outstanding?.customers||[]).map(c=><tr key={c._id}><td>{c.customerCode}</td><td>{c.name}</td><td>{c.phone||'—'}</td><td>{currency(c.totalBilled)}</td><td>{currency(c.totalPaid)}</td><td className="text-danger fw-bold">{currency(c.balanceDue)}</td><td>{c.pendingBills}</td><td><button className="btn btn-outline-primary btn-sm" onClick={()=>navigate(`/sales/customer/${c._id}`)}>View Details</button></td></tr>)}</tbody></table>{!outstanding?.customers?.length&&<div className="text-center p-4 text-muted">No customers have an outstanding balance.</div>}</div></div>}
      {tab==='staff' && <div className="card table-card"><div className="card-header">Staff-wise Sales &amp; Collection</div><div className="table-responsive"><table className="table table-hover mb-0"><thead><tr><th>Staff</th><th>Bills</th><th>Sales</th><th>Cash</th><th>UPI</th><th>Card</th><th>Total Collection</th><th>Pending Created</th></tr></thead><tbody>{staffRows.map(r=><tr key={r.staffId}><td>{r.name}</td><td>{r.bills}</td><td>{currency(r.sales)}</td><td>{currency(r.cash)}</td><td>{currency(r.upi)}</td><td>{currency(r.card)}</td><td className="text-success fw-bold">{currency(r.totalCollection)}</td><td className="text-warning">{currency(r.pendingCreated)}</td></tr>)}</tbody></table>{!staffRows.length&&<div className="text-center p-4 text-muted">No staff collection data available.</div>}</div></div>}
      {tab==='customers' && <div className="card table-card"><div className="card-header">Customer-wise Sales Summary</div><div className="table-responsive"><table className="table table-hover mb-0"><thead><tr><th>Customer ID</th><th>Customer</th><th>Mobile</th><th>Total Bills</th><th>Total Sales</th><th>Total Paid</th><th>Outstanding</th><th>Action</th></tr></thead><tbody>{customerRows.map(c=><tr key={c.customerId||c.customerCode}><td>{c.customerCode}</td><td>{c.customerName}</td><td>{c.mobileNumber||'—'}</td><td>{c.totalBills}</td><td>{currency(c.totalSalesAmount)}</td><td>{currency(c.totalPaidAmount)}</td><td className="text-danger">{currency(c.outstandingBalance)}</td><td><button className="btn btn-outline-primary btn-sm" onClick={()=>navigate(`/sales/customer/${c.customerId}`)} disabled={!c.customerId}>View Details</button></td></tr>)}</tbody></table></div></div>}
    </>}
    <div className="alert alert-info mt-3 small"><strong>Accounting note:</strong> Collections above count actual payment entries by their payment date and method; unpaid bill balances are never counted as collections. The current database stores payments inside each bill but does not allocate a payment that covers a customer's carried-forward balance to specific older invoices. Therefore exact historical opening/closing balances and “pending amount received against old bills” cannot be reconstructed reliably for legacy records. Current outstanding is taken from the existing customer balance field. New payment allocation tracking should be introduced before claiming fully reconciled historical aging.</div>
  </div>;
}
