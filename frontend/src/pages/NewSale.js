import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const STORAGE_KEY = 'smartStore.multiBillDrafts.v1';
const MAX_BILLS = 5;
const blankItem = () => ({ product: '', quantity: '1', unitPrice: 0, subtotal: 0, productName: '', productCode: '', unit: '' });
const makeBill = (overrides = {}) => ({
  id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `bill-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  label: `Bill ${Date.now().toString().slice(-4)}`,
  status: 'active', step: 1, items: [blankItem()], productCodeInput: '', lookupProduct: null, lookupQuantity: '1', customerName: '', customerPhone: '', customerEmail: '', customerAddress: '',
  customerId: '', customerCode: '', previousBalance: 0, customerTotalBilled: 0, customerTotalPaid: 0, amountPaid: '', discount: '0', tax: '0', paymentMethod: 'cash', notes: '',
  ...overrides
});
const money = value => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const NewSale = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isStaff = user?.role === 'staff';
  const storageKey = `${STORAGE_KEY}.${user?.id || user?._id || 'anonymous'}`;
  const [products, setProducts] = useState([]);
  const [bills, setBills] = useState(() => {
    try {
      let raw = localStorage.getItem(storageKey);
      // Preserve pre-update Owner drafts while keeping Staff drafts isolated.
      if (!raw && user?.role === 'owner') {
        raw = localStorage.getItem(STORAGE_KEY);
        if (raw) localStorage.setItem(storageKey, raw);
      }
      const saved = JSON.parse(raw || 'null');
      if (Array.isArray(saved) && saved.length) return saved.slice(0, MAX_BILLS).map(b => ({ ...makeBill(), ...b }));
    } catch (_) { /* ignore stale local draft */ }
    return [makeBill({ label: 'Bill 1' })];
  });
  const [activeId, setActiveId] = useState(() => {
    try {
      let raw = localStorage.getItem(storageKey);
      if (!raw && user?.role === 'owner') { raw = localStorage.getItem(STORAGE_KEY); if (raw) localStorage.setItem(storageKey, raw); }
      const saved = JSON.parse(raw || 'null'); return saved?.[0]?.id || null;
    }
    catch (_) { return null; }
  });
  const [customerMatches, setCustomerMatches] = useState([]);
  const [customerMatchesQuery, setCustomerMatchesQuery] = useState('');
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', email: '', address: '' });
  const [savingNewCustomer, setSavingNewCustomer] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(null);
  const productCodeInputRef = React.useRef(null);

  const activeBill = bills.find(b => b.id === activeId) || bills.find(b => b.status === 'active') || bills[0];
  const activeIdSafe = activeBill?.id;

  useEffect(() => { if (!activeIdSafe && bills.length) setActiveId(bills[0].id); }, [activeIdSafe, bills]);
  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(bills)); }, [bills, storageKey]);
  useEffect(() => {
    (async () => {
      try { const res = await axios.get('/api/products'); setProducts(res.data || []); }
      catch (_) { setError('Products load aagala. Backend server check pannunga.'); }
    })();
  }, []);

  const updateBill = useCallback((id, patchOrFn) => {
    setBills(prev => prev.map(b => b.id === id ? (typeof patchOrFn === 'function' ? patchOrFn(b) : { ...b, ...patchOrFn }) : b));
  }, []);
  const updateField = (field, value) => updateBill(activeIdSafe, b => ({ ...b, [field]: value }));
  const updateItem = (index, field, value) => updateBill(activeIdSafe, b => {
    const items = b.items.map((item, i) => {
      if (i !== index) return item;
      const next = { ...item };
      if (field === 'product') {
        next.product = value;
        const p = products.find(x => x._id === value);
        next.unitPrice = p ? Number(p.price || 0) : 0;
        next.productName = p?.name || '';
        next.productCode = p?.code || '';
        next.unit = p?.unit || ''; 
      } else if (field === 'quantity') {
        next.quantity = value;
      }
      next.subtotal = Number(next.unitPrice || 0) * (Number(next.quantity) || 0);
      return next;
    });
    return { ...b, items };
  });

  const lookupProductCode = useCallback(async (billId, rawCode) => {
    const code = String(rawCode || '').trim();
    if (!/^\d{4,6}$/.test(code)) return;
    try {
      let product;
      try {
        const response = await axios.get(`/api/products/code/${encodeURIComponent(code)}`);
        product = response.data;
      } catch (lookupError) {
        // Fallback to the already-loaded inventory list. This also supports
        // older records where the saved identifier is in productCode/barcode.
        if (lookupError.response?.status !== 404) throw lookupError;
        product = products.find(p =>
          [p.code, p.productCode, p.barcode].some(value => String(value || '').trim() === code)
        );
        if (!product) throw lookupError;
      }
      updateBill(billId, bill => bill.productCodeInput === code
        ? { ...bill, lookupProduct: product }
        : bill);
      if (activeIdSafe === billId && activeBill?.productCodeInput === code) setError('');
    } catch (lookupError) {
      updateBill(billId, bill => bill.productCodeInput === code
        ? { ...bill, lookupProduct: null }
        : bill);
      if (activeIdSafe === billId && activeBill?.productCodeInput === code) {
        if (lookupError.response?.status === 404) setError('Product Not Found. Inventory-la indha code save aagirukka check pannunga.');
        else setError(lookupError.response?.data?.message || 'Product lookup failed. Please try again.');
      }
    }
  }, [updateBill, activeIdSafe, activeBill?.productCodeInput, products]);

  // Debounced exact lookup supports scanner input as well as manual typing.
  useEffect(() => {
    const code = activeBill?.productCodeInput || '';
    if (!/^\d{4,6}$/.test(code)) return undefined;
    const billId = activeBill.id;
    const timer = setTimeout(() => lookupProductCode(billId, code), 300);
    return () => clearTimeout(timer);
  }, [activeBill?.id, activeBill?.productCodeInput, lookupProductCode]);

  const addProductToBill = () => {
    const bill = activeBill;
    const last = bill.items[bill.items.length - 1];
    const scanned = bill.lookupProduct;
    const product = scanned || products.find(p => p._id === last?.product);
    const quantity = Number(scanned ? bill.lookupQuantity : last?.quantity);
    if (!product) { setError('Enter a valid Product Code or select a product from Inventory.'); return; }
    const discreteUnit = product.unitType === 'Quantity' || !['Weight', 'Volume'].includes(product.unitType);
    if (!Number.isFinite(quantity) || quantity <= 0 || (discreteUnit && !Number.isInteger(quantity))) {
      setError(discreteUnit ? 'Quantity must be a whole number greater than zero.' : 'Enter a valid quantity greater than zero.');
      return;
    }
    if (Number(product.stock || 0) <= 0) { setError(`${product.name} is out of stock.`); return; }
    const matchingRows = bill.items.filter(i => i.product === product._id);
    const existingQuantity = matchingRows.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
    if (existingQuantity + quantity > Number(product.stock || 0)) {
      setError(`Available stock for ${product.name} is ${product.stock} ${product.unit || ''}.`);
      return;
    }
    updateBill(bill.id, current => {
      let items;
      const rows = current.items.filter(i => i.product === product._id);
      const mergedQuantity = rows.reduce((sum, row) => sum + Number(row.quantity || 0), 0) + quantity;
      const otherItems = current.items.filter(i => i.product && i.product !== product._id);
      const mergedRow = {
        ...(rows[0] || {}), product: product._id, productName: product.name,
        productCode: product.code || product.productCode || product.barcode || '', unit: product.unit || product.unitType || '',
        quantity: String(mergedQuantity), unitPrice: Number(product.price || 0),
        subtotal: Number(product.price || 0) * mergedQuantity
      };
      items = [...otherItems, mergedRow, blankItem()];
      return { ...current, items, productCodeInput: '', lookupProduct: null, lookupQuantity: '1' };
    });
    setError('');
    if (productCodeInputRef.current) productCodeInputRef.current.focus();
  };

  const calculations = useMemo(() => {
    const b = activeBill || makeBill();
    const subtotal = b.items.reduce((s, i) => s + Number(i.subtotal || 0), 0);
    // Discount and tax inputs are intentionally removed from POS billing.
    const discount = 0;
    const tax = 0;
    const total = subtotal;
    const payable = total + Number(b.previousBalance || 0);
    const paid = b.amountPaid === '' ? payable : Math.max(0, Number(b.amountPaid) || 0);
    return { subtotal, discount, tax, total, payable, paid, balance: Math.max(0, payable - paid), itemCount: b.items.filter(i => i.product).length, quantity: b.items.filter(i => i.product).reduce((s, i) => s + (Number(i.quantity) || 0), 0) };
  }, [activeBill]);

  // Search suggestions are shown only after the cashier types at least 2
  // characters in the name/mobile fields. Ignore stale responses so an old
  // result cannot reappear after the search box has been cleared.
  useEffect(() => {
    if (!activeBill) return undefined;
    const query = activeBill.customerPhone.trim().length >= 2
      ? activeBill.customerPhone.trim()
      : activeBill.customerName.trim();
    if (query.length < 2 || activeBill.customerId) {
      setCustomerMatches([]);
      setCustomerMatchesQuery('');
      return undefined;
    }
    let cancelled = false;
    setCustomerMatches([]);
    setCustomerMatchesQuery(query);
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get(`/api/customers/search?q=${encodeURIComponent(query)}`);
        if (!cancelled) {
          setCustomerMatches(res.data || []);
          setCustomerMatchesQuery(query);
        }
      } catch (_) {
        if (!cancelled) {
          setCustomerMatches([]);
          setCustomerMatchesQuery(query);
        }
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeBill?.customerName, activeBill?.customerPhone, activeBill?.customerId, activeIdSafe]);

  const chooseCustomer = customer => {
    updateBill(activeIdSafe, b => ({ ...b, customerId: customer._id, customerCode: customer.customerCode || '', customerName: customer.name || '', customerPhone: customer.phone || '', customerEmail: customer.email || '', customerAddress: customer.address || '', previousBalance: Number(customer.balanceDue || 0), customerTotalBilled: Number(customer.totalBilled || 0), customerTotalPaid: Number(customer.totalPaid || 0), amountPaid: '' }));
    setCustomerMatches([]);
    setCustomerMatchesQuery('');
  };

  const registerOrLoadCustomer = async () => {
    const name = activeBill?.customerName?.trim();
    const phone = activeBill?.customerPhone?.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!name || !/^\d{10}$/.test(phone) || activeBill.customerId) return;
    try {
      const response = await axios.post('/api/customers/register', {
        name, phone,
        email: activeBill.customerEmail,
        address: activeBill.customerAddress
      });
      chooseCustomer(response.data.customer);
    } catch (registrationError) {
      setError(registrationError.response?.data?.message || 'Customer details save panna mudiyala.');
    }
  };

  const saveNewCustomerFromModal = async event => {
    event.preventDefault();
    const name = newCustomer.name.trim();
    const phone = newCustomer.phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!name || !/^\d{10}$/.test(phone)) return;
    setSavingNewCustomer(true);
    setError('');
    try {
      const response = await axios.post('/api/customers/register', {
        name, phone, email: newCustomer.email.trim(), address: newCustomer.address.trim()
      });
      chooseCustomer(response.data.customer);
      setShowNewCustomerModal(false);
      setNewCustomer({ name: '', phone: '', email: '', address: '' });
    } catch (registrationError) {
      setError(registrationError.response?.data?.message || 'Customer details save panna mudiyala.');
    } finally {
      setSavingNewCustomer(false);
    }
  };

  const addNewBill = () => {
    if (bills.length >= MAX_BILLS) return;
    const next = makeBill({ label: `Bill ${bills.length + 1}` });
    setBills(prev => [...prev, next]); setActiveId(next.id); setError(''); setSuccess(null);
  };
  const copyBill = () => {
    if (!activeBill || bills.length >= MAX_BILLS) return;
    const { id: _oldId, ...copyData } = activeBill;
    const clone = makeBill({ ...copyData, label: `Copy of ${activeBill.label}`, status: 'active', step: 1, items: activeBill.items.map(i => ({ ...i })) });
    setBills(prev => [...prev, clone]); setActiveId(clone.id); setError('');
  };
  const closeBill = id => {
    const bill = bills.find(b => b.id === id);
    if (!bill) return;
    const hasData = bill.items.some(i => i.product) || bill.customerName;
    if (hasData && !window.confirm(`${bill.label} has entered data. Close and discard this bill?`)) return;
    const remaining = bills.filter(b => b.id !== id);
    if (!remaining.length) remaining.push(makeBill({ label: 'Bill 1' }));
    setBills(remaining); if (activeId === id) setActiveId(remaining[0].id); setError('');
  };
  const clearBill = () => {
    if (!window.confirm('Clear all products and customer details in this bill?')) return;
    updateBill(activeIdSafe, b => ({ ...makeBill({ id: b.id, label: b.label }), status: b.status })); setError('');
  };
  const holdBill = () => { updateField('status', 'held'); const next = bills.find(b => b.id !== activeIdSafe && b.status === 'active'); if (next) setActiveId(next.id); else if (bills.length < MAX_BILLS) addNewBill(); else setError('Bill hold panniyachu. Resume panna Held tab select pannunga.'); };
  const resumeBill = id => { updateBill(id, { status: 'active' }); setActiveId(id); setError(''); };

  const validate = () => {
    if (!activeBill || !activeBill.items.some(i => i.product)) { setError('At least one product select pannunga.'); return false; }
    const totals = {};
    for (const item of activeBill.items) {
      if (!item.product) continue;
      const product = products.find(x => x._id === item.product);
      const qty = Number(item.quantity);
      const discreteUnit = !['Weight', 'Volume'].includes(product?.unitType);
      if (item.quantity === '' || !Number.isFinite(qty) || qty <= 0 || (discreteUnit && !Number.isInteger(qty))) {
        setError(discreteUnit ? 'Quantity must be a whole number.' : 'Enter a valid quantity greater than zero.');
        return false;
      }
      totals[item.product] = (totals[item.product] || 0) + qty;
    }
    for (const [id, qty] of Object.entries(totals)) {
      const p = products.find(x => x._id === id);
      if (!p) { setError('Selected product kidaikkala. Refresh pannunga.'); return false; }
      if (qty > Number(p.stock || 0)) { setError(`${p.name}: available stock ${p.stock} only.`); return false; }
    }
    if (activeBill.amountPaid !== '' && (!Number.isFinite(Number(activeBill.amountPaid)) || Number(activeBill.amountPaid) < 0 || Number(activeBill.amountPaid) > calculations.payable)) { setError('Amount paid must be between ₹0 and the total payable amount.'); return false; }
    setError(''); return true;
  };

  const completeBill = async () => {
    if (!validate()) { updateField('step', 1); return; }
    setLoading(true); setError('');
    try {
      const b = activeBill;
      const payload = {
        requestId: b.id,
        customerName: b.customerName || 'Walk-in Customer', customerId: b.customerId, customerPhone: b.customerPhone,
        customerEmail: b.customerEmail, customerAddress: b.customerAddress,
        amountPaid: b.amountPaid === '' ? calculations.payable : Number(b.amountPaid),
        items: b.items.filter(i => i.product).map(i => ({ product: i.product, quantity: Number(i.quantity) })),
        discount: 0, tax: 0, paymentMethod: b.paymentMethod, notes: b.notes
      };
      const res = await axios.post('/api/sales', payload);
      setSuccess(res.data);
      setBills(prev => prev.filter(x => x.id !== activeIdSafe));
      setActiveId(bills.find(x => x.id !== activeIdSafe && x.status === 'active')?.id || bills.find(x => x.id !== activeIdSafe)?.id || null);
      const stockRes = await axios.get('/api/products'); setProducts(stockRes.data || []);
    } catch (err) { setError(err.response?.data?.message || 'Bill save aagala. Try again.'); }
    finally { setSavingNewCustomer(false); }
  };

  const shareInvoice = async () => {
    const message = [
      `Invoice: ${success.saleNumber || ''}`,
      `Customer: ${success.customerName || 'Walk-in Customer'}`,
      `Customer ID: ${success.customerCode || 'Walk-in'}`,
      `Total: ${money(success.totalAmount)}`,
      `Paid: ${money(success.amountPaid)}`,
      `Balance Due: ${money(success.balanceDue)}`,
      '', 'Thank you for your business!'
    ].join('\n');

    // Use the phone/browser share chooser: select WhatsApp, then select a contact/group.
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Invoice ${success.saleNumber || ''}`, text: message });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    // Fallback for desktop browsers without the native share chooser.
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  if (success) return <div className="container-fluid py-4"><div className="card mx-auto text-center p-4" style={{ maxWidth: 680, borderRadius: 18 }}><div style={{ fontSize: 52 }}>✅</div><h3 className="text-success">Bill Saved Successfully!</h3><p className="text-muted">Invoice {success.saleNumber}</p><div className="alert alert-success text-start"><div><b>Customer:</b> {success.customerName}</div><div><b>Customer ID:</b> {success.customerCode || 'Walk-in'}</div><div><b>Total:</b> {money(success.totalAmount)}</div><div><b>Paid:</b> {money(success.amountPaid)}</div><div><b>Balance Due:</b> {money(success.balanceDue)}</div></div><div className="d-flex flex-wrap gap-2 justify-content-center"><button className="btn btn-success" onClick={shareInvoice}>Share</button><button className="btn btn-primary" onClick={() => { setSuccess(null); if (!bills.length) addNewBill(); }}>+ Continue Billing</button>{!isStaff && <button className="btn btn-outline-primary" onClick={() => navigate('/sales')}>View Bill History</button>}</div></div></div>;
  if (!activeBill) return <div className="alert alert-info">No active bill. Click New Bill.</div>;
  const heldBills = bills.filter(b => b.status === 'held');
  const activeBills = bills.filter(b => b.status === 'active');
  const customerCard = <section className="pos-customer-panel">
    <div className="pos-customer-heading">
      <h3><span>👥</span> Customer Details</h3>
      <button type="button" className="pos-new-customer-btn" onClick={() => { setNewCustomer({ name: activeBill.customerName || '', phone: activeBill.customerPhone || '', email: activeBill.customerEmail || '', address: activeBill.customerAddress || '' }); setShowNewCustomerModal(true); }}>＋ New Customer</button>
    </div>
    <div className="pos-customer-body">
      <div className="pos-customer-search">
        <label className="form-label">Search Customer (Name, Mobile or ID)</label>
        <div className="pos-customer-search-row">
          <div className="pos-customer-search-input">
            <span>⌕</span>
            <input className="form-control" value={activeBill.customerId ? `${activeBill.customerName} · ${activeBill.customerCode}` : activeBill.customerName}
              onChange={e => updateBill(activeIdSafe, b => ({ ...b, customerName: e.target.value, customerPhone: '', customerId: '', customerCode: '', previousBalance: 0, customerTotalBilled: 0, customerTotalPaid: 0 }))}
              placeholder="Search or enter customer name" />
          </div>
          <button type="button" className="pos-customer-search-btn" title="Focus customer search" onClick={() => document.querySelector('.pos-customer-search-input input')?.focus()}>♙</button>
        </div>
        {customerMatchesQuery.length >= 2 && customerMatchesQuery === (activeBill.customerPhone.trim().length >= 2 ? activeBill.customerPhone.trim() : activeBill.customerName.trim()) && !activeBill.customerId && customerMatches.length > 0 && <div className="list-group pos-customer-matches">{customerMatches.map(c =>
          <button type="button" key={c._id} className="list-group-item list-group-item-action text-start" onClick={() => chooseCustomer(c)}>
            <b>{c.name}</b><small className="d-block">{c.phone} · {c.customerCode} · Outstanding {money(c.balanceDue)}</small>
          </button>
        )}</div>}
      </div>
      <div className="pos-customer-fields">
        <div>
          <label className="form-label">Customer Name <span>*</span></label>
          <div className="pos-customer-input-wrap"><span>♙</span><input className="form-control" value={activeBill.customerName} onChange={e => updateField('customerName', e.target.value)} placeholder="Customer name" /></div>
        </div>
        <div>
          <label className="form-label">Mobile Number <span>*</span></label>
          <div className="pos-customer-input-wrap"><span>♧</span><input className="form-control" value={activeBill.customerPhone} onChange={e => updateBill(activeIdSafe, b => ({ ...b, customerPhone: e.target.value, customerId: '', customerCode: '', previousBalance: 0, customerTotalBilled: 0, customerTotalPaid: 0 }))} placeholder="10-digit mobile number" inputMode="numeric" maxLength={10} /></div>
        </div>
      </div>
      <div className="pos-customer-actions">
        <button className="pos-save-customer-btn" disabled={!activeBill.customerName.trim() || !/^\d{10}$/.test(activeBill.customerPhone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''))} onClick={registerOrLoadCustomer}>
          <span>▣</span> {activeBill.customerId ? 'Customer Saved' : 'Save / Load Customer'}
        </button>
        {activeBill.customerCode && <span className="text-success fw-semibold">Customer ID: {activeBill.customerCode}</span>}
        <span className="pos-walkin-note">Walk-in: leave customer details blank.</span>
      </div>
      {activeBill.customerId && <div className="row g-2 mt-2">
        <div className="col-md-4"><div className="bg-light rounded p-2"><small className="text-muted">Previous Outstanding</small><div className="fw-bold text-danger">{money(activeBill.previousBalance)}</div></div></div>
        <div className="col-md-4"><div className="bg-light rounded p-2"><small className="text-muted">Customer Total Purchase</small><div className="fw-bold">{money(activeBill.customerTotalBilled)}</div></div></div>
        <div className="col-md-4"><div className="bg-light rounded p-2"><small className="text-muted">Total Amount Paid</small><div className="fw-bold text-success">{money(activeBill.customerTotalPaid)}</div></div></div>
      </div>}
    </div>
  </section>;
  const selectedDraft = activeBill.items[activeBill.items.length - 1] || blankItem();
  const displayProduct = activeBill.lookupProduct || products.find(p => p._id === selectedDraft.product) || null;
  const isCodeLookup = Boolean(activeBill.lookupProduct);
  const rowStock = item => Number(products.find(p => p._id === item.product)?.stock || 0);
  const adjustLookupQuantity = delta => updateField('lookupQuantity', String(Math.max(1, (Number(activeBill.lookupQuantity) || 1) + delta)));
  return <div className="container-fluid pb-4 multi-pos pos-redesign">
    <div className="pos-heading">
      <div className="pos-title-wrap"><div className="pos-title-icon">🛒</div><div><h2>POS Billing</h2><p>Independent bills · Inventory-aware billing</p></div></div>
      <div className="pos-toolbar">
        <button className="btn btn-primary" onClick={addNewBill} disabled={bills.length >= MAX_BILLS}>＋ New Bill ({bills.length}/{MAX_BILLS})</button>
        <button className="btn btn-outline-primary" onClick={copyBill} disabled={bills.length >= MAX_BILLS}>▧ Copy Bill</button>
        <button className="btn btn-outline-secondary" onClick={clearBill}>▤ Clear Bill</button>
        <button className="btn btn-outline-danger" onClick={() => closeBill(activeIdSafe)}>× Cancel Bill</button>
      </div>
    </div>

    <div className="pos-bill-tabs">
      <strong>Bills:</strong>
      {activeBills.map((b, i) => <button key={b.id} className={`pos-tab ${b.id === activeIdSafe ? 'active' : ''}`} onClick={() => { setActiveId(b.id); setError(''); }}>{b.label || `Bill ${i + 1}`}</button>)}
      {heldBills.map(b => <button key={b.id} className="pos-tab held" onClick={() => resumeBill(b.id)}>Resume {b.label}</button>)}
      <small>Up to 5 independent bills</small>
      <button className="btn btn-outline-warning pos-hold" onClick={holdBill}>Ⅱ Hold Bill</button>
      {activeBill.status === 'held' && <button className="btn btn-warning" onClick={() => resumeBill(activeIdSafe)}>Resume Bill</button>}
    </div>

    {error && <div className="alert alert-danger py-2 pos-error">{error}</div>}

    {activeBill.step === 1 && <>
      <section className="pos-panel pos-product-panel">
        <div className="pos-panel-heading"><span>📦</span><h3>Add Product to Bill</h3></div>
        <div className="pos-entry-grid">
          <div className="pos-code-field">
            <label className="form-label">▥ Product Code (4–6 digits)</label>
            <div className="pos-code-control">
              <input ref={productCodeInputRef} id="pos-product-code" className="form-control" value={activeBill.productCodeInput || ''}
                onChange={e => updateBill(activeIdSafe, b => ({ ...b, productCodeInput: e.target.value.replace(/\D/g, '').slice(0, 6), lookupProduct: null }))}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); lookupProductCode(activeIdSafe, activeBill.productCodeInput); } }}
                placeholder="Type or scan product code and press Enter" inputMode="numeric" autoComplete="off" maxLength={6} />
              <button type="button" className="pos-scan-btn" title="Focus barcode input" onClick={() => productCodeInputRef.current?.focus()}>▣</button>
            </div>
            <small>USB barcode scanners are supported as keyboard input.</small>
          </div>
          <div className="pos-or-divider">OR</div>
          <div className="pos-inventory-field">
            <label className="form-label">▰ Select Product from Inventory</label>
            <select id="pos-product" className="form-select" value={selectedDraft.product || ''} onChange={e => { updateBill(activeIdSafe, b => ({ ...b, productCodeInput: '', lookupProduct: null })); updateItem(activeBill.items.length - 1, 'product', e.target.value); }}>
              <option value="">Select product</option>{products.map(p => <option key={p._id} value={p._id}>{p.name} · {money(p.price)} · Stock {p.stock}</option>)}
            </select>
          </div>
        </div>

        {displayProduct ? <div className="pos-product-preview">
          <div className="pos-product-identity"><div className="pos-product-thumb">📦</div><div><b>{displayProduct.name}</b><small>Code: {displayProduct.code || displayProduct.productCode || displayProduct.barcode || '—'} <span>|</span> Unit: {displayProduct.unit || displayProduct.unitType || '—'}</small></div></div>
          <div className="pos-preview-stat"><small>Selling Price</small><b className="text-success">{money(displayProduct.price)}</b></div>
          <div className="pos-preview-stat"><small>Available Stock</small><b><span className="pos-stock-pill">{displayProduct.stock}</span></b></div>
          <div className="pos-qty-picker"><small>Quantity</small><div><button type="button" onClick={() => isCodeLookup ? adjustLookupQuantity(-1) : updateItem(activeBill.items.length - 1, 'quantity', String(Math.max(1, (Number(selectedDraft.quantity) || 1) - 1)))}>−</button><b>{isCodeLookup ? (activeBill.lookupQuantity || 1) : (selectedDraft.quantity || 1)}</b><button type="button" onClick={() => isCodeLookup ? adjustLookupQuantity(1) : updateItem(activeBill.items.length - 1, 'quantity', String((Number(selectedDraft.quantity) || 1) + 1))}>＋</button></div></div>
          <button type="button" className="btn btn-success pos-add-btn" onClick={addProductToBill} disabled={Number(displayProduct.stock) <= 0}>🛒 Add Selected</button>
        </div> : <div className="pos-lookup-hint">{(activeBill.productCodeInput || '').length >= 4 ? 'Searching inventory…' : 'Product details will appear after code lookup.'}</div>}

        </section>

      <section className="pos-panel pos-added-panel">
        <div className="pos-panel-heading"><span>🛒</span><h3>Added Products</h3></div>
        <div className="table-responsive"><table className="table pos-products-table align-middle mb-0"><thead><tr><th>#</th><th>Product</th><th>Quantity</th><th>Unit Price</th><th>Subtotal</th><th>Stock</th><th>Actions</th></tr></thead><tbody>
          {activeBill.items.filter(i => i.product).map((item, n) => { const idx = activeBill.items.indexOf(item); const stock = rowStock(item); return <tr key={`${activeIdSafe}-${idx}`}><td>{n + 1}</td><td><b>{item.productName}</b><small className="d-block">Code: {item.productCode || '—'} <span>|</span> {item.unit || ''}</small></td><td><input type="number" min="0.001" step={['Weight', 'Volume'].includes(products.find(p => p._id === item.product)?.unitType) ? '0.001' : '1'} max={stock || undefined} className="form-control form-control-sm pos-row-quantity"  value={item.quantity} onChange={e => updateItem(idx, 'quantity', e.target.value)} /></td><td>{money(item.unitPrice)}</td><td className="fw-bold">{money(item.subtotal)}</td><td><span className={`pos-stock-pill ${stock <= 0 ? 'empty' : ''}`}>{stock} {stock > 0 ? 'In Stock' : 'Out'}</span></td><td><button className="btn btn-sm btn-outline-danger" onClick={() => updateField('items', activeBill.items.filter((_, i) => i !== idx))}>▤ Remove</button></td></tr>; })}
          {!activeBill.items.some(i => i.product) && <tr><td colSpan="7" className="text-center text-muted py-4">No products added yet.</td></tr>}
        </tbody></table></div>
      </section>

      <div className="pos-summary-grid">
        <div className="pos-summary-card blue"><span>▢</span><div><small>Total Items</small><b>{calculations.itemCount}</b></div></div>
        <div className="pos-summary-card purple"><span>▰</span><div><small>Total Quantity</small><b>{calculations.quantity}</b></div></div>
        <div className="pos-summary-card amber"><span>▦</span><div><small>Subtotal</small><b>{money(calculations.subtotal)}</b></div></div>
        <div className="pos-summary-card green"><span>₹</span><div><small>Grand Total</small><b>{money(calculations.total)}</b></div></div>
      </div>
      <div className="pos-next-row"><button className="btn btn-primary pos-next-btn" onClick={() => { if (validate()) updateField('step', 2); }}>Next: Customer & Review Order →</button></div>
    </>}
    {activeBill.step === 2 && <>
      {customerCard}
      <section className="pos-review-panel">
        <div className="pos-review-heading"><span>🛒</span><h3>Step 2 - Review Order — {activeBill.label}</h3></div>
        <div className="pos-review-body">
          <div className="pos-review-customer-row">
            <div className="pos-review-customer">
              <div className="pos-review-avatar">♟</div>
              <div>
                <b>Customer: {activeBill.customerName || 'Walk-in Customer'}</b>
                <strong>Mobile: {activeBill.customerPhone || '—'}</strong>
                <strong>Customer ID: {activeBill.customerCode || 'Walk-in / Not registered'}</strong>
              </div>
            </div>
            <div className="pos-review-outstanding">
              <span>▤</span>
              <div><small>Previous Outstanding</small><b>{money(activeBill.previousBalance)}</b></div>
            </div>
          </div>
          <div className="table-responsive pos-review-table-wrap">
            <table className="table pos-review-table align-middle mb-0">
              <thead><tr><th>#</th><th>Product</th><th>Quantity</th><th>Unit Price</th><th>Subtotal</th></tr></thead>
              <tbody>{activeBill.items.filter(i => i.product).map((i, n) =>
                <tr key={`${activeIdSafe}-review-${n}`}>
                  <td>{n + 1}</td>
                  <td><b>{i.productName}</b><small className="d-block">Code: {i.productCode || '—'} | Unit: {i.unit || '—'}</small></td>
                  <td>{i.quantity}</td><td>{money(i.unitPrice)}</td><td className="fw-bold">{money(i.subtotal)}</td>
                </tr>
              )}</tbody>
            </table>
          </div>
          <div className="pos-review-total-box">
            <div><span>Subtotal</span><b>{money(calculations.subtotal)}</b></div>
            <div className="grand"><strong>Grand Total</strong><b>{money(calculations.total)}</b></div>
          </div>
          <div className="pos-review-actions">
            <button className="pos-review-back" onClick={() => updateField('step', 1)}>← Back: Add Products</button>
            <button className="pos-review-next" onClick={() => updateField('step', 3)}>Next: Payment →</button>
          </div>
        </div>
      </section>
    </>}
    {activeBill.step === 3 && <>
      <div className="pos-payment-customer-strip">
        <div className="pos-payment-customer-label"><span>♟</span><b>Customer Details</b></div>
        <div className="pos-payment-customer-info"><span className="pos-payment-avatar">♟</span><div><strong>{activeBill.customerName || 'Walk-in Customer'}</strong><small>{activeBill.customerCode ? `${activeBill.customerCode} · ${activeBill.customerPhone || '—'}` : 'No permanent customer account'}</small></div></div>
        <div className="pos-payment-previous"><span>▣</span><div><small>Previous Outstanding Balance</small><b>{money(activeBill.previousBalance)}</b></div></div>
      </div>

      <div className="pos-payment-layout">
        <section className="pos-payment-entry card">
          <div className="pos-payment-section-title"><span>▣</span><strong>Step 3 - Payment Details</strong></div>
          <div className="pos-payment-entry-body">
            <div className="pos-payment-fields">
              <div>
                <label className="form-label">Payment Method <em>*</em></label>
                <div className="pos-payment-input-wrap"><span>▣</span><select className="form-select" value={activeBill.paymentMethod} onChange={e => updateField('paymentMethod', e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank Transfer</option><option value="card">Card</option><option value="other">Other</option></select></div>
              </div>
              <div>
                <label className="form-label">Amount Paid (₹) <em>*</em></label>
                <div className="pos-payment-input-wrap"><span>₹</span><input type="number" min="0" max={calculations.payable} step="0.01" className="form-control" value={activeBill.amountPaid} placeholder={calculations.payable.toFixed(2)} onChange={e => updateField('amountPaid', e.target.value)} /></div>
                <small className="pos-payment-hint">Leave blank to record full payment.</small>
              </div>
            </div>
            <div className="pos-payment-notes">
              <label className="form-label">Notes</label>
              <div className="pos-payment-input-wrap pos-payment-textarea"><span>▤</span><textarea className="form-control" rows="4" value={activeBill.notes} onChange={e => updateField('notes', e.target.value)} placeholder="Add a note (optional)..." /></div>
            </div>
          </div>
        </section>

        <section className="pos-payment-summary card">
          <div className="pos-payment-summary-heading"><span>▤</span><strong>Bill Summary</strong></div>
          <div className="pos-payment-summary-body">
            <div className="pos-payment-summary-row"><span>◴ &nbsp; Previous Balance</span><b>{money(activeBill.previousBalance)}</b></div>
            <div className="pos-payment-summary-row"><span>🛒 &nbsp; Current Bill Amount</span><b>{money(calculations.total)}</b></div>
            <div className="pos-payment-summary-row pos-payment-payable"><span>▰ &nbsp; Total Payable</span><b>{money(calculations.payable)}</b></div>
            <div className="pos-payment-summary-row paid"><span>▣ &nbsp; Amount Paid</span><b>{money(calculations.paid)}</b></div>
            <div className="pos-payment-summary-row remaining"><span>◷ &nbsp; Remaining Balance</span><b>{money(calculations.balance)}</b></div>
            <div className="pos-payment-status"><span>♧ &nbsp; Payment Status</span><b className={calculations.balance === 0 ? 'is-paid' : (calculations.paid > 0 ? 'is-partial' : 'is-unpaid')}>{calculations.balance === 0 ? '✓ Paid' : (calculations.paid > 0 ? '◷ Partial' : '! Unpaid')}</b></div>
          </div>
        </section>
      </div>

      <div className="pos-payment-actions">
        <button className="pos-payment-back" onClick={() => updateField('step', 2)}>← &nbsp; Back: Review Order</button>
        <button className="pos-payment-complete" disabled={loading} onClick={completeBill}>{loading ? 'Saving…' : '✓ &nbsp; Complete Bill'}</button>
      </div>
    </>}
    {showNewCustomerModal && <div className="pos-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !savingNewCustomer) setShowNewCustomerModal(false); }}>
      <section className="pos-new-customer-modal" role="dialog" aria-modal="true" aria-labelledby="pos-new-customer-title">
        <div className="pos-new-customer-modal-head">
          <div><h3 id="pos-new-customer-title">＋ Add New Customer</h3><p>Customer details enter panni current bill-ku add pannunga.</p></div>
          <button type="button" className="pos-modal-close" aria-label="Close" disabled={savingNewCustomer} onClick={() => setShowNewCustomerModal(false)}>×</button>
        </div>
        <form onSubmit={saveNewCustomerFromModal}>
          <div className="pos-new-customer-modal-body">
            <label className="form-label">Customer Name <span className="text-danger">*</span></label>
            <input autoFocus className="form-control mb-3" value={newCustomer.name} onChange={e => setNewCustomer(v => ({ ...v, name: e.target.value }))} placeholder="Enter customer name" required />
            <label className="form-label">Mobile Number <span className="text-danger">*</span></label>
            <input className="form-control mb-3" value={newCustomer.phone} onChange={e => setNewCustomer(v => ({ ...v, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))} placeholder="10-digit mobile number" inputMode="numeric" maxLength={10} required pattern="[0-9]{10}" title="Enter a valid 10-digit mobile number" />
            <label className="form-label">Email (Optional)</label>
            <input type="email" className="form-control mb-3" value={newCustomer.email} onChange={e => setNewCustomer(v => ({ ...v, email: e.target.value }))} placeholder="Email address" />
            <label className="form-label">Address (Optional)</label>
            <textarea className="form-control" rows="2" value={newCustomer.address} onChange={e => setNewCustomer(v => ({ ...v, address: e.target.value }))} placeholder="Customer address" />
          </div>
          <div className="pos-new-customer-modal-footer">
            <button type="button" className="btn btn-light border" disabled={savingNewCustomer} onClick={() => setShowNewCustomerModal(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={savingNewCustomer || !newCustomer.name.trim() || !/^\d{10}$/.test(newCustomer.phone)}>{savingNewCustomer ? 'Saving...' : 'Save Customer & Add to Bill'}</button>
          </div>
        </form>
      </section>
    </div>}
    <style>{`
      .pos-modal-backdrop{position:fixed;inset:0;z-index:2000;background:rgba(12,23,45,.55);display:flex;align-items:center;justify-content:center;padding:18px}
      .pos-new-customer-modal{width:min(100%,520px);max-height:calc(100vh - 36px);overflow:auto;background:#fff;border-radius:16px;box-shadow:0 22px 70px rgba(0,0,0,.28);animation:posModalIn .16s ease-out}
      .pos-new-customer-modal-head{display:flex;justify-content:space-between;align-items:flex-start;padding:20px 22px 14px;border-bottom:1px solid #e9edf4}
      .pos-new-customer-modal-head h3{margin:0;color:#142342;font-size:20px;font-weight:800}.pos-new-customer-modal-head p{margin:5px 0 0;color:#68758a;font-size:13px}
      .pos-modal-close{border:0;background:#f1f4f9;color:#536176;border-radius:8px;width:34px;height:34px;font-size:24px;line-height:1}
      .pos-new-customer-modal-body{padding:18px 22px}.pos-new-customer-modal-body .form-label{font-size:13px;font-weight:700;color:#263550;margin-bottom:6px}.pos-new-customer-modal-body .form-control{min-height:42px;border-color:#d5dce8;border-radius:8px}
      .pos-new-customer-modal-footer{display:flex;justify-content:flex-end;gap:10px;padding:14px 22px 20px;border-top:1px solid #e9edf4}.pos-new-customer-modal-footer .btn{border-radius:9px;padding:9px 15px;font-weight:700}
      @keyframes posModalIn{from{opacity:0;transform:translateY(8px) scale(.99)}to{opacity:1;transform:translateY(0) scale(1)}}
      @media(max-width:520px){.pos-modal-backdrop{padding:10px}.pos-new-customer-modal-head,.pos-new-customer-modal-body{padding-left:16px;padding-right:16px}.pos-new-customer-modal-footer{padding-left:16px;padding-right:16px;flex-wrap:wrap}.pos-new-customer-modal-footer .btn{flex:1}}
      .pos-redesign{color:#172033;padding:8px 2px 28px}.pos-redesign .btn{border-radius:10px;font-weight:600;padding:9px 14px}.pos-redesign .btn-primary{background:#0861ed;border-color:#0861ed}.pos-redesign .form-control,.pos-redesign .form-select{min-height:42px;border-radius:9px;border-color:#dce3ee}.pos-heading{display:flex;justify-content:space-between;align-items:center;gap:18px;margin:4px 0 18px}.pos-title-wrap{display:flex;align-items:center;gap:15px}.pos-title-icon{width:58px;height:58px;border-radius:16px;background:#0861ed;color:#fff;display:grid;place-items:center;font-size:28px;box-shadow:0 8px 18px #0861ed30}.pos-title-wrap h2{font-size:29px;font-weight:800;margin:0;color:#101a31}.pos-title-wrap p{margin:2px 0 0;color:#627087;font-size:14px}.pos-toolbar{display:flex;gap:9px;flex-wrap:wrap;justify-content:flex-end}.pos-bill-tabs{display:flex;align-items:center;gap:10px;background:#fff;border-radius:14px;padding:12px 16px;margin-bottom:14px;box-shadow:0 4px 14px #1a2b4b0d}.pos-bill-tabs>strong{margin-right:3px}.pos-bill-tabs>small{margin-left:auto;color:#6b7588}.pos-tab{border:0;border-radius:9px;padding:8px 15px;background:#edf3ff;color:#1859c8;font-weight:700}.pos-tab.active{background:#0861ed;color:#fff}.pos-tab.held{background:#fff5df;color:#996400}.pos-hold{white-space:nowrap}.pos-error{border-radius:10px}.pos-stepper{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;padding:10px;background:#fff;border-radius:15px;margin-bottom:15px;box-shadow:0 4px 14px #1a2b4b0d}.pos-step{border:0;border-radius:12px;min-height:64px;padding:10px 15px;display:flex;align-items:center;gap:12px;text-align:left;background:#f1f4fa;color:#263249;position:relative}.pos-step.active{background:#e4efff;color:#064ed0}.pos-step.done{background:#eaf8f0;color:#187344}.pos-step-number{height:40px;width:40px;min-width:40px;border-radius:50%;display:grid;place-items:center;background:#9aa5b4;color:#fff;font-weight:800;font-size:17px}.pos-step.active .pos-step-number{background:#0861ed}.pos-step.done .pos-step-number{background:#17985a}.pos-step-copy{display:flex;flex-direction:column;gap:2px}.pos-step-copy b{font-size:15px}.pos-step-copy small{font-size:12px;color:#647086}.pos-panel{background:#fff;border-radius:15px;margin-bottom:15px;box-shadow:0 4px 15px #1a2b4b10;overflow:hidden}.pos-panel-heading{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid #e9edf4}.pos-panel-heading>span{font-size:20px}.pos-panel-heading h3{font-size:19px;font-weight:800;margin:0;color:#111c33}.pos-entry-grid{display:grid;grid-template-columns:minmax(250px,1fr) 42px minmax(250px,1fr);gap:16px;align-items:end;padding:14px 20px 8px}.pos-entry-grid .form-label{font-weight:700;color:#29364c;margin-bottom:7px}.pos-code-control{display:flex;gap:9px}.pos-code-control .form-control{border:2px solid #1767ee;min-height:43px}.pos-scan-btn{width:44px;border:1px solid #b7c9e8;background:#fff;color:#075de5;border-radius:9px;font-size:20px}.pos-code-field>small{color:#788397}.pos-or-divider{align-self:center;text-align:center;color:#6f7b8d;font-weight:700;padding-top:18px}.pos-lookup-hint{padding:0 20px 12px 22px;color:#738096;font-size:13px}.pos-product-preview{margin:8px 20px 14px;padding:12px 14px;border-radius:12px;background:#eaf2ff;display:grid;grid-template-columns:minmax(190px,1.5fr) minmax(110px,.7fr) minmax(110px,.7fr) minmax(130px,.8fr) minmax(150px,.9fr);gap:12px;align-items:center}.pos-product-identity{display:flex;align-items:center;gap:12px;min-width:0}.pos-product-thumb{width:52px;height:52px;display:grid;place-items:center;background:#fff;border-radius:11px;font-size:25px}.pos-product-identity b{display:block;font-size:17px}.pos-product-identity small{display:block;color:#53647d;font-size:12px}.pos-preview-stat{border-left:1px solid #cbd8eb;padding-left:14px}.pos-preview-stat small,.pos-qty-picker>small{display:block;color:#53647d;margin-bottom:5px}.pos-preview-stat b{font-size:17px}.pos-stock-pill{display:inline-block;background:#dcf7e8;color:#08763d;border:1px solid #83d7a9;border-radius:8px;padding:3px 9px;font-size:13px;font-weight:800}.pos-stock-pill.empty{background:#fff0f0;color:#bd2434;border-color:#f1b0b6}.pos-qty-picker>div{display:flex;align-items:center;gap:12px}.pos-qty-picker button{border:1px solid #d2dbe9;background:#fff;border-radius:8px;width:34px;height:32px;font-weight:800}.pos-qty-picker b{min-width:18px;text-align:center}.pos-add-btn{white-space:nowrap;background:#079447!important;border-color:#079447!important}.pos-select-row{border-top:1px solid #edf0f5;margin:0 20px;padding:12px 0 16px;display:grid;grid-template-columns:minmax(180px,1fr) 145px 160px 165px;gap:10px;align-items:end}.pos-select-label{align-self:center;color:#657187;font-size:13px}.pos-select-row .form-label{font-size:13px;margin-bottom:5px}.pos-add-selected{height:42px}.pos-products-table{min-width:800px}.pos-products-table thead th{background:#edf3ff;color:#27364f;font-size:13px;border-bottom:1px solid #dce5f3;padding:12px}.pos-products-table tbody td{padding:12px 10px}.pos-products-table tbody td small{color:#738096}.pos-row-quantity{max-width:105px}.pos-summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin-top:15px}.pos-summary-card{display:flex;align-items:center;gap:14px;padding:14px 17px;border-radius:14px;background:#fff;border:1px solid #e2e8f1;box-shadow:0 4px 13px #1a2b4b0b;min-height:88px}.pos-summary-card>span{width:48px;height:48px;display:grid;place-items:center;border-radius:50%;font-size:23px;font-weight:800}.pos-summary-card div{display:flex;flex-direction:column;gap:2px}.pos-summary-card small{color:#56647a;font-size:13px}.pos-summary-card b{font-size:24px;line-height:1.2}.pos-summary-card.blue>span{background:#e7f1ff;color:#075de5}.pos-summary-card.purple>span{background:#f0e9ff;color:#712be7}.pos-summary-card.amber>span{background:#fff2d9;color:#d88a00}.pos-summary-card.green>span{background:#e3f8eb;color:#078a48}.pos-summary-card.green b{color:#078a48}.pos-next-row{display:flex;justify-content:flex-end;margin-top:17px}.pos-next-btn{padding:14px 25px!important;font-size:16px!important;border-radius:12px!important;box-shadow:0 7px 17px #0861ed2b}
      @media(max-width:1100px){.pos-product-preview{grid-template-columns:1fr 1fr 1fr}.pos-product-identity{grid-column:span 3}.pos-add-btn{grid-column:span 3}.pos-summary-card{padding:12px}.pos-summary-card b{font-size:20px}}
      @media(max-width:760px){.pos-heading{align-items:flex-start;flex-direction:column}.pos-toolbar{justify-content:flex-start}.pos-stepper{grid-template-columns:1fr}.pos-entry-grid{grid-template-columns:1fr;gap:10px}.pos-or-divider{padding:0}.pos-product-preview{grid-template-columns:1fr 1fr;margin-left:12px;margin-right:12px}.pos-product-identity{grid-column:span 2}.pos-add-btn{grid-column:span 2}.pos-select-row{grid-template-columns:1fr 1fr;margin:0 12px}.pos-select-label{grid-column:span 2}.pos-add-selected{grid-column:span 2}.pos-summary-grid{grid-template-columns:1fr 1fr}.pos-bill-tabs{flex-wrap:wrap}.pos-bill-tabs>small{margin-left:0}.pos-next-btn{width:100%}}
      @media(max-width:420px){.pos-summary-grid{grid-template-columns:1fr}.pos-toolbar .btn{flex:1}.pos-title-wrap h2{font-size:25px}}

      .pos-customer-panel,.pos-review-panel{background:#fff;border:1px solid #e8edf5;border-radius:16px;margin-bottom:15px;overflow:visible;box-shadow:0 7px 20px rgba(27,55,105,.10)}
      .pos-customer-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 18px;border-bottom:1px solid #edf0f6}
      .pos-customer-heading h3,.pos-review-heading h3{margin:0;font-size:19px;font-weight:800;color:#111c36}
      .pos-customer-heading h3 span,.pos-review-heading>span{color:#075de5;margin-right:10px;font-size:21px}
      .pos-new-customer-btn{border:1px solid #d7e3fb;background:#edf3ff;color:#064fc9;border-radius:10px;padding:9px 15px;font-weight:700;white-space:nowrap}
      .pos-customer-body{padding:14px 20px 13px}
      .pos-customer-body .form-label{display:block;font-weight:700;color:#1b2943;margin-bottom:6px}
      .pos-customer-search{position:relative;margin-bottom:9px}
      .pos-customer-search-row{display:flex;gap:9px;align-items:center}
      .pos-customer-search-input{position:relative;flex:1}
      .pos-customer-search-input>span{position:absolute;left:13px;top:5px;font-size:25px;color:#075de5;line-height:28px;z-index:1}
      .pos-customer-search-input .form-control{padding-left:40px;border:1.5px solid #3978ee;min-height:39px}
      .pos-customer-search-btn{height:39px;width:42px;border:1px solid #c9d8f5;border-radius:9px;background:#f2f6ff;color:#075de5;font-size:21px}
      .pos-customer-matches{position:absolute;top:100%;left:0;right:50px;z-index:20;max-height:190px;overflow-y:auto;box-shadow:0 8px 20px rgba(20,40,80,.14)}
      .pos-customer-fields{display:grid;grid-template-columns:1fr 1fr;gap:24px}
      .pos-customer-fields label span{color:#e3344b}
      .pos-customer-input-wrap{position:relative}
      .pos-customer-input-wrap>span{position:absolute;left:13px;top:9px;color:#65748c;font-size:17px;z-index:1}
      .pos-customer-input-wrap .form-control{padding-left:40px;min-height:40px;border:1px solid #d5dce8}
      .pos-customer-actions{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:13px}
      .pos-save-customer-btn{border:1px solid #8eafea;background:#f7faff;color:#064fc9;border-radius:10px;padding:9px 15px;font-weight:700}
      .pos-save-customer-btn:disabled{opacity:.55;cursor:not-allowed}
      .pos-save-customer-btn span{font-size:17px;margin-right:6px}
      .pos-walkin-note{font-size:13px;color:#29364c}
      .pos-review-panel{overflow:hidden}
      .pos-review-heading{display:flex;align-items:center;padding:13px 17px;border-bottom:1px solid #e8edf5}
      .pos-review-heading h3{font-size:19px}
      .pos-review-body{padding:10px 14px 14px}
      .pos-review-customer-row{display:grid;grid-template-columns:minmax(0,2.1fr) minmax(230px,.8fr);gap:10px;margin-bottom:10px}
      .pos-review-customer{display:flex;align-items:center;gap:15px;padding:11px 16px;border-radius:11px;background:#eaf1ff;min-height:66px}
      .pos-review-avatar{width:46px;height:46px;flex:0 0 46px;border-radius:50%;display:grid;place-items:center;background:#d5e5ff;color:#075de5;font-size:24px}
      .pos-review-customer>div:last-child{display:flex;flex-direction:column;gap:2px;color:#111c36;font-size:13px}
      .pos-review-customer b,.pos-review-customer strong{font-weight:750}
      .pos-review-outstanding{display:flex;align-items:center;gap:14px;padding:11px 17px;border-radius:11px;background:#fff3d9;color:#15213a}
      .pos-review-outstanding>span{width:43px;height:43px;border-radius:50%;display:grid;place-items:center;background:#ffebba;color:#d58a00;font-size:23px}
      .pos-review-outstanding small{display:block;font-weight:650;font-size:12px}
      .pos-review-outstanding b{display:block;font-size:19px;margin-top:2px}
      .pos-review-table{border:1px solid #dce4f2;border-radius:10px;overflow:hidden}
      .pos-review-table thead th{background:#edf2ff;color:#263550;border-bottom:1px solid #d5deef;padding:9px 11px;font-size:13px}
      .pos-review-table tbody td{background:#f8f9ff;padding:9px 11px;color:#111c36;font-size:13px}
      .pos-review-table tbody td small{font-size:12px;color:#53627a}
      .pos-review-total-box{max-width:485px;margin:10px 0 0 auto;border:1px solid #dce3ed;border-radius:11px;overflow:hidden}
      .pos-review-total-box>div{display:flex;justify-content:space-between;align-items:center;padding:10px 16px;font-size:14px}
      .pos-review-total-box .grand{background:#e4f8e9;font-size:17px}
      .pos-review-total-box .grand b{font-size:21px;color:#078342}
      .pos-review-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:18px}
      .pos-review-back,.pos-review-next{border-radius:10px;padding:10px 19px;font-weight:750}
      .pos-review-back{background:#fff;border:1px solid #aeb8c8;color:#17233b}
      .pos-review-next{background:#075bea;border:1px solid #075bea;color:#fff;min-width:198px;box-shadow:0 5px 12px rgba(7,91,234,.2)}
      @media(max-width:760px){.pos-customer-heading{align-items:flex-start}.pos-customer-fields{grid-template-columns:1fr;gap:9px}.pos-review-customer-row{grid-template-columns:1fr}.pos-review-total-box{max-width:none}.pos-review-actions{flex-direction:column-reverse;align-items:stretch}.pos-review-back,.pos-review-next{width:100%}.pos-customer-body{padding:12px}.pos-review-body{padding:9px}}


      .pos-payment-customer-strip{display:grid;grid-template-columns:1.05fr 1.65fr 1fr;align-items:center;gap:16px;padding:14px 18px;margin:0 0 20px;background:linear-gradient(105deg,#f4f7ff,#eef2ff 65%,#f7f1ff);border:1px solid #e0e7fa;border-radius:14px;box-shadow:0 5px 16px rgba(35,70,130,.08)}
      .pos-payment-customer-label{display:flex;align-items:center;gap:12px;color:#102c70;font-size:17px}.pos-payment-customer-label>span{font-size:25px;color:#075bea}
      .pos-payment-customer-info{display:flex;align-items:center;gap:13px;min-width:0}.pos-payment-avatar{width:43px;height:43px;flex:0 0 43px;border-radius:50%;display:grid;place-items:center;background:#fff;color:#0861ed;font-size:22px;box-shadow:0 3px 10px #174a9c1c}
      .pos-payment-customer-info>div{display:flex;flex-direction:column;gap:3px;min-width:0}.pos-payment-customer-info strong{font-size:15px;color:#15213a}.pos-payment-customer-info small{font-size:12px;color:#66748b}
      .pos-payment-previous{display:flex;align-items:center;gap:12px;border-left:1px solid #9eadd1;padding:4px 0 4px 22px}.pos-payment-previous>span{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;background:#fff;color:#6424c8;font-size:22px}.pos-payment-previous small{display:block;font-size:12px;font-weight:650;color:#263550}.pos-payment-previous b{display:block;font-size:21px;color:#c51f32}
      .pos-payment-layout{display:grid;grid-template-columns:minmax(0,1.22fr) minmax(360px,.95fr);gap:16px;align-items:stretch}
      .pos-payment-entry,.pos-payment-summary{border:1px solid #e0e6f2;border-radius:14px;overflow:hidden;box-shadow:0 6px 18px rgba(24,50,95,.09);background:#fff}
      .pos-payment-section-title{height:56px;display:flex;align-items:center;gap:13px;padding:0 20px;border-bottom:1px solid #e5eaf2;color:#17264a;font-size:17px}.pos-payment-section-title>span{color:#0861ed;font-size:23px}
      .pos-payment-entry-body{padding:18px 20px 20px}.pos-payment-fields{display:grid;grid-template-columns:1fr 1fr;gap:20px}.pos-payment-entry .form-label{display:block;font-weight:700;color:#17233c;font-size:13px;margin-bottom:8px}.pos-payment-entry .form-label em{color:#dc3545;font-style:normal}
      .pos-payment-input-wrap{display:flex;align-items:center;position:relative}.pos-payment-input-wrap>span{position:absolute;left:14px;z-index:1;color:#263b60;font-size:17px;font-weight:700}.pos-payment-input-wrap .form-control,.pos-payment-input-wrap .form-select{padding-left:43px;min-height:43px;border:1px solid #cfd7e5;border-radius:9px;background-color:#fff;color:#17233c}.pos-payment-input-wrap .form-select{cursor:pointer}.pos-payment-hint{display:block;margin-top:6px;color:#596982;font-size:11px}
      .pos-payment-notes{margin-top:20px}.pos-payment-textarea{align-items:flex-start}.pos-payment-textarea>span{top:13px}.pos-payment-textarea textarea{min-height:88px;resize:vertical}
      .pos-payment-summary-heading{height:56px;display:flex;align-items:center;gap:12px;padding:0 18px;background:linear-gradient(100deg,#1263eb,#3159d9);color:#fff;font-size:17px}.pos-payment-summary-heading>span{font-size:22px}
      .pos-payment-summary-body{padding:12px 17px 15px}.pos-payment-summary-row,.pos-payment-status{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 3px;color:#17233c;font-size:13px}.pos-payment-summary-row b{font-size:15px;color:#111d37}.pos-payment-payable{margin:3px 0;padding:10px 12px;border-radius:9px;background:#e7efff;font-size:16px;font-weight:800}.pos-payment-payable b{font-size:20px;color:#075bea}.pos-payment-summary-row.paid{color:#078342;font-weight:700}.pos-payment-summary-row.paid b{color:#078342;font-size:16px}.pos-payment-summary-row.remaining{color:#c52232;font-weight:700}.pos-payment-summary-row.remaining b{color:#c52232;font-size:16px}
      .pos-payment-status{border-top:1px solid #e4e8f0;margin-top:4px;padding-top:13px;font-weight:700}.pos-payment-status b{padding:7px 13px;border-radius:8px;font-size:12px}.pos-payment-status .is-paid{background:#d9f6e4;color:#087d3e}.pos-payment-status .is-partial{background:#fff0d2;color:#a76500}.pos-payment-status .is-unpaid{background:#ffe1e4;color:#c52232}
      .pos-payment-actions{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-top:20px;padding:0 2px}.pos-payment-back,.pos-payment-complete{min-height:48px;padding:10px 22px;border-radius:11px;font-weight:750;font-size:14px}.pos-payment-back{background:#fff;color:#17233c;border:1px solid #aeb9cb;box-shadow:0 2px 6px #17233c0d}.pos-payment-complete{min-width:220px;background:linear-gradient(100deg,#0ba34f,#078b43);border:1px solid #078b43;color:#fff;box-shadow:0 5px 12px #078b4330}.pos-payment-complete:disabled{opacity:.65;cursor:not-allowed}
      @media(max-width:900px){.pos-payment-layout{grid-template-columns:1fr}.pos-payment-customer-strip{grid-template-columns:1fr 1fr}.pos-payment-customer-label{grid-column:1/-1}.pos-payment-previous{border-left:0;padding-left:0}}
      @media(max-width:600px){.pos-payment-customer-strip{grid-template-columns:1fr;padding:13px}.pos-payment-customer-label{grid-column:auto}.pos-payment-previous{border-top:1px solid #d8e0f0;padding-top:11px}.pos-payment-fields{grid-template-columns:1fr;gap:13px}.pos-payment-entry-body{padding:14px}.pos-payment-summary-body{padding:10px 13px}.pos-payment-actions{flex-direction:column-reverse;align-items:stretch}.pos-payment-back,.pos-payment-complete{width:100%;min-width:0}}
    `}</style>
  </div>;
};

export default NewSale;
