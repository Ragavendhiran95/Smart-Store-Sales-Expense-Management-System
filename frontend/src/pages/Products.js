import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

const initialForm = {
  name: '', code: '', unitType: '', unit: '', purchasePrice: '',
  price: '', stock: '', lowStockAlert: '5', description: ''
};

const unitOptions = {
  Weight: [
    { value: 'KG', label: 'KG (Kilogram)' },
    { value: 'g', label: 'Gram (g)' },
    { value: 'mg', label: 'Milligram (mg)' }
  ],
  Volume: [
    { value: 'L', label: 'Litre (L)' },
    { value: 'ml', label: 'Millilitre (ml)' }
  ],
  Quantity: [
    { value: 'pcs', label: 'Piece (pcs)' },
    { value: 'box', label: 'Box' },
    { value: 'packet', label: 'Packet' },
    { value: 'dozen', label: 'Dozen' },
    { value: 'set', label: 'Set' }
  ]
};

const unitTypeOptions = [
  { value: 'Weight', detail: '(kg, g, mg)', icon: '⚖' },
  { value: 'Volume', detail: '(L, ml)', icon: '◉' },
  { value: 'Quantity', detail: '(pcs, box, packet, dozen, set)', icon: '◇' }
];

const inferUnitType = product => {
  if (['Weight', 'Volume', 'Quantity'].includes(product.unitType)) return product.unitType;
  const unit = String(product.unit || '').toLowerCase();
  if (['kg', 'g', 'mg', 'gram', 'kilogram'].includes(unit)) return 'Weight';
  if (['l', 'ml', 'litre', 'liter', 'millilitre'].includes(unit)) return 'Volume';
  return 'Quantity';
};

const Products = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editProduct, setEditProduct] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();

  useEffect(() => { fetchProducts(); }, []);
  const fetchProducts = async () => {
    try {
      const res = await axios.get('/api/products');
      setProducts(res.data);
    } catch (err) {
      setError('Failed to load products');
    } finally { setLoading(false); }
  };

  const generateCode = (existing = form.code) => {
    const used = new Set(products.filter(p => p._id !== editProduct?._id).map(p => String(p.code || '')));
    let candidate = '';
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const length = 4 + Math.floor(Math.random() * 3);
      const min = 10 ** (length - 1);
      const max = (10 ** length) - 1;
      candidate = String(Math.floor(Math.random() * (max - min + 1)) + min);
      if (!used.has(candidate) && candidate !== existing) break;
    }
    if (used.has(candidate)) {
      setError('Could not generate a free code. Please try again.');
      return;
    }
    setForm(current => ({ ...current, code: candidate }));
    setError('');
  };

  const openAdd = () => {
    setEditProduct(null);
    setForm({ ...initialForm, code: '' });
    setError('');
    setShowModal(true);
    // Generate after opening so the code is visible and can still be edited.
    const used = new Set(products.map(p => String(p.code || '')));
    let candidate = '';
    for (let i = 0; i < 500; i += 1) {
      const length = 4 + Math.floor(Math.random() * 3);
      const min = 10 ** (length - 1);
      const max = (10 ** length) - 1;
      candidate = String(Math.floor(Math.random() * (max - min + 1)) + min);
      if (!used.has(candidate)) break;
    }
    if (!used.has(candidate)) setForm(current => ({ ...current, code: candidate }));
  };

  const openEdit = p => {
    const unitType = inferUnitType(p);
    const availableUnits = unitOptions[unitType] || [];
    const matchingUnit = availableUnits.find(x => x.value.toLowerCase() === String(p.unit || '').toLowerCase());
    setEditProduct(p);
    setForm({
      ...initialForm,
      name: p.name || '',
      code: p.code || '',
      unitType,
      unit: matchingUnit?.value || availableUnits[0]?.value || '',
      purchasePrice: p.purchasePrice ?? '',
      price: p.price ?? '',
      stock: p.stock ?? '',
      lowStockAlert: p.lowStockAlert ?? '5',
      description: p.description || ''
    });
    setError('');
    setShowModal(true);
  };

  const closeModal = () => {
    if (saving) return;
    setShowModal(false);
    setEditProduct(null);
    setForm(initialForm);
    setError('');
  };

  const handleChange = e => {
    const { name, value } = e.target;
    if (name === 'unitType') {
      setForm(current => ({ ...current, unitType: value, unit: '' }));
      return;
    }
    setForm(current => ({ ...current, [name]: name === 'code' ? value.replace(/\D/g, '').slice(0, 6) : value }));
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    if (!form.name.trim() || !form.code.trim() || !form.unitType || !form.unit || form.purchasePrice === '' || form.price === '' || form.stock === '' || form.lowStockAlert === '') {
      return setError('Please fill all required fields.');
    }
    if (!/^\d{4,6}$/.test(form.code.trim())) return setError('Product Code must contain 4–6 digits.');
    const numericFields = ['purchasePrice', 'price', 'stock', 'lowStockAlert'];
    if (numericFields.some(field => !Number.isFinite(Number(form[field])) || Number(form[field]) < 0)) {
      return setError('Enter valid non-negative numbers for price and stock fields.');
    }
    if (form.unitType === 'Quantity' && !Number.isInteger(Number(form.stock))) {
      return setError('Opening stock for Quantity products must be a whole number.');
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        category: form.unitType,
        code: form.code.trim(),
        purchasePrice: Number(form.purchasePrice),
        price: Number(form.price),
        stock: Number(form.stock),
        lowStockAlert: Number(form.lowStockAlert)
      };
      if (editProduct) await axios.put(`/api/products/${editProduct._id}`, payload);
      else await axios.post('/api/products', payload);
      await fetchProducts();
      setShowModal(false);
      setEditProduct(null);
      setForm(initialForm);
    } catch (err) {
      setError(err.response?.data?.message || 'Save failed. Please check the product code and try again.');
    } finally { setSaving(false); }
  };

  const handleDelete = async id => {
    if (!window.confirm('Delete this product?')) return;
    try { await axios.delete(`/api/products/${id}`); setProducts(products.filter(p => p._id !== id)); }
    catch (err) { alert(err.response?.data?.message || 'Delete failed'); }
  };

  const filtered = products.filter(p =>
    (p.name || '').toLowerCase().includes(search.toLowerCase()) ||
    (p.category || p.unitType || '').toLowerCase().includes(search.toLowerCase()) ||
    (p.code || '').toLowerCase().includes(search.toLowerCase())
  );
  const selectedUnit = unitOptions[form.unitType]?.find(x => x.value === form.unit)?.value || form.unit || '';

  return (
    <div>
      <div className="page-header d-flex justify-content-between align-items-center">
        <div><h4>Shop Inventory</h4><p className="text-muted mb-0">{products.length} products in store</p></div>
        {user?.role === 'owner' && <button className="btn btn-primary" onClick={openAdd}>+ Add Product</button>}
      </div>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3"><div className="card text-center p-3" style={{ borderLeft: '4px solid #1976d2' }}><h5 className="mb-0 inventory-stat-value">{products.length}</h5><small className="text-muted">Total Products</small></div></div>
        <div className="col-6 col-md-3"><div className="card text-center p-3" style={{ borderLeft: '4px solid #388e3c' }}><h5 className="mb-0 inventory-stat-value">{products.filter(p => p.stock > 10).length}</h5><small className="text-muted">In Stock</small></div></div>
        <div className="col-6 col-md-3"><div className="card text-center p-3" style={{ borderLeft: '4px solid #f57c00' }}><h5 className="mb-0 inventory-stat-value">{products.filter(p => p.stock > 0 && p.stock <= (p.lowStockAlert ?? 10)).length}</h5><small className="text-muted">Low Stock</small></div></div>
        <div className="col-6 col-md-3"><div className="card text-center p-3" style={{ borderLeft: '4px solid #d32f2f' }}><h5 className="mb-0 inventory-stat-value">{products.filter(p => p.stock === 0).length}</h5><small className="text-muted">Out of Stock</small></div></div>
      </div>

      <div className="card table-card">
        <div className="card-header d-flex justify-content-between align-items-center"><span>Inventory List</span><input className="form-control form-control-sm w-auto" placeholder="🔍 Search..." value={search} onChange={e => setSearch(e.target.value)} style={{ width: '200px' }} /></div>
        <div className="card-body p-0">
          {loading ? <div className="text-center p-5"><div className="spinner-border text-primary" /></div> : filtered.length === 0 ? <div className="text-center p-5 text-muted">No products found</div> : (
            <div className="table-responsive"><table className="table table-hover mb-0"><thead className="table-light"><tr><th>#</th><th>Product Name</th><th>Product Code</th><th>Category</th><th>Selling Price</th><th>Stock</th><th>Status</th>{user?.role === 'owner' && <th>Actions</th>}</tr></thead>
              <tbody>{filtered.map((p, i) => <tr key={p._id}><td>{i + 1}</td><td><div className="fw-semibold">{p.name}</div>{p.description && <small className="text-muted">{p.description}</small>}</td><td className="inventory-data-strong">{p.code || '—'}</td><td><span className="badge bg-secondary">{p.category || p.unitType || '—'}</span></td><td className="fw-semibold inventory-data-strong">₹{Number(p.price || 0).toLocaleString('en-IN')}</td><td className="inventory-data-strong">{p.stock} {p.unit || ''}</td><td>{p.stock === 0 ? <span className="badge bg-danger">Out of Stock</span> : p.stock <= (p.lowStockAlert ?? 5) ? <span className="badge bg-warning text-dark">Low Stock</span> : <span className="badge bg-success">In Stock</span>}</td>{user?.role === 'owner' && <td><button className="btn btn-sm btn-outline-primary me-2" onClick={() => openEdit(p)}>Edit</button><button className="btn btn-sm btn-outline-danger" onClick={() => handleDelete(p._id)}>Delete</button></td>}</tr>)}</tbody>
            </table></div>
          )}
        </div>
      </div>

      {showModal && (
        <div className="product-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) closeModal(); }}>
          <div className="product-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
            <form onSubmit={handleSubmit}>
              <header className="product-modal-header">
                <div className="product-modal-icon">◇</div>
                <div className="product-modal-heading">
                  <h2 id="product-modal-title">{editProduct ? 'Edit Product' : 'Add New Product'}</h2>
                  <p>{editProduct ? 'Update product information in your inventory' : 'Add a new product to your inventory'}</p>
                </div>
                <button type="button" className="product-modal-close" onClick={closeModal} aria-label="Close">×</button>
              </header>

              <div className="product-modal-body">
                {error && <div className="alert alert-danger py-2 mb-3">{error}</div>}
                <div className="product-section-title"><span>ⓘ</span> Product Information</div>

                <div className="product-form-grid">
                  <div className="product-field">
                    <label htmlFor="product-name"><span>◇</span> Product Name <b>*</b></label>
                    <input id="product-name" className="form-control product-input" name="name" value={form.name} onChange={handleChange} placeholder="Enter product name" required autoFocus />
                  </div>

                  <div className="product-field">
                    <label htmlFor="product-code"><span>▥</span> Product Code <b>*</b> <small>(4–6 digits)</small></label>
                    <div className="product-code-row">
                      <input id="product-code" className="form-control product-input" name="code" value={form.code} onChange={handleChange} placeholder="Enter code" inputMode="numeric" minLength="4" maxLength="6" pattern="[0-9]{4,6}" required />
                      <button type="button" className="product-generate-btn" onClick={() => generateCode(form.code)}>⟳ <span>Generate</span></button>
                    </div>
                  </div>

                  <div className="product-field">
                    <label htmlFor="product-unit-type"><span>▱</span> Unit Type <b>*</b></label>
                    <select id="product-unit-type" className="form-select product-input" name="unitType" value={form.unitType} onChange={handleChange} required>
                      <option value="">Select unit type</option>
                      {unitTypeOptions.map(option => <option key={option.value} value={option.value}>{option.icon}  {option.value}  {option.detail}</option>)}
                    </select>
                  </div>

                  <div className="product-field">
                    <label htmlFor="product-unit"><span>／</span> Unit <b>*</b></label>
                    <select id="product-unit" className="form-select product-input" name="unit" value={form.unit} onChange={handleChange} required disabled={!form.unitType}>
                      <option value="">Select unit</option>
                      {(unitOptions[form.unitType] || []).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </div>

                  <div className="product-field">
                    <label htmlFor="product-purchase"><span>₹</span> Purchase Price <b>*</b></label>
                    <div className="product-input-prefix"><span>₹</span><input id="product-purchase" className="form-control product-input" type="number" name="purchasePrice" value={form.purchasePrice} onChange={handleChange} placeholder="0.00" min="0" step="0.01" required /></div>
                  </div>

                  <div className="product-field">
                    <label htmlFor="product-selling"><span>₹</span> Selling Price <b>*</b></label>
                    <div className="product-input-prefix"><span>₹</span><input id="product-selling" className="form-control product-input" type="number" name="price" value={form.price} onChange={handleChange} placeholder="0.00" min="0" step="0.01" required /></div>
                  </div>

                  <div className="product-field">
                    <label htmlFor="product-stock"><span>▱</span> Opening Stock <b>*</b></label>
                    <div className="product-stock-input"><input id="product-stock" className="form-control product-input" type="number" name="stock" value={form.stock} onChange={handleChange} placeholder="0.00" min="0" step={form.unitType === 'Quantity' ? '1' : '0.001'} required /><span>{selectedUnit || 'Unit'}</span></div>
                  </div>

                  <div className="product-field">
                    <label htmlFor="product-low-stock"><span>♧</span> Low Stock Alert <b>*</b></label>
                    <input id="product-low-stock" className="form-control product-input" type="number" name="lowStockAlert" value={form.lowStockAlert} onChange={handleChange} placeholder="5" min="0" step={form.unitType === 'Quantity' ? '1' : '0.001'} required />
                  </div>
                </div>

                {editProduct && <div className="product-field mt-3"><label htmlFor="product-description">Description (Optional)</label><input id="product-description" className="form-control product-input" name="description" value={form.description} onChange={handleChange} placeholder="Add product notes" /></div>}

                <div className="product-conversion">
                  <div className="product-conversion-title"><span>ⓘ</span> Unit Conversion <small>(System Reference)</small></div>
                  <span className="conversion-pill conversion-weight">1 kg = 1000 g</span>
                  <span className="conversion-pill conversion-volume">1 L = 1000 ml</span>
                  <span className="conversion-pill conversion-quantity">1 dozen = 12 pcs</span>
                </div>
              </div>

              <footer className="product-modal-footer">
                <button type="button" className="product-cancel-btn" onClick={closeModal} disabled={saving}>× <span>Cancel</span></button>
                <button type="submit" className="product-submit-btn" disabled={saving}>{saving ? 'Saving…' : editProduct ? '✓  Update Product' : '+  Add Product'}</button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Products;
