// Owner-authorized public UPI support. No payment initiation, tracking or client script.
export function renderSupportSection(production){
 if(production!==true)return '';
 return `<section class="wrap support-section" id="support" aria-labelledby="support-heading">
  <div class="support-intro">
   <p class="eyebrow">Optional community support</p>
   <h2 id="support-heading">Help Us Build New</h2>
   <p>If you value Vedzora’s engineering notes and tools, you can voluntarily support the development of new independent software projects.</p>
   <p class="support-note">Support is optional. Access to our publicly available work does not depend on contributing.</p>
  </div>
  <div class="support-card">
   <figure class="support-qr">
    <img src="/assets/upi-support.png" alt="UPI payment QR. The UPI ID is available beside the image." width="540" height="540" loading="lazy" decoding="async">
    <figcaption>Scan with a UPI app</figcaption>
   </figure>
   <div class="support-details">
    <h3>Support via UPI <span class="support-region">India</span></h3>
    <label for="support-upi-id">UPI ID</label>
    <input class="support-upi-id" id="support-upi-id" type="text" value="rvrai1998@oksbi" readonly autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="support-copy-help">
    <p id="support-copy-help" class="support-note">On the same phone, select and copy this UPI ID into your UPI app.</p>
    <p class="support-recipient"><span>Recipient</span><strong>RAJ VAIBHAV RAI</strong></p>
    <p class="support-verify">Choose any amount yourself. Verify the recipient name in your UPI app before paying.</p>
   </div>
  </div>
 </section>`;
}
