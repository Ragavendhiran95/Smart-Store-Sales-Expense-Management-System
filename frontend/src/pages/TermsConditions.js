import React from 'react';

const sections = [
  ['1. Terms of Service', 'Smart Store Cloud POS provides tools to manage store inventory, sales, customers, staff and business reports. By accessing the service, each user agrees to use it lawfully and in accordance with the permissions assigned to their account.'],
  ['2. User Responsibilities', 'Users must enter accurate product, customer, stock, tax and transaction information; protect devices used to access the service; and promptly report suspected unauthorized access or incorrect records.'],
  ['3. Account Security', 'Account credentials are personal and must not be shared. Owners are responsible for managing staff access and permissions. Sign out when leaving a shared device and use a strong, unique password.'],
  ['4. Data Privacy', 'Business and customer information is used to operate the POS features. The store owner is responsible for collecting and using customer information in accordance with applicable privacy and data-protection laws.'],
  ['5. Product and Billing Accuracy', 'The store is responsible for product descriptions, prices, taxes, discounts, stock counts and invoice details. Review each bill before completing a sale and reconcile stock and payment records regularly.'],
  ['6. Payment Terms', 'Payment methods and collection status must be recorded accurately. Partial payments and outstanding balances should be reviewed against the store’s actual receipts.'],
  ['7. Refund and Cancellation Policy', 'Refunds, returns and cancellations are governed by the store’s published customer policy and applicable law. Retain supporting records and correct transactions only through authorized workflows.'],
  ['8. Data Backup', 'Owners should maintain regular backups of business records using their approved database or hosting backup process and verify that backup files can be restored. Do not share backup files publicly.'],
  ['9. Service Availability', 'Access may be affected by connectivity, maintenance, hosting or third-party infrastructure. Keep local operational procedures for periods when the service is unavailable.'],
  ['10. Contact Information', 'For account or service assistance, contact the administrator or support contact designated by your Smart Store service provider. Add your verified business support details to your store records and customer-facing documents.'],
];
export default function TermsConditions() {
  return <main className="terms-page">
    <div className="page-header"><div><span className="eyebrow">POLICIES & COMPLIANCE</span><h1>Terms & Conditions</h1><p>Guidelines for using Smart Store Cloud POS.</p></div><span className="terms-version">VERSION 1.0 · 20 DEC 2026</span></div>
    <section className="terms-intro glass-panel"><div className="terms-icon">§</div><div><span className="eyebrow">PLEASE READ CAREFULLY</span><h2>Clear records. Responsible operations.</h2><p>These terms describe the responsibilities of owners and staff while using the store management workspace. They should be reviewed alongside your local business policies and applicable laws.</p></div></section>
    <section className="terms-grid">{sections.map(([title, body],i)=><article className="terms-card glass-panel" key={title}><span className="terms-index">{String(i+1).padStart(2,'0')}</span><h3>{title.replace(/^\d+\. /,'')}</h3><p>{body}</p></article>)}</section>
    <p className="terms-footnote">Last updated: 20 December 2026 · This page is informational and does not replace legal advice. Editable legal-content management is not present in the current application architecture.</p>
  </main>;
}
